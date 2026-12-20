import type {
  ComputeJobStatus,
  CuttingLineFile,
  CuttingPlane,
  FramingReport,
  Reconstruction,
  SingleSide,
} from '../types'
import { STAGE_LABELS } from '../types'
import { parseVolumesCsv } from '../lib/csv'
import { isPositiveFinite, requireCalibration } from '../lib/clinicalValidation'
import {
  computeClippedMesh,
  computePlaneSliceRaw,
  createProceduralLegGeometry,
  trianglesToBufferGeometry,
} from '../lib/geometry'
import { loadMeshFile } from '../lib/meshLoader'

import { COMPUTE_URL, computeEnabled } from './computeConfig'
export { COMPUTE_URL, computeEnabled }

export const MIN_PHOTOS = 6
export const MAX_PHOTOS = 12
export const MAX_FILE_BYTES = 25 * 1024 * 1024

function isEnLocale(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en'
}

export interface PollOptions {
  signal?: AbortSignal
  timeoutMs?: number
  onProgress?: (status: ComputeJobStatus, message: string) => void
}

export class ComputeClientError extends Error {
  status?: number
  log?: string[]
  constructor(message: string, status?: number, log?: string[]) {
    super(message)
    this.name = 'ComputeClientError'
    this.status = status
    this.log = log
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  const abortMsg = isEnLocale() ? 'Processing cancelled' : 'การประมวลผลถูกยกเลิก'
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException(abortMsg, 'AbortError'))
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException(abortMsg, 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function fetchJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    signal,
    cache: 'no-store',
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const detail =
      body && typeof body.detail === 'string'
        ? body.detail
        : `${res.status} ${res.statusText}`
    throw new ComputeClientError(detail, res.status)
  }
  return res.json() as Promise<T>
}

export function getPrepImageUrl(jobId: string, filename: string): string {
  if (!computeEnabled) return ''
  return `${COMPUTE_URL}/jobs/${encodeURIComponent(jobId)}/files/prep/${encodeURIComponent(filename)}`
}

export function validateRecutPlanes(planes: CuttingPlane[]): void {
  if (planes.length < 1 || planes.length > 2) {
    throw new ComputeClientError(
      isEnLocale()
        ? 'Maximum 2 cutting planes allowed (1 plane = below plane, 2 planes = segment between planes)'
        : 'กำหนดระนาบตัดได้สูงสุด 2 ระนาบ (1 ระนาบ = วัดส่วนใต้ระนาบ, 2 ระนาบ = วัดส่วนระหว่างกลาง)',
      400,
    )
  }
  for (const p of planes) {
    const normLen = Math.hypot(p.normal[0], p.normal[1], p.normal[2])
    if (!p.centroid.every(Number.isFinite) || !Number.isFinite(normLen) || normLen < 1e-6) {
      throw new ComputeClientError(
        isEnLocale()
          ? 'Invalid cutting plane normal vector (zero length)'
          : 'เวกเตอร์ normal ของระนาบตัดไม่ถูกต้อง (ความยาวเป็นศูนย์)',
        400,
      )
    }
  }
}

export class ComputeClient {
  private readonly baseUrl: string

  constructor(baseUrl = COMPUTE_URL) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  async checkHealth(signal?: AbortSignal): Promise<{ ok: boolean; queue: number }> {
    return fetchJson(this.baseUrl, '/health', { method: 'GET' }, signal)
  }

