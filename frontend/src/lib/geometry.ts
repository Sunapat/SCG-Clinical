import * as THREE from 'three'
import type { CuttingPlane, SliceMetrics, Vec3 } from '../types'

const EPS = 1e-9

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2])
  if (len < EPS) return [0, 1, 0]
  return [v[0] / len, v[1] / len, v[2] / len]
}

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

export function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s]
}

/**
 * Computes exact volume of a closed triangle mesh using signed tetrahedra summation:
 *   V = | (1/6) * sum( v0 . (v1 x v2) ) |
 * Accepts raw typed arrays so it runs identically in Node tests, main thread, and Web Workers.
 */
export function computeMeshVolumeRaw(
  positions: Float32Array | ArrayLike<number>,
  indices: Uint32Array | Uint16Array | ArrayLike<number> | null,
): number {
  const count = indices ? indices.length : Math.floor(positions.length / 3)
  let vol6 = 0

  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = (indices ? indices[i] : i) * 3
    const i1 = (indices ? indices[i + 1] : i + 1) * 3
    const i2 = (indices ? indices[i + 2] : i + 2) * 3

    const x0 = positions[i0], y0 = positions[i0 + 1], z0 = positions[i0 + 2]
    const x1 = positions[i1], y1 = positions[i1 + 1], z1 = positions[i1 + 2]
    const x2 = positions[i2], y2 = positions[i2 + 1], z2 = positions[i2 + 2]

    const cx = y1 * z2 - z1 * y2
    const cy = z1 * x2 - x1 * z2
    const cz = x1 * y2 - y1 * x2

    vol6 += x0 * cx + y0 * cy + z0 * cz
  }

  return Math.abs(vol6) / 6
}

export function meshVolume(geometry: THREE.BufferGeometry): number {
  const pos = geometry.attributes.position
  if (!pos) return 0
  const arr = pos.array as Float32Array
  const idx = geometry.index ? (geometry.index.array as Uint32Array | Uint16Array) : null
  return computeMeshVolumeRaw(arr, idx)
}

/**
 * Intersects every mesh triangle with a cutting plane (centroid, normal).
 * Uses Simulation of Simplicity (perturbing exact zero signed distances by +EPS)
 * to eliminate degenerate vertex-on-plane double-counting.
 * Returns exact cross-section contour segments, circumference (cm), and cross-section area (cm²).
 */
export function computePlaneSliceRaw(
  positions: Float32Array | ArrayLike<number>,
  indices: Uint32Array | Uint16Array | ArrayLike<number> | null,
  plane: CuttingPlane,
  linearScaleCmPerUnit = 1,
  planeIndex = 0,
): SliceMetrics {
  const n = normalizeVec3(plane.normal)
  const c = plane.centroid
  const count = indices ? indices.length : Math.floor(positions.length / 3)

  const segCoords: number[] = []
  let perimeterUnits = 0
  let signedArea2Units = 0

  const signedDist = (vIdx: number): number => {
    const o = vIdx * 3
    const d =
      (positions[o] - c[0]) * n[0] +
      (positions[o + 1] - c[1]) * n[1] +
      (positions[o + 2] - c[2]) * n[2]
    return Math.abs(d) < EPS ? EPS : d
  }

  const getV = (vIdx: number): Vec3 => {
    const o = vIdx * 3
    return [positions[o], positions[o + 1], positions[o + 2]]
  }

  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = indices ? indices[i] : i
    const i1 = indices ? indices[i + 1] : i + 1
    const i2 = indices ? indices[i + 2] : i + 2

    const d0 = signedDist(i0)
    const d1 = signedDist(i1)
    const d2 = signedDist(i2)

    if ((d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0)) {
      continue
    }

    const v0 = getV(i0)
    const v1 = getV(i1)
    const v2 = getV(i2)

    const hits: Vec3[] = []
    const edges: [Vec3, Vec3, number, number][] = [
      [v0, v1, d0, d1],
      [v1, v2, d1, d2],
      [v2, v0, d2, d0],
    ]

    for (const [va, vb, da, db] of edges) {
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const t = da / (da - db)
        hits.push([
          va[0] + t * (vb[0] - va[0]),
          va[1] + t * (vb[1] - va[1]),
          va[2] + t * (vb[2] - va[2]),
        ])
      }
    }

    if (hits.length === 2) {
      const [pa, pb] = hits
      segCoords.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2])
      const dx = pb[0] - pa[0]
      const dy = pb[1] - pa[1]
      const dz = pb[2] - pa[2]
      perimeterUnits += Math.hypot(dx, dy, dz)

      // Oriented area contribution relative to plane centroid
      const ra = sub3(pa, c)
      const rb = sub3(pb, c)
      signedArea2Units += dot3(cross3(ra, rb), n)
    }
  }

  return {
    planeIndex,
    circumferenceCm: +(perimeterUnits * linearScaleCmPerUnit).toFixed(2),
    areaCm2: +(Math.abs(signedArea2Units) * 0.5 * linearScaleCmPerUnit * linearScaleCmPerUnit).toFixed(2),
    segmentCount: segCoords.length / 6,
    segmentPositions: new Float32Array(segCoords),
  }
}

