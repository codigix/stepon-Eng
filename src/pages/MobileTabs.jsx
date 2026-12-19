import { useState } from 'react'
import { Camera, ChevronRight, FileDown, Plus, X } from 'lucide-react'
import { TODAY, computePayroll, fmtDate, fmtHours, inr, monthLabel, uid } from '../utils'
import { LATE_CATS, LATE_TYPES, LEAVE_TYPES, OT_MAX_MONTH, leaveBalance, otHoursOf, validateLate, validateLeave, validateOt } from '../hrm'
import { fileToDataUrl, gross } from '../utils'
import { downloadPayslip } from '../payslip'
import { Payslip } from './Payroll'

const tone = { Pending: ['#fff4de', '#8a5d0c'], Approved: ['#e2f6ef', '#0b7a5e'], Rejected: ['#fde8ec', '#b02a41'], Cancelled: ['#eef0f5', '#6c757d'] }
const Pill = ({ s }) => <span className="mob-pill" style={{ background: tone[s]?.[0], color: tone[s]?.[1] }}>{s}</span>
const Msgs = ({ err = [], warn = [] }) => <>{err.map((m) => <div key={m} className="mob-err">{m}</div>)}{warn.map((m) => <div key={m} className="mob-err" style={{ background: '#fff4de', color: '#8a5d0c' }}>{m}</div>)}</>
function Sheet({ title, onClose, onSubmit, submit = 'Submit request', children }) {
  return (
    <div className="mob-sheet"><div className="mob-sheet-in">
      <div className="mob-sheet-h"><b>{title}</b><button onClick={onClose}><X size={18} /></button></div>
      <div className="mob-sheet-b">{children}</div>
      <div className="mob-sheet-f"><button className="mob-ghost" style={{ margin: 0 }} onClick={onClose}>Cancel</button><button className="mob-btn" style={{ margin: 0 }} onClick={onSubmit}>{submit}</button></div>
    </div></div>
  )
}
const L = ({ t, children }) => <><label>{t}</label>{children}</>
const decision = (r) => r.status !== 'Pending' && (r.decisionRemarks || r.decidedBy) ? <small className="mob-dec">{r.decidedBy ? `By ${r.decidedBy}` : ''}{r.decisionRemarks ? ` · “${r.decisionRemarks}”` : ''}</small> : null

/* ================= Leave ================= */
export function LeaveTab({ me, S, set, toast }) {
  const [f, setF] = useState(null)
  const mine = S.leaves.filter((l) => l.empId === me.id).sort((a, b) => b.from.localeCompare(a.from))
  const open = () => setF({ empId: me.id, type: LEAVE_TYPES[0].name, from: TODAY, to: TODAY, half: false, session: 'First half', reason: '', contact: me.phone || '', handoverTo: '', attachment: null })
  const v = f ? validateLeave(S, f) : null
  const save = () => {
    if (v.err.length) return toast(v.err[0], 'err')
    set('leaves', (a) => [{ id: uid('L'), empId: me.id, type: f.type, from: f.from, to: f.to, days: v.days, half: !!f.half, session: f.half ? f.session : '', reason: f.reason.trim(), contact: f.contact, handoverTo: f.handoverTo, attachment: f.attachment, status: 'Pending', applied: TODAY, via: 'PWA' }, ...a])
    toast('Leave request sent to your supervisor'); setF(null)
  }
  const cancel = (l) => { set('leaves', (a) => a.map((x) => (x.id === l.id ? { ...x, status: 'Cancelled' } : x))); toast('Leave cancelled') }
  return (
    <>
      <div className="mob-card"><h3>Leave balance · {TODAY.slice(0, 4)}</h3>
        <div className="mob-bal">{LEAVE_TYPES.filter((t) => t.quota != null).map((t) => { const b = leaveBalance(S, me.id, t.name); return <div key={t.name}><b>{b.left}</b><small>{t.name.replace(' Leave', '')}</small><div className="mob-bar"><i style={{ width: `${Math.min(100, ((b.used + b.pending) / t.quota) * 100)}%` }} /></div><small>of {t.quota}</small></div> })}</div>
        <button className="mob-btn" onClick={open}><Plus size={15} style={{ verticalAlign: -3 }} /> Apply for leave</button>
      </div>
      <div className="mob-card"><h3>My leave requests</h3>
        {mine.length === 0 && <p className="mob-sub">No requests yet</p>}
        {mine.map((l) => <div className="mob-req" key={l.id}><div><b>{l.type}</b><small>{fmtDate(l.from)}{l.to !== l.from ? ` → ${fmtDate(l.to)}` : ''} · {l.days} day{l.days === 1 ? '' : 's'}{l.half ? ` (${l.session})` : ''}</small><small>{l.reason}</small>{decision(l)}</div><div style={{ textAlign: 'right' }}><Pill s={l.status} />{l.status === 'Pending' && <button className="mob-link-d" onClick={() => cancel(l)}>Cancel</button>}</div></div>)}
      </div>
      {f && <Sheet title="Apply for leave" onClose={() => setF(null)} onSubmit={save}>
        <L t="Leave type"><select className="mob-in" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{LEAVE_TYPES.map((t) => <option key={t.name} value={t.name}>{t.name}{t.quota != null ? ` (${leaveBalance(S, me.id, t.name).left} left)` : ''}</option>)}</select></L>
        <div className="mob-sub">{LEAVE_TYPES.find((t) => t.name === f.type).note}</div>
        <L t="From"><input className="mob-in" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })} /></L>
        <L t="To"><input className="mob-in" type="date" min={f.from} value={f.to} disabled={f.half} onChange={(e) => setF({ ...f, to: e.target.value })} /></L>
        <label className="mob-chk"><input type="checkbox" checked={f.half} onChange={(e) => setF({ ...f, half: e.target.checked, to: e.target.checked ? f.from : f.to })} /> Half day only</label>
        {f.half && <select className="mob-in" value={f.session} onChange={(e) => setF({ ...f, session: e.target.value })}><option>First half</option><option>Second half</option></select>}
        <div className="mob-sub">Days counted (Sundays & holidays excluded): <b>{v.days}</b></div>
        <L t="Contact number during leave"><input className="mob-in" inputMode="tel" value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></L>
        <L t="Work handed over to"><select className="mob-in" value={f.handoverTo} onChange={(e) => setF({ ...f, handoverTo: e.target.value })}><option value="">— none —</option>{S.employees.filter((x) => x.status === 'Active' && x.id !== me.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></L>
        <L t="Reason"><textarea className="mob-in" rows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></L>
        <L t={f.type === 'Sick Leave' ? 'Medical certificate (required above 2 days)' : 'Attachment (optional)'}><label className="mob-file"><Camera size={16} /> {f.attachment ? 'Attached ✓' : 'Take photo / choose file'}<input type="file" accept="image/*,.pdf" capture="environment" hidden onChange={async (e) => e.target.files[0] && setF({ ...f, attachment: await fileToDataUrl(e.target.files[0]) })} /></label></L>
        <Msgs {...v} />
      </Sheet>}
    </>
  )
}

