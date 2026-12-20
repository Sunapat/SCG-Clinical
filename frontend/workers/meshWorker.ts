import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { computeMeshVolumeRaw } from '../lib/geometry'

export interface MeshWorkerRequest {
  id: number
  ext: 'ply' | 'stl'
  buffer: ArrayBuffer
}

export interface MeshWorkerResponse {
  id: number
  ok: true
  positions: Float32Array
  normals: Float32Array | null
  colors: Float32Array | null
  indices: Uint32Array | null
  asPoints: boolean
  rawVolume: number | null
}

export interface MeshWorkerError {
  id: number
  ok: false
  error: string
}

interface WorkerGlobalScopeLike {
  onmessage: ((event: MessageEvent<MeshWorkerRequest>) => void) | null
  postMessage: (message: MeshWorkerResponse | MeshWorkerError, transfer?: Transferable[]) => void
}

const workerScope = self as unknown as WorkerGlobalScopeLike

workerScope.onmessage = (event: MessageEvent<MeshWorkerRequest>) => {
  const { id, ext, buffer } = event.data
  try {
    const geometry =
      ext === 'ply'
        ? new PLYLoader().parse(buffer)
        : new STLLoader().parse(buffer)

    const asPoints = ext === 'ply' && !geometry.index && !geometry.attributes.normal
    if (!asPoints && !geometry.attributes.normal) {
      geometry.computeVertexNormals()
    }

    const posAttr = geometry.attributes.position
    if (!posAttr) {
      throw new Error('ไฟล์โมเดล 3 มิติไม่มีข้อมูลตำแหน่งจุด (position attribute)')
    }

    const positions = new Float32Array(posAttr.array as ArrayLike<number>)
    const normals = geometry.attributes.normal
      ? new Float32Array(geometry.attributes.normal.array as ArrayLike<number>)
      : null
    const colors = geometry.attributes.color
      ? new Float32Array(geometry.attributes.color.array as ArrayLike<number>)
      : null
    const indices = geometry.index
      ? new Uint32Array(geometry.index.array as ArrayLike<number>)
      : null

    const rawVolume = asPoints ? null : computeMeshVolumeRaw(positions, indices)
    geometry.dispose()

    const transfers: Transferable[] = [positions.buffer]
    if (normals) transfers.push(normals.buffer)
    if (colors) transfers.push(colors.buffer)
    if (indices) transfers.push(indices.buffer)

    const resp: MeshWorkerResponse = {
      id,
      ok: true,
      positions,
      normals,
      colors,
      indices,
      asPoints,
      rawVolume,
    }
    workerScope.postMessage(resp, transfers)
  } catch (err) {
    const resp: MeshWorkerError = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์โมเดล 3 มิติได้',
    }
    workerScope.postMessage(resp)
  }
}