type Tri = [Vec3, Vec3, Vec3]

function clipTrianglesByPlane(
  tris: Tri[],
  centroid: Vec3,
  normal: Vec3,
  keepBelow: boolean,
): Tri[] {
  const n = normalizeVec3(normal)
  const sign = keepBelow ? 1 : -1
  const out: Tri[] = []
  const capEdges: [Vec3, Vec3][] = []

  const sd = (v: Vec3): number => {
    const d =
      ((v[0] - centroid[0]) * n[0] +
        (v[1] - centroid[1]) * n[1] +
        (v[2] - centroid[2]) * n[2]) *
      sign
    return Math.abs(d) < EPS ? EPS : d
  }

  const lerp = (a: Vec3, b: Vec3, da: number, db: number): Vec3 => {
    const t = da / (da - db)
    return [
      a[0] + t * (b[0] - a[0]),
      a[1] + t * (b[1] - a[1]),
      a[2] + t * (b[2] - a[2]),
    ]
  }

  for (const [v0, v1, v2] of tris) {
    const d0 = sd(v0)
    const d1 = sd(v1)
    const d2 = sd(v2)
    const in0 = d0 < 0
    const in1 = d1 < 0
    const in2 = d2 < 0
    const cnt = (in0 ? 1 : 0) + (in1 ? 1 : 0) + (in2 ? 1 : 0)

    if (cnt === 0) continue
    if (cnt === 3) {
      out.push([v0, v1, v2])
      continue
    }

    const vs: [Vec3, Vec3, Vec3] = [v0, v1, v2]
    const ds: [number, number, number] = [d0, d1, d2]
    const ins: [boolean, boolean, boolean] = [in0, in1, in2]

    if (cnt === 1) {
      const idx = ins.indexOf(true)
      const a = vs[idx]
      const b = vs[(idx + 1) % 3]
      const c = vs[(idx + 2) % 3]
      const da = ds[idx]
      const db = ds[(idx + 1) % 3]
      const dc = ds[(idx + 2) % 3]
      const pab = lerp(a, b, da, db)
      const pac = lerp(a, c, da, dc)
      out.push([a, pab, pac])
      capEdges.push([pac, pab])
    } else {
      const idx = ins.indexOf(false)
      const c = vs[idx]
      const a = vs[(idx + 1) % 3]
      const b = vs[(idx + 2) % 3]
      const dc = ds[idx]
      const da = ds[(idx + 1) % 3]
      const db = ds[(idx + 2) % 3]
      const pca = lerp(c, a, dc, da)
      const pcb = lerp(c, b, dc, db)
      out.push([a, b, pcb])
      out.push([a, pcb, pca])
      capEdges.push([pca, pcb])
    }
  }

  if (capEdges.length > 0) {
    let sx = 0, sy = 0, sz = 0
    for (const [p] of capEdges) {
      sx += p[0]; sy += p[1]; sz += p[2]
    }
    const center: Vec3 = [sx / capEdges.length, sy / capEdges.length, sz / capEdges.length]
    for (const [p1, p2] of capEdges) {
      out.push([center, p1, p2])
    }
  }

  return out
}

function trianglesVolume(tris: Tri[]): number {
  let vol6 = 0
  for (const [v0, v1, v2] of tris) {
    vol6 += dot3(v0, cross3(v1, v2))
  }
  return Math.abs(vol6) / 6
}

