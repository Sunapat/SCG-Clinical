import type { ExamRecord, Patient, User } from '../types'
import type { Lang } from '../i18n/translations'
import { isPositiveFinite } from '../lib/clinicalValidation'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}


function collectLocalFontFaces(): string {
  if (typeof document === 'undefined') return ''

  const collected: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      // Cross-origin stylesheets are intentionally skipped. The app's bundled
      // Fontsource stylesheets are same-origin and remain available here.
      continue
    }

    for (const rule of Array.from(rules)) {
      if (rule.type !== CSSRule.FONT_FACE_RULE) continue
      const fontFace = rule as CSSFontFaceRule
      const family = fontFace.style.getPropertyValue('font-family').replace(/[\"']/g, '').trim().toLowerCase()
      if (family !== 'inter' && family !== 'noto sans thai') continue

      const source = fontFace.style.getPropertyValue('src')
      const baseUrl = sheet.href || document.baseURI
      const absoluteSource = source.replace(/url\((['\"]?)(.*?)\1\)/g, (_match, _quote: string, path: string) => {
        if (/^(data:|https?:|blob:)/i.test(path)) return `url("${path}")`
        return `url("${new URL(path, baseUrl).href}")`
      })
      const style = fontFace.style.getPropertyValue('font-style') || 'normal'
      const weight = fontFace.style.getPropertyValue('font-weight') || '400'
      const display = fontFace.style.getPropertyValue('font-display') || 'swap'
      const unicodeRange = fontFace.style.getPropertyValue('unicode-range')
      collected.push(
        `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};font-display:${display};src:${absoluteSource};${unicodeRange ? `unicode-range:${unicodeRange};` : ''}}`,
      )
    }
  }

  return Array.from(new Set(collected)).join('\n')
}

function buildTrendSvg(exams: ExamRecord[], lang: Lang): string {
  const sorted = [...exams].sort((a, b) => a.visitNumber - b.visitNumber)
  if (sorted.length < 2) return ''

  const w = 640
  const h = 190
  const padL = 54
  const padR = 20
  const padT = 18
  const padB = 34

  const values: number[] = []
  sorted.forEach((e) => {
    if (isPositiveFinite(e.left?.volumeCm3)) values.push(e.left.volumeCm3)
    if (isPositiveFinite(e.right?.volumeCm3)) values.push(e.right.volumeCm3)
  })
  if (values.length === 0) return ''

  const minV = Math.floor(Math.min(...values) * 0.92)
  const maxV = Math.ceil(Math.max(...values) * 1.06)
  const spanV = Math.max(1, maxV - minV)

  const xAt = (i: number) =>
    padL + (i / Math.max(1, sorted.length - 1)) * (w - padL - padR)
  const yAt = (v: number) =>
    padT + (1 - (v - minV) / spanV) * (h - padT - padB)

  const buildSeries = (side: 'left' | 'right', color: string) => {
    const pts = sorted
      .map((e, i) => {
        const v = side === 'left' ? e.left?.volumeCm3 : e.right?.volumeCm3
        return isPositiveFinite(v) ? { x: xAt(i), y: yAt(v), v } : null
      })
      .filter((p): p is { x: number; y: number; v: number } => p !== null)

    if (pts.length === 0) return ''
    const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    const dots = pts
      .map(
        (p) =>
          `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${color}" />` +
          `<text x="${p.x.toFixed(1)}" y="${(p.y - 8).toFixed(1)}" text-anchor="middle" font-size="10" fill="#1e293b">${p.v.toFixed(0)}</text>`,
      )
      .join('')
    return `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${polyline}" />${dots}`
  }

  const visitLabel = lang === 'en' ? 'Visit' : 'ครั้งที่'
  const xLabels = sorted
    .map(
      (e, i) =>
        `<text x="${xAt(i).toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="10" fill="#475569">${visitLabel} ${escapeHtml(String(e.visitNumber))} (${escapeHtml(e.date)})</text>`,
    )
    .join('')

  const chartTitle = lang === 'en' ? 'Leg Volume Trend (cm³)' : 'กราฟแนวโน้มปริมาตรขา (cm³)'
  const leftTxt = lang === 'en' ? 'Left Leg' : 'ขาซ้าย (Left)'
  const rightTxt = lang === 'en' ? 'Right Leg' : 'ขาขวา (Right)'

  return `
    <div style="margin:14px 0;">
      <div style="font-size:13px;font-weight:600;margin-bottom:6px;color:#0f172a;">${chartTitle}</div>
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="190" style="border:1px solid #cbd5e1;border-radius:8px;background:#fff;">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#94a3b8" />
        <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#94a3b8" />
        <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" font-size="10" fill="#64748b">${maxV}</text>
        <text x="${padL - 8}" y="${h - padB}" text-anchor="end" font-size="10" fill="#64748b">${minV}</text>
        ${buildSeries('left', '#2563eb')}
        ${buildSeries('right', '#10b981')}
        ${xLabels}
      </svg>
      <div style="display:flex;gap:16px;font-size:11px;color:#475569;margin-top:4px;">
        <span><strong style="color:#2563eb;">●</strong> ${leftTxt}</span>
        <span><strong style="color:#10b981;">●</strong> ${rightTxt}</span>
      </div>
    </div>
  `
}

export function buildClinicalReportHtml(params: {
  patient: Patient
  exams: ExamRecord[]
  doctor: User
  snapshotDataUrl?: string | null
  lang?: Lang
}): string {
  const { patient, exams, doctor, lang = 'th' } = params
  if (!exams.length || exams.some(exam => exam.patientId !== patient.id) || patient.archivedAt || doctor.role !== 'doctor' || patient.doctor !== doctor.username) throw new Error('Report unavailable: patient or examination mismatch / ไม่สามารถสร้างรายงานได้')
  const sorted = [...exams].sort((a, b) => a.visitNumber - b.visitNumber)
  const generatedAt = new Date().toLocaleString(lang === 'en' ? 'en-US' : 'th-TH', { timeZone: 'Asia/Bangkok' })
  const isEn = lang === 'en'
  const localFontFaces = collectLocalFontFaces()

  const rowsHtml = sorted
    .map((e) => {
      const volText = [
        isPositiveFinite(e.left?.volumeCm3)
          ? `${isEn ? 'L' : 'ซ้าย'}: ${e.left.volumeCm3.toFixed(1)} cm³ (${(e.left.volumeCm3 / 1000).toFixed(2)} L)`
          : null,
        isPositiveFinite(e.right?.volumeCm3)
          ? `${isEn ? 'R' : 'ขวา'}: ${e.right.volumeCm3.toFixed(1)} cm³ (${(e.right.volumeCm3 / 1000).toFixed(2)} L)`
          : null,
      ]
        .filter(Boolean)
        .join('<br/>')

      const circText = [
        isPositiveFinite(e.left?.circumferenceCm) ? `${isEn ? 'L' : 'ซ้าย'}: ${e.left.circumferenceCm.toFixed(1)} cm` : null,
        isPositiveFinite(e.right?.circumferenceCm) ? `${isEn ? 'R' : 'ขวา'}: ${e.right.circumferenceCm.toFixed(1)} cm` : null,
      ]
        .filter(Boolean)
        .join('<br/>')

      return `
        <tr>
          <td style="text-align:center;">${escapeHtml(String(e.visitNumber))} · r${escapeHtml(String(e.revision ?? 1))}<br/>${(['left','right'] as const).filter(side => e[side]).map(side => `${side === 'left' ? (isEn ? 'L' : 'ซ้าย') : (isEn ? 'R' : 'ขวา')}: ${e[side]?.source === 'research-compute' ? (isEn ? 'Research' : 'ทดสอบ') : (isEn ? 'Synthetic/legacy' : 'จำลอง/เก่า')}`).join('<br/>')}</td>
          <td>${escapeHtml(e.date)}</td>
          <td>${escapeHtml(e.symptomSummary || '-')}</td>
          <td>${circText || '-'}</td>
          <td>${volText || '-'}</td>
          <td>${escapeHtml(e.notes || '-')}<br/><strong>${isEn ? 'Diagnosis' : 'การวินิจฉัย'}:</strong> ${escapeHtml(e.diagnosis || '-')}<br/><strong>${isEn ? 'Blood test notes' : 'ข้อมูลผลตรวจเลือด'}:</strong> ${escapeHtml(e.bloodTestNotes || '-')}</td>
        </tr>
      `
    })
    .join('')

  const genderText =
    patient.gender === 'male' ? (isEn ? 'Male' : 'ชาย') : isEn ? 'Female' : 'หญิง'

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <title>${isEn ? '3D Leg Volume Report' : 'รายงานผลการตรวจวัดปริมาตรขา'} — ${escapeHtml(patient.id)}</title>
  <style>
    ${localFontFaces}
    @page { size: A4; margin: 14mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, system-ui, 'Noto Sans Thai', 'Inter', sans-serif; color: #0f172a; margin: 0; font-size: 12.5px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2563eb; padding-bottom: 10px; margin-bottom: 14px; }
    .title { font-size: 18px; font-weight: 700; color: #1e3a8a; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 8px; vertical-align: top; text-align: left; }
    td, th, .meta-grid { overflow-wrap: anywhere; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th { background: #f1f5f9; font-weight: 600; }
    .footer { margin-top: 22px; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px; }
    .banner { background: #fef3c7; color: #92400e; padding: 6px 10px; border-radius: 6px; font-size: 11px; margin-bottom: 12px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div style="padding:12px;border:2px solid #a15c00;color:#713d00;font-weight:bold;margin-bottom:12px;">${isEn ? 'TEST REPORT — NOT FOR CLINICAL USE. Synthetic, research or unverified legacy results.' : 'รายงานทดสอบ — ห้ามใช้ทางคลินิก ข้อมูลจำลอง วิจัย หรือข้อมูลเก่าที่ยังไม่ยืนยัน'}</div>
  <div class="no-print" style="background:#0f172a;color:#fff;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
    <span>${
      isEn
        ? 'Clinical Report Preview (A4 PDF) — Click Print and select "Save as PDF"'
        : 'ตัวอย่างรายงานผลตรวจ (A4 PDF) — กดปุ่มพิมพ์ แล้วเลือกบันทึกเป็น PDF'
    }</span>
    <button onclick="document.fonts.ready.then(() => window.print())" style="background:#89b6f9;color:#0f172a;border:0;padding:8px 16px;border-radius:8px;cursor:pointer;font-family:inherit;font-weight:700;">${
      isEn ? 'Print / Save as PDF' : 'พิมพ์ / บันทึกเป็น PDF'
    }</button>
  </div>

  <div class="header">
    <div>
      <div class="title">${
        isEn ? '3D Clinical Leg Volume & Edema Report' : 'รายงานผลการตรวจติดตามอาการขาบวม (3D Leg Volume Report)'
      }</div>
      <div style="color:#475569;font-size:12px;">${isEn ? 'Leg Swelling Monitoring Web Application — Research Project' : 'ระบบติดตามอาการขาบวม — โครงงานวิจัย'}</div>
    </div>
    <div style="text-align:right;font-size:11.5px;color:#475569;">
      <div>${isEn ? 'Patient ID' : 'รหัสผู้ป่วย'}: <strong>${escapeHtml(patient.id)}</strong></div>
      <div>${isEn ? 'Generated' : 'วันที่ออกรายงาน'}: ${escapeHtml(generatedAt)}</div>
    </div>
  </div>

  <div class="banner">
    ${
      isEn
        ? 'Notice: In Demo Mode, all patient records and measurements are synthetic data (no real patient data).'
        : 'หมายเหตุ: หากเป็นการทดสอบใน Demo Mode ข้อมูลทั้งหมดเป็นข้อมูลสังเคราะห์ (Synthetic Data) ไม่ใช่ข้อมูลผู้ป่วยจริง'
    }
  </div>

  <div class="meta-grid">
    <div><strong>${isEn ? 'Patient Name' : 'ชื่อ-นามสกุล'}:</strong> ${escapeHtml(patient.name)}</div>
    <div><strong>${isEn ? 'Gender / DOB' : 'เพศ / วันเกิด'}:</strong> ${genderText} / ${escapeHtml(patient.dob)}</div>
    <div><strong>${isEn ? 'Chief Symptom' : 'อาการสำคัญ'}:</strong> ${escapeHtml(patient.symptom)}</div>
    <div><strong>${isEn ? 'Attending Physician' : 'แพทย์ผู้รับผิดชอบ'}:</strong> ${escapeHtml(doctor.name)}</div>
    <div style="grid-column: 1 / -1;"><strong>${isEn ? 'Medical History' : 'ประวัติการแพทย์พื้นฐาน'}:</strong> ${escapeHtml(patient.medicalHistory || '-')}</div>
  </div>

  ${buildTrendSvg(sorted.filter(exam => (exam.left || exam.right) && (!exam.left || exam.left.source === 'research-compute') && (!exam.right || exam.right.source === 'research-compute')), lang)}

  <div style="font-size:13px;font-weight:600;margin-top:12px;">${
    isEn ? `Examination Summary (${sorted.length} visits)` : `ตารางสรุปผลการตรวจวัด (${sorted.length} ครั้ง)`
  }</div>
  <table>
    <thead>
      <tr>
        <th style="width:52px;text-align:center;">${isEn ? 'Visit' : 'ครั้งที่'}</th>
        <th style="width:92px;">${isEn ? 'Date' : 'วันที่ตรวจ'}</th>
        <th>${isEn ? 'Symptom Summary' : 'อาการโดยสังเขป'}</th>
        <th style="width:120px;">${isEn ? 'Circumference' : 'เส้นรอบวง'}</th>
        <th style="width:155px;">${isEn ? 'Leg Volume' : 'ปริมาตรขา'}</th>
        <th>${isEn ? 'Clinical Notes' : 'บันทึก/คำวินิจฉัยแพทย์'}</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || `<tr><td colspan="6" style="text-align:center;">${isEn ? 'No examinations selected' : 'ไม่มีรายการตรวจที่เลือก'}</td></tr>`}
    </tbody>
  </table>

  <div class="footer">
    <div>${isEn ? 'Physician Signature' : 'ลงชื่อแพทย์ผู้ตรวจ'}: ____________________________ (${escapeHtml(doctor.name)})</div>
    <div>Generated by Leg Swelling Monitor — test environment</div>
  </div>
</body>
</html>`

}

// Reserve the popup synchronously during the click, before awaiting data checks.
// Never put patient information into a preview until permissions are rechecked.
export function reserveReportPreview(lang: Lang): Window {
  const win = window.open('', '_blank', 'width=900,height=1020')
  if (!win) throw new Error(lang === 'en' ? 'Allow pop-ups to open the print preview. No PDF was created.' : 'กรุณาอนุญาตป๊อปอัปเพื่อเปิดตัวอย่างก่อนพิมพ์ ยังไม่ได้สร้าง PDF')
  win.opener = null
  win.document.title = lang === 'en' ? 'Preparing test report' : 'กำลังเตรียมรายงานทดสอบ'
  win.document.body.textContent = lang === 'en' ? 'Checking report selection…' : 'กำลังตรวจสอบรายการที่เลือก…'
  return win
}

export function openClinicalPdfReport(params: Parameters<typeof buildClinicalReportHtml>[0], win: Window): void {
  if (win.closed) throw new Error('Report preview closed / หน้าตัวอย่างถูกปิด')
  const html = buildClinicalReportHtml(params)
  win.document.open()
  win.document.write(html)
  win.document.close()
}