  async submitForFraming(
    files: File[],
    opts: PollOptions = {},
  ): Promise<{ jobId: string; status: ComputeJobStatus }> {
    if (files.length < MIN_PHOTOS || files.length > MAX_PHOTOS) {
      throw new ComputeClientError(
        isEnLocale()
          ? `Upload between ${MIN_PHOTOS}–${MAX_PHOTOS} photos (${files.length} selected)`
          : `ต้องอัปโหลดรูปภาพระหว่าง ${MIN_PHOTOS}-${MAX_PHOTOS} รูป (ตอนนี้เลือก ${files.length} รูป)`,
        400,
      )
    }
    for (const f of files) {
      if (f.size > MAX_FILE_BYTES) {
        throw new ComputeClientError(
          isEnLocale()
            ? `File ${f.name} exceeds 25 MB (${(f.size / 1e6).toFixed(1)} MB)`
            : `ไฟล์ ${f.name} มีขนาดใหญ่เกิน 25 MB (${(f.size / 1e6).toFixed(1)} MB)`,
          400,
        )
      }
    }

    const form = new FormData()
    files.forEach((f) => form.append('files', f))

    const { job_id } = await fetchJson<{ job_id: string; frames: number }>(
      this.baseUrl,
      '/jobs',
      { method: 'POST', body: form },
      opts.signal,
    )

    const status = await this.pollUntil(job_id, 'awaiting-framing', opts)
    return { jobId: job_id, status }
  }

  async runCalibration(
    jobId: string,
    strict: boolean,
    side: SingleSide,
    opts: PollOptions = {},
  ): Promise<Reconstruction> {
    if (!strict) throw new ComputeClientError('Image quality validation cannot be bypassed / ไม่สามารถข้ามการตรวจสอบภาพได้')
    await fetchJson(
      this.baseUrl,
      `/jobs/${encodeURIComponent(jobId)}/run`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strict }),
      },
      opts.signal,
    )

    await this.pollUntil(jobId, 'awaiting-cut', {
      ...opts,
      timeoutMs: opts.timeoutMs ?? 5 * 60 * 1000,
    })

    const [meshFile, csvText, cuttingLine] = await Promise.all([
      this.fetchArtifactFile(jobId, 'leg_no_cut.ply', opts.signal),
      this.fetchArtifactText(jobId, 'volumes.csv', opts.signal).catch(() => ''),
      this.fetchArtifactJson<CuttingLineFile>(jobId, 'cutting_line.json', opts.signal).catch(
        () => ({ markers: [] }),
      ),
    ])

    const parsedCsv = parseVolumesCsv(csvText)
    const linearScale = requireCalibration(parsedCsv.linearScaleCmPerUnit)

    return loadMeshFile(meshFile, {
      linearScaleCmPerUnit: linearScale,
      planes: cuttingLine.markers ?? [],
      overrideVolumeCm3: null,
      method: 'calibration (--no-cut, awaiting plane confirmation)',
      confirmedCut: false,
      jobId,
      side,
    })
  }

  async confirmRecut(
    jobId: string,
    planes: CuttingPlane[],
    side: SingleSide,
    opts: PollOptions = {},
  ): Promise<Reconstruction> {
    validateRecutPlanes(planes)

    await fetchJson(
      this.baseUrl,
      `/jobs/${encodeURIComponent(jobId)}/recut`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planes }),
      },
      opts.signal,
    )

    await this.pollUntil(jobId, 'done', {
      ...opts,
      timeoutMs: opts.timeoutMs ?? 2 * 60 * 1000,
    })

    const [meshFile, csvText] = await Promise.all([
      this.fetchArtifactFile(jobId, 'leg_mesh.ply', opts.signal),
      this.fetchArtifactText(jobId, 'volumes.csv', opts.signal),
    ])

    const parsedCsv = parseVolumesCsv(csvText)
    const linearScale = requireCalibration(parsedCsv.linearScaleCmPerUnit)
    const legRow = parsedCsv.legRow
    if (!legRow || !isPositiveFinite(legRow.realVolCm3)) throw new ComputeClientError('Invalid leg volume / ปริมาตรขาไม่ถูกต้อง')

    return loadMeshFile(meshFile, {
      linearScaleCmPerUnit: linearScale,
      planes,
      overrideVolumeCm3: legRow.realVolCm3,
      method: legRow?.method ?? 'watertight (recut confirmed)',
      confirmedCut: true,
      jobId,
      side,
    })
  }

  async pollUntil(
    jobId: string,
    targetState: ComputeJobStatus['state'],
    opts: PollOptions = {},
  ): Promise<ComputeJobStatus> {
    const deadline = Date.now() + (opts.timeoutMs ?? 3 * 60 * 1000)
    let consecutiveErrors = 0
    const maxRetries = 4

    while (true) {
      if (opts.signal?.aborted) {
        throw new DOMException(isEnLocale() ? 'Processing cancelled' : 'การประมวลผลถูกยกเลิก', 'AbortError')
      }
      if (Date.now() > deadline) {
        throw new ComputeClientError(
          isEnLocale()
            ? 'GPU Compute Service timed out'
            : 'หมดเวลารอการประมวลผลจาก GPU Compute Service (Timeout)',
          504,
        )
      }

      try {
        const status = await fetchJson<ComputeJobStatus>(
          this.baseUrl,
          `/jobs/${encodeURIComponent(jobId)}`,
          { method: 'GET' },
          opts.signal,
        )
        consecutiveErrors = 0

        if (status.state === 'failed') {
          throw new ComputeClientError(
            status.error ??
              (isEnLocale() ? 'AI Pipeline processing failed' : 'การประมวลผลใน AI Pipeline ล้มเหลว'),
            500,
            status.log,
          )
        }

        const stageLabel = STAGE_LABELS[status.stage] ?? `Stage ${status.stage}`
        opts.onProgress?.(status, `${stageLabel} (${status.state})`)

        if (status.state === targetState) {
          return status
        }

        await sleep(1200, opts.signal)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err
        if (err instanceof ComputeClientError && err.status && err.status >= 400 && err.status < 500) {
          throw err
        }
        if (err instanceof ComputeClientError && err.log) {
          throw err
        }
        consecutiveErrors++
        if (consecutiveErrors > maxRetries) {
          throw err instanceof Error
            ? err
            : new ComputeClientError(
                isEnLocale()
                  ? 'Unable to connect to Compute Service'
                  : 'ไม่สามารถเชื่อมต่อ Compute Service ได้',
              )
        }
        await sleep(Math.min(8000, 1000 * 2 ** (consecutiveErrors - 1)), opts.signal)
      }
    }
  }

  private async fetchArtifactFile(jobId: string, name: string, signal?: AbortSignal): Promise<File> {
    const res = await fetch(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}/files/${name}`, {
      signal,
      cache: 'no-store',
    })
    if (!res.ok) {
      throw new ComputeClientError(
        isEnLocale()
          ? `Failed to download ${name} (${res.status})`
          : `ดาวน์โหลดไฟล์ ${name} ไม่สำเร็จ (${res.status})`,
        res.status,
      )
    }
    const blob = await res.blob()
    return new File([blob], name)
  }

  private async fetchArtifactText(jobId: string, name: string, signal?: AbortSignal): Promise<string> {
    const res = await fetch(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}/files/${name}`, {
      signal,
      cache: 'no-store',
    })
    if (!res.ok) {
      throw new ComputeClientError(
        isEnLocale()
          ? `Failed to download ${name} (${res.status})`
          : `ดาวน์โหลดไฟล์ ${name} ไม่สำเร็จ (${res.status})`,
        res.status,
      )
    }
    return res.text()
  }

  private async fetchArtifactJson<T>(jobId: string, name: string, signal?: AbortSignal): Promise<T> {
    const text = await this.fetchArtifactText(jobId, name, signal)
    return JSON.parse(text) as T
  }
}

