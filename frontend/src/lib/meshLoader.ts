import * as THREE from 'three'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import type { CuttingPlane, Reconstruction, SingleSide } from '../types'
import {
  computeClippedMesh,
  computeMeshVolumeRaw,
  computePlaneSliceRaw,
  createProceduralLegGeometry,
} from './geometry'
import type { MeshWorkerError, MeshWorkerResponse } from '../workers/meshWorker'

let workerInstance: Worker | null = null
let requestSeq = 1

function getMeshWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('../workers/meshWorker.ts', import.meta.url), {
        type: 'module',
      })
    } catch {
      return null
    }
  }
  return workerInstance
}

function parseOnMainThread(buffer: ArrayBuffer, ext: 'ply' | 'stl') {
  const geometry = ext === 'ply' ? new PLYLoader().parse(buffer) : new STLLoader().parse(buffer)
  const asPoints = ext === 'ply' && !geometry.index && !geometry.attributes.normal
  if (!asPoints && !geometry.attributes.normal) {
    geometry.computeVertexNormals()
  }
  const pos = geometry.attributes.position.array as Float32Array
  const idx = geometry.index ? (geometry.index.array as Uint32Array | Uint16Array) : null
  const rawVolume = asPoints ? null : computeMeshVolumeRaw(pos, idx)
  geometry.computeBoundingBox()
  return { geometry, asPoints, rawVolume }
}

/**
 * Parses .ply or .stl files in a dedicated Web Worker (with automatic main-thread fallback)
 * so heavy 3D medical meshes never block UI interactions on tablets or mobile devices.
 */
export async function loadMeshFile(
  file: File,
  options?: {
    linearScaleCmPerUnit?: number
    planes?: CuttingPlane[]
    overrideVolumeCm3?: number | null
    method?: string
    confirmedCut?: boolean
    jobId?: string | null
    side?: SingleSide
  },
): Promise<Reconstruction> {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (ext !== 'ply' && ext !== 'stl') {
    throw new Error('รองรับเฉพาะไฟล์ .ply และ .stl เท่านั้น')
  }

  const buffer = await file.arrayBuffer()
  const linearScale = options?.linearScaleCmPerUnit ?? 1

  let geometry: THREE.BufferGeometry
  let asPoints: boolean
  let rawVolume: number | null

  const worker = getMeshWorker()
  if (worker) {
    const id = requestSeq++
    const parsed = await new Promise<MeshWorkerResponse>((resolve, reject) => {
      const handleMessage = (ev: MessageEvent<MeshWorkerResponse | MeshWorkerError>) => {
        if (ev.data.id !== id) return
        worker.removeEventListener('message', handleMessage)
        worker.removeEventListener('error', handleError)
        if (ev.data.ok) resolve(ev.data)
        else reject(new Error(ev.data.error))
      }
      const handleError = (err: ErrorEvent) => {
        worker.removeEventListener('message', handleMessage)
        worker.removeEventListener('error', handleError)
        reject(new Error(err.message || 'Web Worker error while parsing mesh'))
      }
      worker.addEventListener('message', handleMessage)
      worker.addEventListener('error', handleError)
      worker.postMessage({ id, ext, buffer }, [buffer])
    })

    geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(parsed.positions, 3))
    if (parsed.normals) geometry.setAttribute('normal', new THREE.BufferAttribute(parsed.normals, 3))
    if (parsed.colors) geometry.setAttribute('color', new THREE.BufferAttribute(parsed.colors, 3))
    if (parsed.indices) geometry.setIndex(new THREE.BufferAttribute(parsed.indices, 1))
    geometry.computeBoundingBox()
    asPoints = parsed.asPoints
    rawVolume = parsed.rawVolume
  } else {
    const fallback = parseOnMainThread(buffer, ext)
    geometry = fallback.geometry
    asPoints = fallback.asPoints
    rawVolume = fallback.rawVolume
  }

  // Generate sensible default planes along the mesh's tallest bounding-box axis if none provided
  const box = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const planes: CuttingPlane[] =
    options?.planes && options.planes.length > 0
      ? options.planes
      : buildDefaultPlanesForBox(box, size, center)

  const posArr = geometry.attributes.position.array as Float32Array
  const idxArr = geometry.index ? (geometry.index.array as Uint32Array | Uint16Array) : null

  const primarySlice =
    !asPoints && planes.length > 0
      ? computePlaneSliceRaw(posArr, idxArr, planes[planes.length - 1], linearScale, planes.length - 1)
      : null

  const scaledVol =
    options?.overrideVolumeCm3 !== undefined
      ? options.overrideVolumeCm3
      : rawVolume !== null
        ? +(rawVolume * linearScale ** 3).toFixed(1)
        : null

  return {
    geometry,
    asPoints,
    volume: scaledVol,
    circ: primarySlice && primarySlice.circumferenceCm > 0 ? primarySlice.circumferenceCm : null,
    linearScaleCmPerUnit: linearScale,
    planes,
    name: file.name,
    method: options?.method ?? (asPoints ? 'point-cloud' : 'client-watertight'),
    jobId: options?.jobId ?? null,
    side: options?.side,
    confirmedCut: options?.confirmedCut ?? false,
  }
}

function buildDefaultPlanesForBox(
  box: THREE.Box3,
  size: THREE.Vector3,
  center: THREE.Vector3,
): CuttingPlane[] {
  // Detect primary longitudinal axis (Y in LatheGeometry, Z in Open3D levelled scans)
  if (size.z >= size.y && size.z >= size.x) {
    return [
      { centroid: [center.x, center.y, box.min.z + size.z * 0.2], normal: [0, 0, 1], npts: 0 },
      { centroid: [center.x, center.y, box.min.z + size.z * 0.8], normal: [0, 0, 1], npts: 0 },
    ]
  }
  return [
    { centroid: [center.x, box.min.y + size.y * 0.2, center.z], normal: [0, 1, 0], npts: 0 },
    { centroid: [center.x, box.min.y + size.y * 0.8, center.z], normal: [0, 1, 0], npts: 0 },
  ]
}

export function buildSampleLegReconstruction(options?: {
  swellingFactor?: number
  side?: SingleSide
  planes?: CuttingPlane[]
  confirmedCut?: boolean
  name?: string
}): Reconstruction {
  const swelling = options?.swellingFactor ?? 1.04
  const { geometry, defaultPlanes } = createProceduralLegGeometry(swelling)
  const planes = options?.planes && options.planes.length > 0 ? options.planes : defaultPlanes

  const pos = geometry.attributes.position.array as Float32Array
  const idx = geometry.index ? (geometry.index.array as Uint32Array | Uint16Array) : null

  const slice = computePlaneSliceRaw(pos, idx, planes[planes.length - 1], 1, planes.length - 1)
  const clipped = options?.confirmedCut
    ? computeClippedMesh(pos, idx, planes, 1)
    : null

  return {
    geometry,
    asPoints: false,
    volume: clipped ? clipped.volumeCm3 : +computeMeshVolumeRaw(pos, idx).toFixed(1),
    circ: slice.circumferenceCm,
    linearScaleCmPerUnit: 1,
    planes,
    name: options?.name ?? 'synthetic_leg_demo.ply (demo)',
    method: options?.confirmedCut ? 'watertight (recut confirmed)' : 'watertight (uncut calibration)',
    jobId: 'demo-local',
    side: options?.side,
    confirmedCut: options?.confirmedCut ?? false,
  }
}