/* ================= OT + Late / permission ================= */
export function OtLateTab({ me, S, set, toast }) {
  const [seg, setSeg] = useState('Overtime')
  const [f, setF] = useState(null)
  const myOt = S.overtime.filter((o) => o.empId === me.id).sort((a, b) => b.date.localeCompare(a.date))
  const myLate = S.lateRequests.filter((o) => o.empId === me.id).sort((a, b) => b.date.localeCompare(a.date))
  const month = TODAY.slice(0, 7)
  const used = S.overtime.filter((o) => o.empId === me.id && o.date.startsWith(month) && o.status !== 'Rejected').reduce((s, o) => s + o.hours, 0)
  const openOt = () => setF({ k: 'ot', empId: me.id, date: TODAY, fromTime: '17:30', toTime: '19:30', costCentreId: S.costCentres[0].id, workDesc: '', reason: '', preApprovedBy: '' })
  const openLate = () => setF({ k: 'late', empId: me.id, type: LATE_TYPES[0], date: TODAY, time: '', till: '', category: LATE_CATS[0], reason: '' })
  const vo = f?.k === 'ot' ? validateOt(S, f) : null
  const vl = f?.k === 'late' ? validateLate(S, f) : null
  const hourly = gross(me) / (S.company.workingDays * S.company.stdHours)
  const save = () => {
    if (f.k === 'ot') {
      if (vo.err.length) return toast(vo.err[0], 'err')
      set('overtime', (a) => [{ id: uid('O'), empId: me.id, date: f.date, fromTime: f.fromTime, toTime: f.toTime, hours: vo.hours, dayType: vo.dayType, rate: vo.rate, costCentreId: f.costCentreId, workDesc: f.workDesc.trim(), reason: f.reason.trim(), preApprovedBy: f.preApprovedBy, status: 'Pending', applied: TODAY, via: 'PWA' }, ...a]); toast('Overtime request sent')
    } else {
      if (vl.err.length) return toast(vl.err[0], 'err')
      const { k, ...rest } = f; set('lateRequests', (a) => [{ id: uid('LR'), ...rest, status: 'Pending', applied: TODAY, via: 'PWA' }, ...a]); toast('Sent for approval')
    }
    setF(null)
  }
  return (
    <>
      <div className="mob-seg">{['Overtime', 'Late / permission'].map((s) => <button key={s} className={seg === s ? 'on' : ''} onClick={() => setSeg(s)}>{s}</button>)}</div>
      {seg === 'Overtime' ? (
        <>
          <div className="mob-card"><h3>Overtime · {monthLabel(month)}</h3><p className="mob-sub">Used <b>{used}</b> of {OT_MAX_MONTH} h this month · max 4 h a day · Sunday 2.5×, holiday 3×</p><button className="mob-btn" onClick={openOt}><Plus size={15} style={{ verticalAlign: -3 }} /> Add overtime</button></div>
          <div className="mob-card"><h3>My overtime</h3>{myOt.length === 0 && <p className="mob-sub">No entries yet</p>}
            {myOt.map((o) => <div className="mob-req" key={o.id}><div><b>{fmtDate(o.date)} · {o.hours} h</b><small>{o.fromTime ? `${o.fromTime} → ${o.toTime} · ` : ''}{o.dayType || 'Weekday'} · {o.rate || S.company.otRate}×</small><small>{o.workDesc || o.reason}</small>{decision(o)}</div><Pill s={o.status} /></div>)}</div>
        </>
      ) : (
        <>
          <div className="mob-card"><h3>Late coming & permission</h3><p className="mob-sub">Explain a late arrival (an approved explanation excuses the late mark) or ask for a short leave of up to 2 hours.</p><button className="mob-btn" onClick={openLate}><Plus size={15} style={{ verticalAlign: -3 }} /> New request</button></div>
          <div className="mob-card"><h3>My requests</h3>{myLate.length === 0 && <p className="mob-sub">No requests yet</p>}
            {myLate.map((o) => <div className="mob-req" key={o.id}><div><b>{o.type}</b><small>{fmtDate(o.date)} · {o.time}{o.till ? ` → ${o.till}` : ''} · {o.category}</small><small>{o.reason}</small>{decision(o)}</div><Pill s={o.status} /></div>)}</div>
        </>
      )}
      {f?.k === 'ot' && <Sheet title="Overtime entry" onClose={() => setF(null)} onSubmit={save}>
        <L t="Date"><input className="mob-in" type="date" max={TODAY} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></L>
        <div style={{ display: 'flex', gap: 10 }}><div style={{ flex: 1 }}><L t="OT from"><input className="mob-in" type="time" value={f.fromTime} onChange={(e) => setF({ ...f, fromTime: e.target.value })} /></L></div><div style={{ flex: 1 }}><L t="OT to"><input className="mob-in" type="time" value={f.toTime} onChange={(e) => setF({ ...f, toTime: e.target.value })} /></L></div></div>
        <div className="mob-sub"><b>{otHoursOf(f.fromTime, f.toTime)} h</b> · {vo.dayType} · {vo.rate}× → est. <b>{inr(Math.round(vo.hours * hourly * vo.rate))}</b></div>
        <L t="Cost centre / project"><select className="mob-in" value={f.costCentreId} onChange={(e) => setF({ ...f, costCentreId: e.target.value })}>{S.costCentres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></L>
        <L t="Pre-approved by"><select className="mob-in" value={f.preApprovedBy} onChange={(e) => setF({ ...f, preApprovedBy: e.target.value })}><option value="">— select —</option>{S.employees.filter((x) => x.role !== 'Employee' && x.status === 'Active').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></L>
        <L t="Work done during OT"><input className="mob-in" value={f.workDesc} onChange={(e) => setF({ ...f, workDesc: e.target.value })} /></L>
        <L t="Reason / urgency"><textarea className="mob-in" rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></L>
        <Msgs {...vo} />
      </Sheet>}
      {f?.k === 'late' && <Sheet title="Late coming / permission" onClose={() => setF(null)} onSubmit={save} submit="Submit">
        <L t="Type"><select className="mob-in" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{LATE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></L>
        <L t="Date"><input className="mob-in" type="date" max={TODAY} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></L>
        <L t={vl.need}><input className="mob-in" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></L>
        {f.type.startsWith('Short') && <L t="Permission until"><input className="mob-in" type="time" value={f.till} onChange={(e) => setF({ ...f, till: e.target.value })} /></L>}
        <L t="Category"><select className="mob-in" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{LATE_CATS.map((t) => <option key={t}>{t}</option>)}</select></L>
        <L t="Reason"><textarea className="mob-in" rows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></L>
        <Msgs {...vl} />
      </Sheet>}
    </>
  )
}

/* ================= Payslips ================= */
export function PayslipTab({ me, S }) {
  const months = ['2026-12', '2026-11', '2026-10'].filter((m) => m >= me.dateOfJoining.slice(0, 7))
  const [m, setM] = useState(null)
  const p = m ? computePayroll(me, m, S) : null
  return (
    <>
      <div className="mob-card"><h3>My payslips</h3>
        {months.map((x) => { const q = computePayroll(me, x, S); return <button className="mob-pay" key={x} onClick={() => setM(x)}><div><b>{monthLabel(x)}</b><small>{q.partial ? 'In progress · provisional' : 'Final'}</small></div><div style={{ textAlign: 'right' }}><b>{inr(q.net)}</b><small>Net pay</small></div><ChevronRight size={16} /></button> })}
      </div>
      {p && <div className="mob-sheet"><div className="mob-sheet-in">
        <div className="mob-sheet-h"><b>Payslip · {monthLabel(m)}</b><button onClick={() => setM(null)}><X size={18} /></button></div>
        <div className="mob-sheet-b" style={{ padding: '0 12px 12px' }}><div className="mob-paper"><Payslip e={me} p={p} month={m} /></div></div>
        <div className="mob-sheet-f"><button className="mob-btn" style={{ margin: 0 }} onClick={() => downloadPayslip(S, me, m, p)}><FileDown size={15} style={{ verticalAlign: -3 }} /> Download PDF payslip</button></div>
      </div></div>}
    </>
  )
}
