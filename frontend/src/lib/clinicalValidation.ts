import type { FramingReport, Reconstruction, SideMeasurement, SingleSide } from '../types'

export function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function requireCalibration(value: number | null): number {
  if (!isPositiveFinite(value)) throw new Error('Invalid calibration / การปรับเทียบสเกลไม่ถูกต้อง')
  return value
}

export function framingAccepted(report: FramingReport | null): boolean {
  if (!report || (report.usable ?? report.all_passed) !== true) return false
  if (!Number.isInteger(report.accepted) || !Number.isInteger(report.submitted) || report.accepted < 1 || report.accepted !== report.submitted) return false
  if (report.frames?.some(frame => frame.verdict === 'REJECTED')) return false
  return report.rejected === 0 || (report.rejected === undefined && report.all_passed === true)
}

export function reconstructionReady(result: Reconstruction | null, side: SingleSide): boolean {
  return Boolean(result && result.side === side && result.confirmedCut && !result.asPoints &&
    isPositiveFinite(result.volume) && isPositiveFinite(result.circ) &&
    isPositiveFinite(result.linearScaleCmPerUnit) && result.planes.length >= 1 && result.planes.length <= 2)
}

export function measurementReady(result: SideMeasurement | undefined, side: SingleSide): boolean {
  return Boolean(result && result.side === side && result.confirmedCut && result.artifactId && (result.source === 'synthetic' || result.source === 'research-compute') &&
    isPositiveFinite(result.volumeCm3) && isPositiveFinite(result.circumferenceCm) &&
    isPositiveFinite(result.linearScaleCmPerUnit) && result.planes.length >= 1 && result.planes.length <= 2)
}

export function isValidBirthDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) return false
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
  return value >= '0001-01-01' && value <= today
}
