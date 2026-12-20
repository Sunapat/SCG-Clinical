import { useMemo } from 'react'
import * as THREE from 'three'
import { CheckCircle2, Scissors } from 'lucide-react'
import type { CuttingPlane, SliceMetrics, Vec3 } from '../types'
import { computeClippedMesh, normalizeVec3 } from '../lib/geometry'
import { useLanguage } from '../context/LanguageContext'
import LiquidSegmented from './LiquidSegmented'

interface CuttingPlaneControlsProps {
  geometry: THREE.BufferGeometry
  asPoints: boolean
  planes: CuttingPlane[]
  slices: SliceMetrics[]
  linearScaleCmPerUnit: number
  confirmedCut: boolean
  busy: boolean
  onChangePlanes: (next: CuttingPlane[]) => void
  onConfirmRecut: () => void
}

export default function CuttingPlaneControls({
  geometry,
  asPoints,
  planes,
  slices,
  linearScaleCmPerUnit,
  confirmedCut,
  busy,
  onChangePlanes,
  onConfirmRecut,
}: CuttingPlaneControlsProps) {
  const { t } = useLanguage()

  const bounds = useMemo(() => {
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const axisIndex: 1 | 2 = size.z > size.y ? 2 : 1
    const min = axisIndex === 2 ? box.min.z : box.min.y
    const max = axisIndex === 2 ? box.max.z : box.max.y
    return { box, size, center, axisIndex, min, max }
  }, [geometry])

  const estimatedClippedVol = useMemo(() => {
    if (asPoints || planes.length === 0) return null
    const pos = geometry.attributes.position.array as Float32Array
    const idx = geometry.index ? (geometry.index.array as Uint32Array | Uint16Array) : null
    return computeClippedMesh(pos, idx, planes, linearScaleCmPerUnit).volumeCm3
  }, [geometry, asPoints, planes, linearScaleCmPerUnit])

  const setPlaneCount = (count: 1 | 2) => {
    const { center, axisIndex, min, max } = bounds
    const span = max - min
    const normal: Vec3 = axisIndex === 2 ? [0, 0, 1] : [0, 1, 0]
    const makeCentroid = (posOnAxis: number): Vec3 =>
      axisIndex === 2 ? [center.x, center.y, posOnAxis] : [center.x, posOnAxis, center.z]

    if (count === 1) {
      const existing = planes[planes.length - 1]
      onChangePlanes([existing ?? { centroid: makeCentroid(min + span * 0.75), normal, npts: 0 }])
    } else {
      const upper = planes[planes.length - 1] ?? {
        centroid: makeCentroid(min + span * 0.8),
        normal,
        npts: 0,
      }
      const lower =
        planes.length >= 2
          ? planes[0]
          : { centroid: makeCentroid(min + span * 0.2), normal, npts: 0 }
      onChangePlanes([lower, upper])
    }
  }

  const updatePlaneHeight = (index: number, newCoord: number) => {
    const next = planes.map((p, i) => {
      if (i !== index) return p
      const c: Vec3 = [...p.centroid] as Vec3
      c[bounds.axisIndex] = newCoord
      return { ...p, centroid: c }
    })
    onChangePlanes(next)
  }

  const updatePlaneTilt = (index: number, deg: number) => {
    const rad = (deg * Math.PI) / 180
    const next = planes.map((p, i) => {
      if (i !== index) return p
      const n: Vec3 =
        bounds.axisIndex === 2
          ? normalizeVec3([Math.sin(rad), 0, Math.cos(rad)])
          : normalizeVec3([Math.sin(rad), Math.cos(rad), 0])
      return { ...p, normal: n }
    })
    onChangePlanes(next)
  }

  const getTiltDeg = (p: CuttingPlane): number => {
    const n = normalizeVec3(p.normal)
    const primary = bounds.axisIndex === 2 ? n[2] : n[1]
    return Math.round((Math.atan2(n[0], Math.max(primary, 0.001)) * 180) / Math.PI)
  }

  return (
    <div className="cut-panel">
      <div className="cut-panel-header">
        <div className="row-center">
          <Scissors size={16} />
          <strong>{t.cutting.title}</strong>
        </div>

        <LiquidSegmented<'1' | '2'>
          size="sm"
          disabled={busy}
          ariaLabel={t.cutting.title}
          value={planes.length === 1 ? '1' : '2'}
          onChange={(val) => setPlaneCount(val === '1' ? 1 : 2)}
          options={[
            { value: '1', label: t.cutting.onePlane },
            { value: '2', label: t.cutting.twoPlanes },
          ]}
        />
      </div>

      <p className="muted-sm">{t.cutting.desc}</p>

      <div className="plane-list">
        {planes.map((plane, idx) => {
          const coord = plane.centroid[bounds.axisIndex]
          const heightCm = ((coord - bounds.min) * linearScaleCmPerUnit).toFixed(1)
          const tilt = getTiltDeg(plane)
          const slice = slices[idx]
          const label =
            planes.length === 2
              ? idx === 0
                ? t.cutting.lowerPlane
                : t.cutting.upperPlane
              : t.cutting.primaryPlane

          return (
            <div key={idx} className="plane-card">
              <div className="plane-card-top">
                <span className={`plane-dot plane-dot-${idx}`} />
                <strong>{label}</strong>
                <span className="pill-soft num-tabular">
                  {t.cutting.height} {heightCm} cm
                  {slice && slice.circumferenceCm > 0 ? ` • ${t.cutting.circ} ${slice.circumferenceCm} cm` : ''}
                </span>
              </div>

              <label className="slider-row">
                <span>{t.cutting.heightSlider}</span>
                <input
                  type="range"
                  className="ios-slider"
                  min={bounds.min + (bounds.max - bounds.min) * 0.05}
                  max={bounds.max - (bounds.max - bounds.min) * 0.05}
                  step={(bounds.max - bounds.min) / 100}
                  value={coord}
                  disabled={busy}
                  onChange={(e) => updatePlaneHeight(idx, Number(e.target.value))}
                />
              </label>

              <label className="slider-row">
                <span className="num-tabular">
                  {t.cutting.tiltSlider} ({tilt}°)
                </span>
                <input
                  type="range"
                  className="ios-slider"
                  min={-25}
                  max={25}
                  step={1}
                  value={tilt}
                  disabled={busy}
                  onChange={(e) => updatePlaneTilt(idx, Number(e.target.value))}
                />
              </label>
            </div>
          )
        })}
      </div>

      <div className="estimate-bar">
        <div>
          <div className="muted-xs">{t.cutting.estLabel}</div>
          <div className="estimate-value num-tabular">
            {estimatedClippedVol !== null
              ? `${estimatedClippedVol.toFixed(1)} cm³ (${(estimatedClippedVol / 1000).toFixed(2)} L)`
              : '—'}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || planes.length === 0}
          onClick={onConfirmRecut}
        >
          <CheckCircle2 size={16} />
          <span>
            {busy
              ? t.cutting.btnBusy
              : confirmedCut
                ? t.cutting.btnRecut
                : t.cutting.btnConfirm}
          </span>
        </button>
      </div>
    </div>
  )
}
