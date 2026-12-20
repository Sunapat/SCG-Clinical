import type * as THREE from 'three'

export type Role = 'doctor' | 'admin'
export type Side = 'left' | 'right' | 'both'
export type SingleSide = 'left' | 'right'
export type Gender = 'male' | 'female'

export interface User {
  id: string
  username: string
  email: string
  role: Role
  name: string
  department?: string
  address?: string
  notes?: string
}

export interface Patient {
  id: string
  firstName: string
  lastName: string
  name: string
  dob: string
  gender: Gender
  phone: string
  medicalHistory: string
  symptom: string
  doctor: string | null // username of assigned doctor
  registeredAt: string
  /** Undefined for active records, including pre-v14 data. */
  archivedAt?: string
  archivedBy?: string
}

export type Vec3 = [number, number, number]

/** Matches compute/service/app.py Plane(BaseModel) contract */
export interface CuttingPlane {
  centroid: Vec3
  normal: Vec3
  npts: number
}

/** Matches 03_clean/debug/cutting_line_levelled.json */
export interface CuttingLineFile {
  markers: CuttingPlane[]
  space?: string
}

export interface FramingFrameVerdict {
  index: number
  filename: string
  verdict: 'PASS' | 'WARNING' | 'REJECTED'
  reason?: string
  overlay?: string
  cropped?: string
}

/** Mirrors 00_prep/framing.json returned in GET /jobs/{id} -> framing */
export interface FramingReport {
  submitted: number
  accepted: number
  warnings?: number
  rejected?: number
  usable?: boolean
  all_passed?: boolean
  frames?: FramingFrameVerdict[]
}

export type ComputeJobState =
  | 'queued'
  | 'prep'
  | 'awaiting-framing'
  | 'running'
  | 'awaiting-cut'
  | 'done'
  | 'failed'

/** Mirrors GET /jobs/{id} from compute/service/app.py */
export interface ComputeJobStatus {
  job_id: string
  state: ComputeJobState
  stage: number
  frames: number
  measured: boolean
  error: string | null
  log: string[]
  queue: number
  framing: FramingReport | null
}

export interface VolumeCsvRow {
  name: string
  isRef: boolean
  volume: number
  method: string
  extX: number
  extY: number
  extZ: number
  bboxVol: number
  realVolCm3: number
  realVolL: number
  sizeXCm: number
  sizeYCm: number
  sizeZCm: number
}

export interface ParsedVolumesCsv {
  rows: VolumeCsvRow[]
  linearScaleCmPerUnit: number | null
  refRow: VolumeCsvRow | null
  legRow: VolumeCsvRow | null
}

export interface SliceMetrics {
  planeIndex: number
  circumferenceCm: number
  areaCm2: number
  segmentCount: number
  /** Flat array [x1,y1,z1, x2,y2,z2, ...] in mesh local coordinates for THREE.LineSegments */
  segmentPositions: Float32Array
}

export interface SideMeasurement {
  side: SingleSide
  jobId: string | null
  volumeCm3: number | null
  circumferenceCm: number | null
  sizeCm?: { x: number; y: number; z: number }
  linearScaleCmPerUnit: number
  planes: CuttingPlane[]
  meshName: string
  method: string
  confirmedCut: boolean
  snapshotDataUrl?: string
  artifactId?: string
  source?: 'synthetic' | 'research-compute'
  /** Procedural seed used in demo mode so saved visits reconstruct cleanly */
  demoSeed?: number
  demoSwellingFactor?: number
}

export interface ExamRecord {
  id: string
  patientId: string
  visitNumber: number
  date: string
  side: Side
  symptomSummary: string
  /** Optional clinician-entered text; no interpretation or lab reference ranges. */
  diagnosis?: string
  bloodTestNotes?: string
  notes: string
  left?: SideMeasurement
  right?: SideMeasurement
  extraPhotoCount: number
  createdBy: string
  supersedesExamId?: string
  revision?: number
}

export interface AuditLog {
  id: string
  timestamp: string
  actor: string
  action: 'CREATE_PATIENT' | 'UPDATE_PATIENT' | 'DELETE_PATIENT' | 'ARCHIVE_PATIENT' | 'RESTORE_PATIENT' | 'REASSIGN_DOCTOR' | 'CREATE_EXAM' | 'REVISE_EXAM' | 'DELETE_EXAM' | 'CREATE_USER' | 'DELETE_USER'
  target: string
  detail: string
}

export interface Reconstruction {
  geometry: THREE.BufferGeometry
  asPoints: boolean
  /** Exact mesh volume in cm³ (scaled by linearScale³) */
  volume: number | null
  /** Circumference in cm at primary cutting plane */
  circ: number | null
  linearScaleCmPerUnit: number
  planes: CuttingPlane[]
  name: string
  method: string
  jobId?: string | null
  side?: SingleSide
  confirmedCut: boolean
}

export type PipelinePhase =
  | 'idle'
  | 'uploading'
  | 'prep'
  | 'awaiting-framing'
  | 'calibrating'
  | 'awaiting-cut'
  | 'recutting'
  | 'done'
  | 'error'

export const STAGE_LABELS: Record<number, string> = {
  0: 'Stage 0: Framing Gate (ArUco + GroundingDINO + SAM)',
  1: 'Stage 1: VGGT-1B 3D Point Map Inference',
  2: 'Stage 2: Point Cloud Export & Filtering',
  3: 'Stage 3: DBSCAN Segmentation & Marker Detection',
  4: 'Stage 4: Surface Reconstruction (Poisson / Alpha)',
  5: 'Stage 5: Watertight Mesh Repair (PyMeshFix)',
  6: 'Stage 6: Real-World Scale & Volume Calculation',
}
