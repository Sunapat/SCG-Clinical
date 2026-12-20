// Browser-only research/demo artifact storage. Never use for real patient data.
import { BufferGeometryLoader } from 'three'
import type { Reconstruction, SingleSide } from '../types'

type Artifact = { id: string; patientId: string; examId: string; side: SingleSide; geometry: ReturnType<Reconstruction['geometry']['toJSON']>; asPoints: boolean; photos: File[]; extraPhotos: File[] }

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('leg-exam-test-artifacts-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('artifacts', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Artifact storage unavailable'))
    req.onblocked = () => reject(new Error('Artifact storage blocked'))
  })
}

export async function storeArtifact(patientId: string, examId: string, side: SingleSide, result: Reconstruction, photos: File[], extraPhotos: File[]): Promise<string> {
  const id = crypto.randomUUID()
  const record: Artifact = { id, patientId, examId, side, geometry: result.geometry.toJSON(), asPoints: result.asPoints, photos, extraPhotos }
  const db = await openStore()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('artifacts', 'readwrite')
      tx.objectStore('artifacts').add(record)
      tx.oncomplete = () => resolve()
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Artifact save failed'))
    })
    return id
  } finally { db.close() }
}

export async function readArtifact(id: string, patientId: string, examId: string, side: SingleSide) {
  const db = await openStore()
  try {
    const value = await new Promise<Artifact | undefined>((resolve, reject) => {
      const req = db.transaction('artifacts', 'readonly').objectStore('artifacts').get(id)
      req.onsuccess = () => resolve(req.result as Artifact | undefined)
      req.onerror = () => reject(req.error)
    })
    if (!value || value.patientId !== patientId || value.examId !== examId || value.side !== side) throw new Error('Saved model unavailable / ไม่พบแบบจำลองที่บันทึกไว้')
    return { ...value, geometry: new BufferGeometryLoader().parse(value.geometry) }
  } finally { db.close() }
}

export async function removeArtifact(id: string): Promise<void> {
  const db = await openStore()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('artifacts', 'readwrite')
      tx.objectStore('artifacts').delete(id)
      tx.oncomplete = () => resolve()
      tx.onabort = tx.onerror = () => reject(tx.error)
    })
  } finally { db.close() }
}
