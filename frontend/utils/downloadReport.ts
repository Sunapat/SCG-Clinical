/// <reference lib="es2022.intl" />
import type { ExamRecord, Patient, User } from '../types'
import type { Lang } from '../i18n/translations'
import { isPositiveFinite } from '../lib/clinicalValidation'

export type ReportFormat = 'detailed' | 'measurements'
export interface DownloadReportInput {
  patient: Patient
  exams: ExamRecord[]
  doctor: User
  lang: Lang
  format: ReportFormat
}
export interface ReportLine { label: string; value: string }
export interface ReportSection { heading: string; lines: ReportLine[] }

// Shared by the browser renderer and tests. Never infer diagnoses or convert missing values to zero.
export function buildReportSections({ patient, exams, doctor, lang, format }: DownloadReportInput): ReportSection[] {
  if (doctor.role !== 'doctor' || patient.archivedAt || patient.doctor !== doctor.username || !exams.length || exams.some(e => e.patientId !== patient.id) || new Set(exams.map(e => e.id)).size !== exams.length) throw new Error('Report unavailable: patient or examination mismatch / ไม่สามารถสร้างรายงานได้')
  if (format !== 'detailed' && format !== 'measurements') throw new Error('Unsupported report format')
  const tr = (en: string, th: string) => lang === 'th' ? th : en
  const missing = tr('Not recorded', 'ไม่ได้บันทึก')
  const value = (text?: string) => text?.trim() ? text : missing
  const measurement = (n: number | null | undefined, unit: string) => isPositiveFinite(n) ? `${n.toFixed(1)} ${unit}` : missing
  const line = (en: string, th: string, text?: string): ReportLine => ({ label: tr(en, th), value: value(text) })
  const sections: ReportSection[] = [{ heading: tr('Patient and report details', 'ข้อมูลผู้ป่วยและรายงาน'), lines: [
    line('Patient ID', 'รหัสผู้ป่วย', patient.id), line('Patient name', 'ชื่อผู้ป่วย', patient.name), line('Date of birth', 'วันเกิด', patient.dob), line('Gender', 'เพศ', patient.gender === 'male' ? tr('Male','ชาย') : tr('Female','หญิง')), line('Physician', 'แพทย์ผู้รับผิดชอบ', doctor.name), line('Generated (Bangkok)', 'วันที่ออกรายงาน (กรุงเทพฯ)', new Date().toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { timeZone: 'Asia/Bangkok' })),
    ...(format === 'detailed' ? [line('Patient symptom summary', 'อาการผู้ป่วย', patient.symptom), line('Medical history', 'ประวัติการแพทย์', patient.medicalHistory)] : []),
  ] }]
  for (const e of [...exams].sort((a,b) => a.visitNumber-b.visitNumber || (a.revision??1)-(b.revision??1))) {
    const lines: ReportLine[] = [line('Examination ID', 'รหัสผลตรวจ', e.id), line('Examination date', 'วันที่ตรวจ', e.date), line('Symptom summary', 'อาการโดยสังเขป', e.symptomSummary)]
    for (const side of ['left','right'] as const) {
      if (e.side !== 'both' && e.side !== side) continue
      const m = e[side]
      const title = side === 'left' ? tr('Left leg','ขาซ้าย') : tr('Right leg','ขาขวา')
      const source = m?.source === 'research-compute' ? tr('Research compute — not clinically validated','ผลประมวลผลวิจัย — ยังไม่ยืนยันทางคลินิก') : m?.source === 'synthetic' ? tr('Synthetic','ข้อมูลสังเคราะห์') : tr('Unverified legacy / unavailable','ข้อมูลเก่าที่ยังไม่ยืนยัน / ไม่พร้อมใช้งาน')
      lines.push({label: title + ' · ' + tr('Source','แหล่งข้อมูล'),value:source},{label:title + ' · ' + tr('Circumference','เส้นรอบวง'),value:measurement(m?.circumferenceCm,'cm')},{label:title + ' · ' + tr('Volume','ปริมาตร'),value:measurement(m?.volumeCm3,'cm³')})
    }
    if (format === 'detailed') lines.push(line('Clinician-entered diagnosis', 'การวินิจฉัยที่แพทย์บันทึก', e.diagnosis), line('Clinician-entered blood test notes', 'ข้อมูลผลตรวจเลือดที่แพทย์บันทึก', e.bloodTestNotes), line('Additional notes', 'บันทึกเพิ่มเติม', e.notes))
    sections.push({heading: `${tr('Visit','ครั้งที่')} ${e.visitNumber} · ${tr('Revision','ฉบับ')} ${e.revision??1}`, lines})
  }
  return sections
}

