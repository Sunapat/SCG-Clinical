import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Search, Users, UserPlus, ShieldCheck, FileText } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { listPatients, listDoctors, listPatientExams } from '../../services/api'
import type { Patient, User } from '../../types'
import { adminMetrics, doctorMetrics, localDay } from './dashboardMetrics'
type Snapshot = { owner: User; patients: Patient[]; values: number[] }
export default function DashboardPage() {
  const { user } = useAuth(); const { lang } = useLanguage(); const th = lang==='th'
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
  const [failed,setFailed]=useState(false)
  const [retry,setRetry]=useState(0)
  const [query,setQuery]=useState('')
  useEffect(()=>{
    if(!user) return
    let current=true
    setSnapshot(null);setFailed(false)
    async function load(owner: User) {
      const patients=await listPatients(owner,'',owner.role==='admin'?'all':'active')
      let values: number[]
      if(owner.role==='admin') { const m=adminMetrics(owner,patients,await listDoctors()); values=[m.active,m.unassigned,m.doctors,m.archived] }
      else { const exams=(await Promise.all(patients.map(p=>listPatientExams(owner,p.id)))).flat(); const m=doctorMetrics(owner,patients,exams,localDay()); values=[m.assigned,m.today,m.completed,m.noExams] }
      if(current) setSnapshot({owner,patients:patients.filter(p=>!p.archivedAt).sort((a,b)=>b.registeredAt.localeCompare(a.registeredAt)),values})
    }
    void load(user).catch(()=>{if(current)setFailed(true)})
    return ()=>{current=false}
  },[user,retry])
  if(!user) return null
  const admin=user.role==='admin';const data=snapshot?.owner===user?snapshot:null
  const labels = admin
    ? [th ? 'ผู้ป่วยที่ใช้งานอยู่' : 'Active patients', th ? 'ยังไม่ได้ระบุแพทย์' : 'Unassigned patients', th ? 'แพทย์ที่ลงทะเบียน' : 'Registered doctors', th ? 'ผู้ป่วยในคลัง' : 'Archived patients']
    : [th ? 'ผู้ป่วยที่รับผิดชอบ' : 'Assigned patients', th ? 'การตรวจวันนี้' : 'Examinations today', th ? 'การตรวจที่บันทึกแล้ว' : 'Saved examinations', th ? 'ผู้ป่วยที่ยังไม่เคยตรวจ' : 'Patients without examinations']
  const search = query.trim().toLowerCase()
  // Search only the active records already permitted by the data service.
  const matching = data?.patients.filter(p => [p.id,p.name,p.symptom,p.doctor ?? '',p.registeredAt,p.medicalHistory].join(' ').toLowerCase().includes(search)) ?? []
  const directory = search ? `/patients?${new URLSearchParams({ q: query.trim() })}` : '/patients'
  const searchLabel = th ? 'ค้นหาผู้ป่วย' : 'Search patients'
  return <section className="v16-dashboard">
    <header className="v16-dashboard-heading"><div><h1>{admin?(th?'จัดการข้อมูลผู้ป่วย':'Patient administration'):(th?'ภาพรวมผู้ป่วย':'Patient overview')}</h1><p>{th?'ระบบติดตามอาการขาบวม':'Leg Swelling Monitoring System'} · {admin?(th?'พื้นที่จัดการผู้ป่วย':'Administration'):(th?'พื้นที่ทำงานแพทย์':'Doctor workspace')}</p></div><Link className="btn btn-primary" to={admin?'/patients/new':'/patients'}>{admin?<UserPlus size={20}/>:<Users size={20}/>} {admin?(th?'ลงทะเบียนผู้ป่วย':'Register patient'):(th?'เปิดตารางผู้ป่วย':'Open patient directory')}</Link></header>
    {failed&&<div role="alert" className="alert alert-err">{th?'ไม่สามารถโหลดข้อมูลได้':'Dashboard data unavailable'} <button type="button" className="btn btn-outline" onClick={()=>setRetry(v=>v+1)}>{th?'ลองอีกครั้ง':'Retry'}</button></div>}
    <div className="v16-metric-grid" aria-busy={!data&&!failed}>{labels.map((label,i)=><article key={label} className="v16-dashboard-metric"><div className="v16-metric-surface"><strong>{data?data.values[i]:'—'}</strong></div><h2>{label}</h2></article>)}</div>
    <section className="card v16-dashboard-table"><header className="v16-dashboard-table-head"><h2>{admin?(th?'ผู้ป่วยที่ลงทะเบียนล่าสุด':'Recently registered patients'):(th?'ผู้ป่วยที่รับผิดชอบ':'My patients')}</h2><Link to={directory} className="dashboard-view-all v16-patient-entry"><span className="v16-entry-label">{th?'ดูผู้ป่วยทั้งหมด':'View all patients'} <ArrowRight size={20}/></span></Link></header>
      <div className="search-box v16-dashboard-search" role="search"><Search size={18} aria-hidden="true"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label={searchLabel} placeholder={searchLabel}/></div>
      <div className="table-wrap"><table className="clinical-table"><thead><tr><th>{th?'รหัสผู้ป่วย':'Patient ID'}</th><th>{th?'ชื่อผู้ป่วย':'Patient name'}</th><th>{th?'อาการ':'Symptoms'}</th>{admin&&<th>{th?'แพทย์':'Doctor'}</th>}<th>{th?'จัดการ':'Actions'}</th></tr></thead><tbody>
      {!data&&<tr><td colSpan={admin?5:4}>{failed?(th?'ไม่มีข้อมูล':'Unavailable'):(th?'กำลังโหลด':'Loading…')}</td></tr>}
      {data&&matching.length===0&&<tr><td colSpan={admin?5:4}>{th?'ไม่พบผู้ป่วย':'No patients'}</td></tr>}
      {matching.slice(0,6).map(p=><tr key={p.id}><td>{p.id}</td><td>{p.name}</td><td>{p.symptom||'—'}</td>{admin&&<td>{p.doctor??(th?'ยังไม่ได้ระบุ':'Unassigned')}</td>}<td><div className="row-end">{!admin&&<Link className="btn btn-primary" to={`/patients/${p.id}`}>{th?'ประวัติการตรวจ':'History'}</Link>}<Link className="btn btn-outline" to={`/patients/${p.id}/view`}>{th?'ดูข้อมูล':'View'}</Link><Link className="btn btn-outline" to={`/patients/${p.id}/edit`}>{th?'แก้ไข':'Edit'}</Link></div></td></tr>)}
      </tbody></table></div>
      {data && matching.length > 6 && <p className="dashboard-table-note">{th?`แสดง 6 จาก ${matching.length} รายการ`:`Showing 6 of ${matching.length} matching records`}</p>}
    </section>
    <div className="v16-dashboard-shortcuts"><Link className="btn btn-outline" to={admin?'/admin':'/reports'}>{admin?<ShieldCheck size={21}/>:<FileText size={21}/>} {admin?(th?'จัดการสมาชิก':'Member management'):(th?'รายงาน':'Reports')} <ArrowRight size={18}/></Link>{admin&&<Link className="btn btn-outline" to="/patients?status=archived">{th?'คลังผู้ป่วย':'Archived patients'}</Link>}</div>
  </section>
}