/**
 * Mirrors compute/service/app.py cutting semantics in real time on the client:
 * - 0 planes: full watertight mesh volume
 * - 1 plane: keeps geometry below the plane ((v - c) . n <= 0)
 * - 2 planes: keeps geometry lying between the lower and upper planes
 * Returns clipped volume in cm³ AND clipped BufferGeometry for optional instant preview.
 */
export function computeClippedMesh(
  positions: Float32Array | ArrayLike<number>,
  indices: Uint32Array | Uint16Array | ArrayLike<number> | null,
  planes: CuttingPlane[],
  linearScaleCmPerUnit = 1,
): { volumeCm3: number; clippedTriangles: Tri[] } {
  const count = indices ? indices.length : Math.floor(positions.length / 3)
  let tris: Tri[] = []
  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = (indices ? indices[i] : i) * 3
    const i1 = (indices ? indices[i + 1] : i + 1) * 3
    const i2 = (indices ? indices[i + 2] : i + 2) * 3
    tris.push([
      [positions[i0], positions[i0 + 1], positions[i0 + 2]],
      [positions[i1], positions[i1 + 1], positions[i1 + 2]],
      [positions[i2], positions[i2 + 1], positions[i2 + 2]],
    ])
  }

  const scale3Vol = linearScaleCmPerUnit ** 3

  if (planes.length === 1) {
    tris = clipTrianglesByPlane(tris, planes[0].centroid, planes[0].normal, true)
  } else if (planes.length >= 2) {
    // Sort the two planes along the first plane's normalized normal so lower/upper are invariant
    const axis = normalizeVec3(planes[0].normal)
    const p0Proj = dot3(planes[0].centroid, axis)
    const p1Proj = dot3(planes[1].centroid, axis)
    const [lower, upper] = p0Proj <= p1Proj ? [planes[0], planes[1]] : [planes[1], planes[0]]

    // Orient both normals along the same positive axis direction
    const lowerN = dot3(lower.normal, axis) >= 0 ? lower.normal : scale3(lower.normal, -1)
    const upperN = dot3(upper.normal, axis) >= 0 ? upper.normal : scale3(upper.normal, -1)

    tris = clipTrianglesByPlane(tris, upper.centroid, upperN, true)
    tris = clipTrianglesByPlane(tris, lower.centroid, lowerN, false)
  }

  return {
    volumeCm3: +(trianglesVolume(tris) * scale3Vol).toFixed(1),
    clippedTriangles: tris,
  }
}

export function trianglesToBufferGeometry(tris: Tri[]): THREE.BufferGeometry {
  const positions = new Float32Array(tris.length * 9)
  for (let i = 0; i < tris.length; i++) {
    const [a, b, c] = tris[i]
    const o = i * 9
    positions[o] = a[0]; positions[o + 1] = a[1]; positions[o + 2] = a[2]
    positions[o + 3] = b[0]; positions[o + 4] = b[1]; positions[o + 5] = b[2]
    positions[o + 6] = c[0]; positions[o + 7] = c[1]; positions[o + 8] = c[2]
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  g.computeVertexNormals()
  g.computeBoundingBox()
  return g
}

/**
 * Generates an anatomically contoured watertight calf mesh (in cm, Y from 0 to 40 cm).
 * `swellingFactor` scales the mid-calf girth (e.g., 1.0 = normal, 1.15 = moderate edema).
 */
export function createProceduralLegGeometry(
  swellingFactor = 1.0,
  heightCm = 40,
  radialSegments = 64,
  heightSegments = 48,
): { geometry: THREE.BufferGeometry; defaultPlanes: CuttingPlane[] } {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0)]
  for (let i = 0; i <= heightSegments; i++) {
    const t = i / heightSegments
    // Realistic lower-leg silhouette: narrow ankle -> gastrocnemius bulge -> taper below knee
    const ankle = 3.85
    const calfBulge = 2.45 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 1.35) * swellingFactor
    const kneeFlare = 0.85 * Math.pow(t, 3.2)
    const r = ankle + calfBulge + kneeFlare
    pts.push(new THREE.Vector2(r, t * heightCm))
  }
  pts.push(new THREE.Vector2(0, heightCm))

  const geometry = new THREE.LatheGeometry(pts, radialSegments)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()

  const defaultPlanes: CuttingPlane[] = [
    { centroid: [0, 8, 0], normal: [0, 1, 0], npts: 420 },
    { centroid: [0, 32, 0], normal: [0, 1, 0], npts: 510 },
  ]

  return { geometry, defaultPlanes }
}
