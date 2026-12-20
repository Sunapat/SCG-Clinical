import type { ExamRecord } from '../../types'

export function latestExams(exams: ExamRecord[], patientId: string): ExamRecord[] {
  const owned = exams.filter(exam => exam.patientId === patientId)
  const superseded = new Set(owned.map(exam => exam.supersedesExamId).filter(Boolean))
  return owned.filter(exam => !superseded.has(exam.id)).sort((a, b) => b.visitNumber - a.visitNumber)
}

export function examRevisions(exams: ExamRecord[], patientId: string, examId: string): ExamRecord[] {
  const owned = exams.filter(exam => exam.patientId === patientId)
  const current = owned.find(exam => exam.id === examId)
  if (!current) return []
  const chain = new Map<string, ExamRecord>([[current.id, current]])
  // Traverse only linked records of the same patient and visit; tolerate cycles safely.
  let changed = true
  while (changed) {
    changed = false
    for (const exam of owned) {
      if (exam.visitNumber !== current.visitNumber || chain.has(exam.id)) continue
      if ((exam.supersedesExamId && chain.has(exam.supersedesExamId)) || [...chain.values()].some(item => item.supersedesExamId === exam.id)) {
        chain.set(exam.id, exam)
        changed = true
      }
    }
  }
  return [...chain.values()].sort((a, b) => (b.revision ?? 1) - (a.revision ?? 1))
}
