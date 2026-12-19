import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, CalendarOff, Clock4, Hourglass, Plus } from 'lucide-react'
import { useStore } from '../store'
import { SelectBox, toOpts, DataTable, Badge, Card, Field, Modal, PageHead, Person, Stat, Tabs, Upload } from '../ui'
import { TODAY, dayMap, fmtDate, gross, inr, toMin, uid } from '../utils'
import { LATE_CATS, LATE_TYPES, LEAVE_TYPES, OT_MAX_DAY, OT_MAX_MONTH, OT_TYPES, SHORT_LEAVE_MONTH, leaveBalance, validateLate, validateLeave, validateOt } from '../hrm'

const Msgs = ({ v }) => <>{v.err.map((m) => <div key={m} className="note warn" style={{ marginTop: 6, background: 'var(--bad-bg, #fde8ec)', color: '#b02a41' }}>{m}</div>)}{v.warn.map((m) => <div key={m} className="note warn" style={{ marginTop: 6 }}>{m}</div>)}</>
const decider = 'Rajesh Patil'

export default function Leave() {
  const { S, set, toast, emp, cc } = useStore()
  const [sp] = useSearchParams()
  const [tab, setTab] = useState({ ot: 'Overtime', late: 'Late & permission', balances: 'Leave balances' }[sp.get('tab')] || 'Leave')
  const [form, setForm] = useState(null)
  const [dec, setDec] = useState(null)
  const [view, setView] = useState(null)
  const [stat, setStat] = useState('All')
  const [month, setMonth] = useState('2026-12')
  const active = S.employees.filter((e) => e.status === 'Active')
  const empOpts = active.map((e) => ({ value: e.id, label: e.name, sub: e.designation }))
  const chips = (rows) => (stat === 'All' ? rows : rows.filter((r) => r.status === stat))

  const decide = () => {
    if (dec.status === 'Rejected' && !dec.remarks.trim()) return toast('Give a reason for rejection', 'err')
    set(dec.k, (a) => a.map((x) => (x.id === dec.row.id ? { ...x, status: dec.status, decidedBy: decider, decidedOn: TODAY, decisionRemarks: dec.remarks } : x)))
    toast(`${dec.status}`); setDec(null); setView(null)
  }
  const Actions = ({ k, row }) => row.status === 'Pending' ? <span style={{ whiteSpace: 'nowrap' }}><button className="btn sm ok" onClick={() => setDec({ k, row, status: 'Approved', remarks: '' })}>Approve</button> <button className="btn sm bad" onClick={() => setDec({ k, row, status: 'Rejected', remarks: '' })}>Reject</button></span> : row.status === 'Approved' && row.from >= TODAY ? <button className="btn sm ghost" onClick={() => { set(k, (a) => a.map((x) => (x.id === row.id ? { ...x, status: 'Cancelled' } : x))); toast('Leave cancelled') }}>Cancel</button> : null

  /* ---------- late report ---------- */
  const lateRows = active.map((e) => {
    const days = Object.values(dayMap(S.attendance.filter((a) => a.empId === e.id && a.date.startsWith(month))))
    const all = days.filter((d) => toMin(d.firstIn) > toMin(S.company.lateAfter))
    const excused = new Set(S.lateRequests.filter((r) => r.empId === e.id && r.type === 'Late arrival' && r.status === 'Approved').map((r) => r.date))
    const lates = all.filter((d) => !excused.has(d.date))
    return { e, all, lates, excused: all.length - lates.length, mins: lates.reduce((s, d) => s + toMin(d.firstIn) - toMin(S.company.lateAfter), 0), ded: Math.floor(lates.length / 3) * 0.5 }
  }).sort((a, b) => b.lates.length - a.lates.length)

  const openLeave = () => setForm({ kind: 'leave', empId: 'E04', type: LEAVE_TYPES[0].name, from: TODAY, to: TODAY, half: false, session: 'First half', reason: '', contact: S.employees.find((e) => e.id === 'E04')?.phone || '', handoverTo: '', attachment: null })
  const openOt = () => setForm({ kind: 'ot', empId: 'E04', date: TODAY, fromTime: '17:30', toTime: '19:30', costCentreId: S.costCentres[0].id, workDesc: '', reason: '', preApprovedBy: '' })
  const openLate = (p = {}) => setForm({ kind: 'late', empId: 'E04', type: LATE_TYPES[0], date: TODAY, time: '', till: '', category: LATE_CATS[0], reason: '', ...p })

  useEffect(() => { if (sp.get('new')) ({ leave: openLeave, ot: openOt, late: () => openLate() })[sp.get('tab') === 'ot' ? 'ot' : sp.get('tab') === 'late' ? 'late' : 'leave']() /* eslint-disable-next-line */ }, [])

  return (
    <div className="page">
      <PageHead title="Leave, Overtime & Late Coming" sub="Every request is validated against policy and feeds directly into salary calculation">
        {tab === 'Leave' && <button className="btn primary" onClick={openLeave}><Plus size={15} /> Apply leave</button>}
        {tab === 'Overtime' && <button className="btn primary" onClick={openOt}><Plus size={15} /> Add overtime</button>}
        {tab === 'Late & permission' && <button className="btn primary" onClick={() => openLate()}><Plus size={15} /> Explain late / permission</button>}
      </PageHead>
      <div className="grid g4" style={{ marginBottom: 18 }}>
        <Stat icon={CalendarOff} color="c-violet" value={S.leaves.filter((l) => l.status === 'Pending').length} label="Leave pending" sub={`${S.leaves.filter((l) => l.status === 'Approved' && l.from <= TODAY && l.to >= TODAY).length} on leave today`} />
        <Stat icon={Hourglass} color="c-blue" value={S.overtime.filter((l) => l.status === 'Pending').length} label="OT pending" sub={`${S.overtime.filter((l) => l.status === 'Approved' && l.date.startsWith(month)).reduce((s, o) => s + o.hours, 0)} h approved this month`} />
        <Stat icon={Clock4} color="c-amber" value={lateRows.reduce((s, r) => s + r.lates.length, 0)} label={`Late marks · ${month}`} sub={`${lateRows.reduce((s, r) => s + r.excused, 0)} excused · grace till ${S.company.lateAfter}`} />
        <Stat icon={AlertTriangle} color="c-red" value={S.lateRequests.filter((l) => l.status === 'Pending').length} label="Late / permission pending" />
      </div>
      <Tabs tabs={['Leave', 'Overtime', 'Late & permission', 'Leave balances']} value={tab} onChange={(t) => { setTab(t); setStat('All') }} />

      {['Leave', 'Overtime', 'Late & permission'].includes(tab) && <div className="chips" style={{ margin: '14px 0 0' }}>{['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'].map((s) => <button key={s} className={`chip ${stat === s ? 'on' : ''}`} onClick={() => setStat(s)}>{s}</button>)}</div>}

      {tab === 'Leave' && (
        <Card className="mt" pad={false}><DataTable rows={chips([...S.leaves].sort((a, b) => b.from.localeCompare(a.from)))} columns={[
          { h: 'Employee', v: (l) => emp(l.empId)?.name, r: (l) => <Person e={emp(l.empId)} /> },
          { h: 'Type', v: (l) => l.type },
          { h: 'Period', v: (l) => l.from, r: (l) => <>{fmtDate(l.from)}{l.to !== l.from && <> → {fmtDate(l.to)}</>}{l.half && <small style={{ display: 'block', color: 'var(--muted)' }}>{l.session}</small>}</> },
          { h: 'Days', num: true, v: (l) => l.days },
          { h: 'Reason', v: (l) => l.reason, cls: 'hide-sm' },
          { h: 'Status', v: (l) => l.status, r: (l) => <Badge t={l.status === 'Cancelled' ? '' : undefined}>{l.status}</Badge> },
          { h: 'Action', nosort: true, r: (l) => <span style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" onClick={() => setView({ k: 'leaves', row: l })}>View</button> <Actions k="leaves" row={l} /></span> },
        ]} /></Card>
      )}

      {tab === 'Overtime' && (
        <Card className="mt" pad={false}><DataTable rows={chips([...S.overtime].sort((a, b) => b.date.localeCompare(a.date)))} columns={[
          { h: 'Employee', v: (l) => emp(l.empId)?.name, r: (l) => <Person e={emp(l.empId)} /> },
          { h: 'Date', v: (l) => l.date, r: (l) => <>{fmtDate(l.date)}<small style={{ display: 'block', color: 'var(--muted)' }}>{l.dayType || 'Weekday'}</small></> },
          { h: 'Time', v: (l) => l.fromTime || '', r: (l) => (l.fromTime ? `${l.fromTime} → ${l.toTime}` : '—') },
          { h: 'Hours', num: true, v: (l) => l.hours, r: (l) => <b>{l.hours} h</b> },
          { h: 'Rate', num: true, v: (l) => l.rate || S.company.otRate, r: (l) => `${l.rate || S.company.otRate}×` },
          { h: 'Work / reason', v: (l) => l.workDesc || l.reason, cls: 'hide-sm' },
          { h: 'Status', v: (l) => l.status, r: (l) => <Badge>{l.status}</Badge> },
          { h: 'Action', nosort: true, r: (l) => <span style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" onClick={() => setView({ k: 'overtime', row: l })}>View</button> <Actions k="overtime" row={l} /></span> },
        ]} />
          <div className="note" style={{ margin: 16 }}>Policy: weekday OT {S.company.otRate}× hourly rate (gross ÷ {S.company.workingDays} days ÷ {S.company.stdHours} h); Sunday {S.company.otRate + 0.5}×; holiday {S.company.otRate + 1}×. Maximum {OT_MAX_DAY} h a day and {OT_MAX_MONTH} h a month per employee.</div></Card>
      )}

      {tab === 'Late & permission' && (
        <>
          <Card className="mt" title="Late coming report" sub={`Check-in after ${S.company.lateAfter} · every 3 un-excused late marks = ½ day salary cut · approved explanations excuse a late mark`} pad={false}
            action={<select className="input" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value)}><option value="2026-11">Nov 2026</option><option value="2026-12">Dec 2026</option></select>}>
            <DataTable rows={lateRows} columns={[
              { h: 'Employee', v: (r) => r.e.name, r: (r) => <Person e={r.e} /> },
              { h: 'Late marks', num: true, v: (r) => r.lates.length, r: (r) => <Badge t={r.lates.length >= 3 ? 'bad' : r.lates.length ? 'warn' : 'ok'}>{r.lates.length}</Badge> },
              { h: 'Excused', num: true, v: (r) => r.excused },
              { h: 'Total late (min)', num: true, v: (r) => r.mins },
              { h: 'Dates', v: (r) => r.lates.map((d) => d.date).join(' '), r: (r) => r.lates.map((d) => <button className="badge" key={d.date} style={{ margin: 2, cursor: 'pointer', border: 0 }} title="Click to explain" onClick={() => openLate({ empId: r.e.id, date: d.date, time: d.firstIn })}>{d.date.slice(8)} · {d.firstIn}</button>) },
              { h: 'Salary deduction', v: (r) => r.ded, r: (r) => (r.ded ? <b style={{ color: 'var(--bad)' }}>{r.ded} day</b> : '—') },
            ]} />
          </Card>
          <Card className="mt" title="Explanations & permission slips" sub={`Short leave limited to ${SHORT_LEAVE_MONTH} per month, max 2 hours`} pad={false}>
            <DataTable rows={chips([...S.lateRequests].sort((a, b) => b.date.localeCompare(a.date)))} columns={[
              { h: 'Employee', v: (l) => emp(l.empId)?.name, r: (l) => <Person e={emp(l.empId)} /> },
              { h: 'Date', v: (l) => l.date, r: (l) => fmtDate(l.date) },
              { h: 'Type', v: (l) => l.type },
              { h: 'Time', v: (l) => l.time, r: (l) => (l.till ? `${l.time} → ${l.till}` : l.time || '—') },
              { h: 'Category', v: (l) => l.category },
              { h: 'Reason', v: (l) => l.reason, cls: 'hide-sm' },
              { h: 'Status', v: (l) => l.status, r: (l) => <Badge>{l.status}</Badge> },
              { h: 'Action', nosort: true, r: (l) => <Actions k="lateRequests" row={l} /> },
            ]} />
          </Card>
        </>
      )}

      {tab === 'Leave balances' && (
        <Card className="mt" title={`Leave balances · ${TODAY.slice(0, 4)}`} sub="Quota − approved − pending" pad={false}>
          <DataTable rows={active} columns={[
            { h: 'Employee', v: (e) => e.name, r: (e) => <Person e={e} /> },
            ...LEAVE_TYPES.map((t) => ({ h: t.name, num: true, v: (e) => leaveBalance(S, e.id, t.name).used, r: (e) => { const b = leaveBalance(S, e.id, t.name); return t.quota == null ? <span>{b.used} taken</span> : <div style={{ minWidth: 110 }}><b>{b.left}</b> left <small style={{ color: 'var(--muted)' }}>of {t.quota}</small><div className="bar green" style={{ marginTop: 4 }}><i style={{ width: `${Math.min(100, ((b.used + b.pending) / t.quota) * 100)}%` }} /></div></div> } })),
          ]} />
          <div className="note" style={{ margin: 16 }}>{LEAVE_TYPES.map((t) => `${t.name}: ${t.note}`).join(' · ')}</div>
        </Card>
      )}

      {form?.kind === 'leave' && LeaveForm({ form, setForm, empOpts })}
      {form?.kind === 'ot' && OtForm({ form, setForm, empOpts })}
      {form?.kind === 'late' && LateForm({ form, setForm, empOpts })}

      {dec && (
        <Modal title={`${dec.status === 'Approved' ? 'Approve' : 'Reject'} request`} onClose={() => setDec(null)} footer={<><button className="btn" onClick={() => setDec(null)}>Cancel</button><button className={`btn ${dec.status === 'Approved' ? 'primary' : 'bad'}`} onClick={decide}>{dec.status === 'Approved' ? 'Approve' : 'Reject'}</button></>}>
          <p><Person e={emp(dec.row.empId)} /></p>
          <Field label={dec.status === 'Rejected' ? 'Reason for rejection *' : 'Remarks (optional)'} full><textarea value={dec.remarks} onChange={(e) => setDec({ ...dec, remarks: e.target.value })} /></Field>
        </Modal>
      )}

      {view && (
        <Modal title="Request details" onClose={() => setView(null)} footer={view.row.status === 'Pending' && <><button className="btn bad" onClick={() => setDec({ ...view, status: 'Rejected', remarks: '' })}>Reject</button><button className="btn primary" onClick={() => setDec({ ...view, status: 'Approved', remarks: '' })}>Approve</button></>}>
          <dl className="kv">
            <dt>Employee</dt><dd>{emp(view.row.empId)?.name}</dd>
            {view.k === 'leaves' ? <><dt>Type</dt><dd>{view.row.type}{view.row.half ? ` · half day (${view.row.session})` : ''}</dd><dt>Period</dt><dd>{fmtDate(view.row.from)} → {fmtDate(view.row.to)} ({view.row.days} day)</dd><dt>Contact</dt><dd>{view.row.contact || '—'}</dd><dt>Work handed over to</dt><dd>{emp(view.row.handoverTo)?.name || '—'}</dd>{(() => { const b = leaveBalance(S, view.row.empId, view.row.type, view.row.from.slice(0, 4), view.row.id); return b.quota != null ? <><dt>Balance before this</dt><dd>{b.left} of {b.quota} left</dd></> : null })()}</>
              : <><dt>Date</dt><dd>{fmtDate(view.row.date)} · {view.row.dayType || 'Weekday'}</dd><dt>Time</dt><dd>{view.row.fromTime ? `${view.row.fromTime} → ${view.row.toTime}` : '—'} ({view.row.hours} h at {view.row.rate || S.company.otRate}×)</dd><dt>Cost centre</dt><dd>{cc(view.row.costCentreId)?.name || '—'}</dd><dt>Work done</dt><dd>{view.row.workDesc || '—'}</dd><dt>Pre-approved by</dt><dd>{emp(view.row.preApprovedBy)?.name || '—'}</dd></>}
            <dt>Reason</dt><dd>{view.row.reason}</dd><dt>Status</dt><dd><Badge>{view.row.status}</Badge></dd>
            {view.row.decidedBy && <><dt>Decision</dt><dd>{view.row.decidedBy} on {fmtDate(view.row.decidedOn)}{view.row.decisionRemarks ? ` · “${view.row.decisionRemarks}”` : ''}</dd></>}
          </dl>
          {view.row.attachment && view.row.attachment.startsWith('data:image') && <img src={view.row.attachment} alt="attachment" style={{ maxWidth: '100%', borderRadius: 6 }} />}
        </Modal>
      )}
    </div>
  )

  function LeaveForm({ form, setForm, empOpts }) {
    const v = validateLeave(S, form)
    const bal = leaveBalance(S, form.empId, form.type)
    const t = LEAVE_TYPES.find((x) => x.name === form.type)
    const save = () => {
      if (v.err.length) return toast(v.err[0], 'err')
      set('leaves', (a) => [{ id: uid('L'), empId: form.empId, type: form.type, from: form.from, to: form.to, days: v.days, half: !!form.half, session: form.half ? form.session : '', reason: form.reason.trim(), contact: form.contact, handoverTo: form.handoverTo, attachment: form.attachment, status: 'Pending', applied: TODAY }, ...a])
      toast('Leave request submitted'); setForm(null)
    }
    return (
      <Modal title="Apply for leave" size="lg" onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Submit request</button></>}>
        <div className="form-grid">
          <Field label="Employee *"><SelectBox value={form.empId} onChange={(x) => setForm({ ...form, empId: x, contact: S.employees.find((e) => e.id === x)?.phone || '' })} noun="employee" options={empOpts} /></Field>
          <Field label="Leave type *"><SelectBox value={form.type} onChange={(x) => setForm({ ...form, type: x })} noun="leave type" options={LEAVE_TYPES.map((l) => ({ value: l.name, label: l.name, sub: l.quota == null ? 'Unpaid' : `${leaveBalance(S, form.empId, l.name).left} left of ${l.quota}` }))} /></Field>
          <div className="note" style={{ gridColumn: '1/-1' }}>{t.note}. {bal.quota == null ? 'No quota; salary is deducted.' : <>Balance: <b>{bal.left}</b> of {bal.quota} days (used {bal.used}, pending {bal.pending}).</>}</div>
          <Field label="From *"><input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value, to: form.to < e.target.value ? e.target.value : form.to })} /></Field>
          <Field label="To *"><input type="date" min={form.from} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
          <Field label="Half day"><label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={form.half} onChange={(e) => setForm({ ...form, half: e.target.checked, to: e.target.checked ? form.from : form.to })} /> Single day, half only</label></Field>
          {form.half ? <Field label="Session"><SelectBox value={form.session} onChange={(x) => setForm({ ...form, session: x })} noun="session" options={toOpts(['First half', 'Second half'])} /></Field> : <Field label="Days (Sundays & holidays excluded)"><input readOnly value={v.days} /></Field>}
          <Field label="Contact number during leave *"><input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
          <Field label="Work handed over to"><SelectBox value={form.handoverTo} onChange={(x) => setForm({ ...form, handoverTo: x })} noun="person" options={empOpts.filter((o) => o.value !== form.empId)} /></Field>
          <Field label="Reason *" full><textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
          <Field label={`Attachment${form.type === 'Sick Leave' ? ' (medical certificate, required above 2 days)' : ' (optional)'}`} full><Upload label="Upload document" value={form.attachment} onChange={(x) => setForm({ ...form, attachment: x })} /></Field>
        </div>
        <Msgs v={v} />
      </Modal>
    )
  }

  function OtForm({ form, setForm, empOpts }) {
    const v = validateOt(S, form)
    const e = S.employees.find((x) => x.id === form.empId)
    const hourly = e ? gross(e) / (S.company.workingDays * S.company.stdHours) : 0
    const month = (form.date || '').slice(0, 7)
    const used = S.overtime.filter((o) => o.empId === form.empId && o.date.startsWith(month) && o.status !== 'Rejected').reduce((s, o) => s + o.hours, 0)
    const save = () => {
      if (v.err.length) return toast(v.err[0], 'err')
      set('overtime', (a) => [{ id: uid('O'), empId: form.empId, date: form.date, fromTime: form.fromTime, toTime: form.toTime, hours: v.hours, dayType: v.dayType, rate: v.rate, costCentreId: form.costCentreId, workDesc: form.workDesc.trim(), reason: form.reason.trim(), preApprovedBy: form.preApprovedBy, status: 'Pending', applied: TODAY }, ...a])
      toast('Overtime request submitted'); setForm(null)
    }
    return (
      <Modal title="Overtime entry" size="lg" onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Submit request</button></>}>
        <div className="form-grid">
          <Field label="Employee *"><SelectBox value={form.empId} onChange={(x) => setForm({ ...form, empId: x })} noun="employee" options={empOpts} /></Field>
          <Field label="Date *"><input type="date" max={TODAY} value={form.date} onChange={(ev) => setForm({ ...form, date: ev.target.value })} /></Field>
          <Field label="OT from *"><input type="time" value={form.fromTime} onChange={(ev) => setForm({ ...form, fromTime: ev.target.value })} /></Field>
          <Field label="OT to *"><input type="time" value={form.toTime} onChange={(ev) => setForm({ ...form, toTime: ev.target.value })} /></Field>
          <div className="note" style={{ gridColumn: '1/-1' }}><b>{v.hours} h</b> on a <b>{v.dayType}</b> at <b>{v.rate}×</b> → estimated pay <b>{inr(Math.round(v.hours * hourly * v.rate))}</b>. Month so far: {used}/{OT_MAX_MONTH} h. {OT_TYPES.map((t) => `${t.name} ${S.company.otRate + t.extra}×`).join(' · ')}</div>
          <Field label="Cost centre / project *"><SelectBox value={form.costCentreId} onChange={(x) => setForm({ ...form, costCentreId: x })} noun="cost centre" options={S.costCentres.map((c) => ({ value: c.id, label: c.name }))} /></Field>
          <Field label="Pre-approved by"><SelectBox value={form.preApprovedBy} onChange={(x) => setForm({ ...form, preApprovedBy: x })} noun="supervisor" options={S.employees.filter((x) => x.role !== 'Employee').map((x) => ({ value: x.id, label: x.name, sub: x.designation }))} /></Field>
          <Field label="Work done during OT *" full><input value={form.workDesc} onChange={(ev) => setForm({ ...form, workDesc: ev.target.value })} placeholder="e.g. Crane gearbox replacement, panel wiring" /></Field>
          <Field label="Reason / urgency *" full><textarea value={form.reason} onChange={(ev) => setForm({ ...form, reason: ev.target.value })} /></Field>
        </div>
        <Msgs v={v} />
      </Modal>
    )
  }

  function LateForm({ form, setForm, empOpts }) {
    const { err, need } = validateLate(S, form)
    const save = () => { if (err.length) return toast(err[0], 'err'); set('lateRequests', (a) => [{ id: uid('LR'), ...form, status: 'Pending', applied: TODAY }, ...a]); toast('Submitted for supervisor approval'); setForm(null) }
    return (
      <Modal title="Late coming / permission" onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Submit</button></>}>
        <div className="form-grid">
          <Field label="Employee *"><SelectBox value={form.empId} onChange={(x) => setForm({ ...form, empId: x })} noun="employee" options={empOpts} /></Field>
          <Field label="Type *"><SelectBox value={form.type} onChange={(x) => setForm({ ...form, type: x })} noun="type" options={toOpts(LATE_TYPES)} /></Field>
          <Field label="Date *"><input type="date" max={TODAY} value={form.date} onChange={(ev) => setForm({ ...form, date: ev.target.value })} /></Field>
          <Field label={`${need} *`}><input type="time" value={form.time} onChange={(ev) => setForm({ ...form, time: ev.target.value })} /></Field>
          {form.type.startsWith('Short') && <Field label="Permission until *"><input type="time" value={form.till || ''} onChange={(ev) => setForm({ ...form, till: ev.target.value })} /></Field>}
          <Field label="Category"><SelectBox value={form.category} onChange={(x) => setForm({ ...form, category: x })} noun="category" options={toOpts(LATE_CATS)} /></Field>
          <Field label="Reason *" full><textarea value={form.reason} onChange={(ev) => setForm({ ...form, reason: ev.target.value })} /></Field>
        </div>
        {form.type === 'Late arrival' && <div className="note" style={{ marginTop: 8 }}>An approved explanation excuses this late mark in the report and in salary.</div>}
        <Msgs v={{ err, warn: [] }} />
      </Modal>
    )
  }
}
