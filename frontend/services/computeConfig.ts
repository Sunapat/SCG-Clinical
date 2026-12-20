// Tiny module so the app shell can read the mode without loading the 3D/geometry code.
export const COMPUTE_URL: string = (import.meta.env.VITE_COMPUTE_URL ?? '').replace(/\/+$/, '')
export const computeEnabled = COMPUTE_URL !== ''
