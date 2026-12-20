import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  computeClippedMesh,
  computeMeshVolumeRaw,
  computePlaneSliceRaw,
  createProceduralLegGeometry,
} from '../lib/geometry'

describe('Computational Geometry Engine', () => {
  it('computes exact signed-tetrahedra volume for a 10x10x10 cm ArUco cube', () => {
    const box = new THREE.BoxGeometry(10, 10, 10)
    const pos = box.attributes.position.array as Float32Array
    const idx = box.index ? (box.index.array as Uint16Array | Uint32Array) : null
    const vol = computeMeshVolumeRaw(pos, idx)
    expect(vol).toBeCloseTo(1000, 3)
    box.dispose()
  })

  it('computes accurate cross-section circumference and clipped volume on a closed cylinder', () => {
    // Radius = 5 cm, Height = 40 cm (y in [-20, +20])
    const R = 5
    const H = 40
    const cyl = new THREE.CylinderGeometry(R, R, H, 128, 1, false)
    const pos = cyl.attributes.position.array as Float32Array
    const idx = cyl.index ? (cyl.index.array as Uint16Array | Uint32Array) : null

    const fullVol = computeMeshVolumeRaw(pos, idx)
    const exactFull = Math.PI * R * R * H
    expect(Math.abs(fullVol - exactFull) / exactFull).toBeLessThan(0.005)

    // Cross-section at y = 0 -> exact circumference = 2 * pi * 5 ≈ 31.42 cm
    const slice = computePlaneSliceRaw(
      pos,
      idx,
      { centroid: [0, 0, 0], normal: [0, 1, 0], npts: 0 },
      1,
      0,
    )
    const exactCirc = 2 * Math.PI * R
    expect(Math.abs(slice.circumferenceCm - exactCirc) / exactCirc).toBeLessThan(0.01)
    expect(slice.segmentCount).toBeGreaterThan(100)

    // 1-plane cut at y = 0 (keeps below y = 0 -> half of cylinder)
    const cut1 = computeClippedMesh(
      pos,
      idx,
      [{ centroid: [0, 0, 0], normal: [0, 1, 0], npts: 0 }],
      1,
    )
    expect(Math.abs(cut1.volumeCm3 - exactFull / 2) / (exactFull / 2)).toBeLessThan(0.01)

    // 2-plane cut between y = -10 and y = +10 (height 20 -> half of cylinder)
    const cut2 = computeClippedMesh(
      pos,
      idx,
      [
        { centroid: [0, -10, 0], normal: [0, 1, 0], npts: 0 },
        { centroid: [0, 10, 0], normal: [0, 1, 0], npts: 0 },
      ],
      1,
    )
    expect(Math.abs(cut2.volumeCm3 - exactFull / 2) / (exactFull / 2)).toBeLessThan(0.01)
    cyl.dispose()
  })

  it('scales procedural calf volume monotonically with swelling factor', () => {
    const normal = createProceduralLegGeometry(1.0)
    const swollen = createProceduralLegGeometry(1.2)

    const vNormal = computeMeshVolumeRaw(
      normal.geometry.attributes.position.array as Float32Array,
      normal.geometry.index ? (normal.geometry.index.array as Uint16Array | Uint32Array) : null,
    )
    const vSwollen = computeMeshVolumeRaw(
      swollen.geometry.attributes.position.array as Float32Array,
      swollen.geometry.index ? (swollen.geometry.index.array as Uint16Array | Uint32Array) : null,
    )

    // Scaling gastrocnemius bulge by +20% (while ankle/knee base remain constant) increases total volume by ~11.5%
    expect(vSwollen).toBeGreaterThan(vNormal * 1.08)
    expect(vSwollen).toBeLessThan(vNormal * 1.25)
    normal.geometry.dispose()
    swollen.geometry.dispose()
  })
})