export const defaultComputeClient = new ComputeClient()

export async function simulateFramingPass(
  photoCount: number,
  signal?: AbortSignal,
  onProgress?: (status: ComputeJobStatus, message: string) => void,
): Promise<{ jobId: string; status: ComputeJobStatus }> {
  const jobId = `demo_${Math.random().toString(36).slice(2, 10)}`
  const count = Math.max(MIN_PHOTOS, Math.min(MAX_PHOTOS, photoCount || 6))

  onProgress?.(
    {
      job_id: jobId,
      state: 'prep',
      stage: 0,
      frames: count,
      measured: false,
      error: null,
      log: [],
      queue: 0,
      framing: null,
    },
    STAGE_LABELS[0],
  )
  await sleep(600, signal)

  const frames = Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    filename: `capture_${String(i + 1).padStart(2, '0')}.jpg`,
    verdict: (i === count - 1 ? 'WARNING' : 'PASS') as 'PASS' | 'WARNING' | 'REJECTED',
    reason:
      i === count - 1
        ? 'Marker band partially occluded — usable for calibration, please verify cut plane manually'
        : 'ArUco DICT_5X5_250 reference cube detected (10.0 cm)',
  }))

  const framing: FramingReport = {
    submitted: count,
    accepted: count,
    warnings: 1,
    rejected: 0,
    usable: true,
    all_passed: false,
    frames,
  }

  const status: ComputeJobStatus = {
    job_id: jobId,
    state: 'awaiting-framing',
    stage: 0,
    frames: count,
    measured: false,
    error: null,
    log: [],
    queue: 0,
    framing,
  }
  onProgress?.(
    status,
    isEnLocale()
      ? 'Stage 0 framing complete — awaiting physician review'
      : 'Stage 0 ตรวจสอบเฟรมเสร็จสิ้น — รอแพทย์ยืนยัน',
  )
  return { jobId, status }
}