// A minimal PDF 1.4 writer for browser-rendered JPEG pages; no remote services or dependencies.
// Each JPEG is an A4 page. The print preview remains available for selectable text.
export function encodeImagePdf(pages: { bytes: Uint8Array; width: number; height: number }[]): ArrayBuffer {
  if (!pages.length) throw new Error('Empty report')
  const encoder = new TextEncoder()
  const chunks: Uint8Array[] = []
  let length = 0
  const offsets: number[] = [0]
  const add = (part: string | Uint8Array) => { const b = typeof part === 'string' ? encoder.encode(part) : part; chunks.push(b); length += b.length }
  const object = (id: number, body: string, stream?: Uint8Array) => { offsets[id] = length; add(`${id} 0 obj\n${body}`); if (stream) {add('\nstream\n'); add(stream); add('\nendstream')} add('\nendobj\n') }
  add('%PDF-1.4\n%'); add(new Uint8Array([226,227,207,211,10]))
  object(1,'<< /Type /Catalog /Pages 2 0 R >>')
  object(2,`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>`${3+i*3} 0 R`).join(' ')}] >>`)
  pages.forEach((p,i)=>{
    const page=3+i*3, image=page+1, content=page+2
    const commands=encoder.encode('q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n')
    object(page,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`)
    object(image,`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>`,p.bytes)
    object(content,`<< /Length ${commands.length} >>`,commands)
  })
  const xref=length
  add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for(let i=1;i<offsets.length;i++) add(`${String(offsets[i]).padStart(10,'0')} 00000 n \n`)
  add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new ArrayBuffer(length), dest=new Uint8Array(out); let pos=0
  for(const chunk of chunks){dest.set(chunk,pos);pos+=chunk.length}
  return out
}

export async function createReportPdf(input: DownloadReportInput): Promise<Blob> {
  const sections=buildReportSections(input)
  // Explicitly wait for the bundled Thai font and every text glyph used in the report.
  const sample=sections.flatMap(s=>[s.heading,...s.lines.flatMap(l=>[l.label,l.value])]).join(' ')
  if (document.fonts) {
    await Promise.all([document.fonts.load('400 14px "Noto Sans Thai"',sample),document.fonts.load('600 14px "Noto Sans Thai"',sample)])
    await document.fonts.ready
  }
  const tr=(en:string,th:string)=>input.lang==='th'?th:en
  const W=620,H=877,M=38,B=H-53
  const font=(weight:number,size:number)=>`${weight} ${size}px "Noto Sans Thai", -apple-system, BlinkMacSystemFont, system-ui, sans-serif`
  const pages: HTMLCanvasElement[]=[]
  let ctx!: CanvasRenderingContext2D
  let y=0
  const setFont=(weight=400,size=14)=>{ctx.font=font(weight,size);ctx.fillStyle='#12243a'}
  const segment=(text:string,granularity:'word'|'grapheme')=> typeof Intl.Segmenter==='function' ? Array.from(new Intl.Segmenter(input.lang,{granularity}).segment(text),p=>p.segment) : Array.from(text)
  const wrap=(text:string,max:number):string[]=>{
    const result:string[]=[]
    for(const paragraph of text.split(/\r?\n/)){
      let line=''
      for(const token of segment(paragraph,'word')){
        if(ctx.measureText(line+token).width<=max){line+=token;continue}
        if(line.trim()) result.push(line.trimEnd());line=''
        for(const g of segment(token.trimStart(),'grapheme')){if(line&&ctx.measureText(line+g).width>max){result.push(line);line=''}line+=g}
      }
      result.push(line.trimEnd())
    }
    return result
  }
  const begin=()=>{
    const canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*2
    const context=canvas.getContext('2d',{alpha:false});if(!context) throw new Error('PDF rendering unavailable')
    ctx=context;ctx.scale(2,2);ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);ctx.textBaseline='top';pages.push(canvas)
    ctx.fillStyle='#1456a0';ctx.fillRect(0,0,W,8);setFont(600,18);ctx.fillText(tr('Leg Swelling Monitor · SCG × MUICT','ระบบติดตามอาการขาบวม · SCG × MUICT'),M,26)
    ctx.fillStyle='#fff4dc';ctx.fillRect(M,59,W-2*M,48);setFont(600,13);ctx.fillStyle='#713d00';ctx.fillText(tr('TEST REPORT — NOT FOR CLINICAL USE','รายงานทดสอบ — ห้ามใช้ทางคลินิก'),M+10,66);setFont(400,11);ctx.fillText(tr('Synthetic, research or unverified legacy records','ข้อมูลสังเคราะห์ วิจัย หรือข้อมูลเก่าที่ยังไม่ยืนยัน'),M+10,87)
    setFont(600,12);y=118;for(const l of wrap(`${tr('Patient ID','รหัสผู้ป่วย')}: ${input.patient.id}`,W-2*M)){ctx.fillText(l,M,y);y+=19}
    y+=12
  }
  begin()
  for(const section of sections){
    const continueSection=()=>{begin();setFont(600,12);for(const h of wrap(section.heading+' · '+tr('continued','ต่อ'),W-2*M)){ctx.fillText(h,M,y);y+=19}}
    if(y+90>B)begin();setFont(600,17);ctx.fillText(section.heading,M,y);y+=32
    for(const item of section.lines){
      setFont(600,12);const labels=wrap(item.label,W-2*M);setFont();const lines=wrap(item.value,W-2*M-8)
      if(y+labels.length*19+24>B)continueSection()
      setFont(600,12);for(const l of labels){ctx.fillText(l,M,y);y+=19}
      setFont();for(const l of lines){if(y+23>B){continueSection();setFont(600,12);for(const label of labels){ctx.fillText(label,M,y);y+=19}setFont()}ctx.fillText(l,M+8,y);y+=23}
      y+=8
    }
    y+=10
  }
  const encoded=[]
  for(let i=0;i<pages.length;i++){
    const canvas=pages[i], c=canvas.getContext('2d')!;c.font=font(400,11);c.fillStyle='#475569';c.fillText(`${tr('Test environment','สภาพแวดล้อมทดสอบ')} · ${i+1} / ${pages.length}`,M,H-33)
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PDF page encoding failed')),'image/jpeg',0.96))
    encoded.push({bytes:new Uint8Array(await blob.arrayBuffer()),width:canvas.width,height:canvas.height});canvas.width=0;canvas.height=0
  }
  return new Blob([encodeImagePdf(encoded)],{type:'application/pdf'})
}

export async function downloadClinicalReport(input: DownloadReportInput): Promise<void> {
  const blob=await createReportPdf(input)
  const url=URL.createObjectURL(blob), link=document.createElement('a')
  // No patient name in the filename; file is generated locally and never uploaded.
  link.href=url;link.download=`leg-monitor-test-report-${input.format}.pdf`;document.body.appendChild(link)
  try{link.click()}finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),60_000)}
}
