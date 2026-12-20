// Display-only fit for a bounding sphere. Never changes geometry or calibration.
export function fitCameraDistance(radius: number, verticalFov: number, aspect: number): number {
  const vertical = verticalFov * Math.PI / 360
  const horizontal = Math.atan(Math.tan(vertical) * Math.max(aspect, 0.01))
  return Math.max(radius, 0.01) / Math.sin(Math.min(vertical, horizontal)) * 1.08
}
