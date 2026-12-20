import type { Side, SingleSide } from '../types'

/** Return the selected leg sides in a stable left-to-right order. */
export function getRequiredSides(side: Side): SingleSide[] {
  if (side === 'both') return ['left', 'right']
  return [side]
}

/** Toggle one leg while always keeping at least one side selected. */
export function toggleSideSelection(current: Side, target: SingleSide): Side {
  const selected = new Set<SingleSide>(getRequiredSides(current))

  if (selected.has(target)) {
    if (selected.size === 1) return current
    selected.delete(target)
  } else {
    selected.add(target)
  }

  if (selected.size === 2) return 'both'
  return selected.has('left') ? 'left' : 'right'
}

/** Visit numbers are monotonic even if older records were deleted out of order. */
export function getNextVisitNumber(visits: ReadonlyArray<{ visitNumber: number }>): number {
  return visits.reduce((highest, visit) => Math.max(highest, visit.visitNumber), 0) + 1
}

export function isPhotoCountValid(count: number, min: number, max: number): boolean {
  return Number.isInteger(count) && count >= min && count <= max
}

export function filterImageFiles(files: File[], maxFileSizeBytes: number): {
  accepted: File[]
  rejected: File[]
} {
  const accepted: File[] = []
  const rejected: File[] = []

  for (const file of files) {
    const isImage = file.type.startsWith('image/') || /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(file.name)
    if (isImage && file.size <= maxFileSizeBytes) accepted.push(file)
    else rejected.push(file)
  }

  return { accepted, rejected }
}