export async function simulateCalibrationPass(
  jobId: string,
  side: SingleSide,
  swellingFactor: number,
  signal?: AbortSignal,
  onProgress?: (status: ComputeJobStatus, message: string) => void,
): Promise<Reconstruction> {
  for (let stage = 1; stage <= 6; stage++) {
    onProgress?.(
      {
        job_id: jobId,
        state: 'running',
        stage,
        frames: 6,
        measured: false,
        error: null,
        log: [],
        queue: 0,
        framing: null,
      },
      STAGE_LABELS[stage],
    )
    await sleep(300, signal)
  }

  const { geometry, defaultPlanes } = createProceduralLegGeometry(swellingFactor)
  const pos = geometry.attributes.position.array as Float32Array
  const idx = geometry.index ? (geometry.index.array as Uint32Array | Uint16Array) : null
  const slice = computePlaneSliceRaw(pos, idx, defaultPlanes[1], 1, 1)

  return {
    geometry,
    asPoints: false,
    volume: null,
    circ: slice.circumferenceCm,
    linearScaleCmPerUnit: 1,
    planes: defaultPlanes,
    name: `${jobId}_leg_no_cut.ply (demo)`,
    method: 'calibration (--no-cut, awaiting plane confirmation)',
    jobId,
    side,
    confirmedCut: false,
  }
}

export async function simulateRecutPass(
  uncutReconstruction: Reconstruction,
  planes: CuttingPlane[],
  signal?: AbortSignal,
  onProgress?: (status: ComputeJobStatus, message: string) => void,
): Promise<Reconstruction> {
  validateRecutPlanes(planes)
  const jobId = uncutReconstruction.jobId ?? 'demo'

  for (const stage of [5, 6]) {
    onProgress?.(
      {
        job_id: jobId,
        state: 'running',
        stage,
        frames: 6,
        measured: true,
        error: null,
        log: [],
        queue: 0,
        framing: null,
      },
      `${STAGE_LABELS[stage]} (Recut)`,
    )
    await sleep(340, signal)
  }

  const pos = uncutReconstruction.geometry.attributes.position.array as Float32Array
  const idx = uncutReconstruction.geometry.index
    ? (uncutReconstruction.geometry.index.array as Uint32Array | Uint16Array)
    : null
  const scale = uncutReconstruction.linearScaleCmPerUnit

  const { volumeCm3, clippedTriangles } = computeClippedMesh(pos, idx, planes, scale)
  const cutGeometry = trianglesToBufferGeometry(clippedTriangles)

  const primaryPlane = planes.length > 0 ? planes[planes.length - 1] : null
  const slice = primaryPlane
    ? computePlaneSliceRaw(pos, idx, primaryPlane, scale, planes.length - 1)
    : null

  return {
    geometry: cutGeometry,
    asPoints: false,
    volume: volumeCm3,
    circ: slice && slice.circumferenceCm > 0 ? slice.circumferenceCm : uncutReconstruction.circ,
    linearScaleCmPerUnit: scale,
    planes,
    name: `${jobId}_leg_cut.ply (confirmed)`,
    method: 'watertight (recut confirmed)',
    jobId,
    side: uncutReconstruction.side,
    confirmedCut: true,
  }
}
