import { Logo } from '../Logo'
import { useState } from 'react'
import { FilePlus2, LogOut, Pencil, Plus, Printer, Search, Eye, FileCheck2 } from 'lucide-react'
import { useStore } from '../store'
import { UploadCloud } from 'lucide-react'
import ImportFill from '../ImportFill'
import { employeeSpec } from '../importSpecs'
import { SelectBox, toOpts, DataTable, Avatar, Badge, Card, Field, Modal, PageHead, Upload } from '../ui'
import { TODAY, fmtDate, gross, inr, uid } from '../utils'

const ROLES = ['Management', 'Supervisor', 'Employee']
const blank = {
  name: '', designation: '', role: 'Employee', siteId: 'S1', phone: '', email: '', address: '', dateOfJoining: TODAY, status: 'Active',
  basic: '', hra: '', allowance: '', pan: '', aadhar: '', panDoc: null, aadharDoc: null, supervisorId: '',
  bank: { name: '', account: '', ifsc: '', holder: '' },
}

export default function Employees() {
  const { S, set, toast, site, emp } = useStore()
  const [q, setQ] = useState('')
  const [role, setRole] = useState('All')
  const [form, setForm] = useState(null)
  const [view, setView] = useState(null)
  const [letter, setLetter] = useState(null)
  const [imp, setImp] = useState(false)

  const designations = [...new Set([...S.employees.map((e) => e.designation), form?.designation].filter(Boolean))].sort()
  const bankNames = [...new Set([...S.employees.map((e) => e.bank?.name), 'State Bank of India', 'Kotak Mahindra Bank', 'Punjab National Bank', form?.bank?.name].filter(Boolean))].sort()
  const rows = S.employees.filter((e) => (role === 'All' || e.role === role) && (e.name + e.designation + e.code).toLowerCase().includes(q.toLowerCase()))

  const save = () => {
    const f = form
    if (!f.name || !f.designation || !f.basic) return toast('Name, designation and basic salary are required', 'err')
    const clean = { ...f, basic: +f.basic, hra: +f.hra || 0, allowance: +f.allowance || 0 }
    if (f.id) set('employees', (a) => a.map((x) => (x.id === f.id ? clean : x)))
    else set('employees', (a) => [...a, { ...clean, id: uid('E'), code: `SOE-${100 + a.length + 1}` }])
    toast(f.id ? 'Employee updated' : 'Employee added')
    setForm(null)
  }
  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const updBank = (k, v) => setForm((f) => ({ ...f, bank: { ...f.bank, [k]: v } }))

  return (
    <div className="page">
      <PageHead title="Employees" sub="Employee master with roles, KYC documents, bank details and HR letters">
        <button className="btn" onClick={() => setImp(true)}><UploadCloud size={15} /> Import (Excel / CSV / PDF)</button>
        <button className="btn primary" onClick={() => setForm({ ...blank })}><Plus size={15} /> Add employee</button>
      </PageHead>
      {imp && <ImportFill spec={employeeSpec(S)} applyLabel="Add employees" onClose={() => setImp(false)} onApply={(res) => {
        const spec = employeeSpec(S); const ok = res.lines.filter((l) => !l.err.length)
        set('employees', (a) => { let cur = a; ok.forEach((l) => { cur = [...cur, { ...spec.toEmployee({ ...S, employees: cur }, l), id: uid('E'), code: `SOE-${100 + cur.length + 1}` }] }); return cur })
        toast(`${ok.length} employee(s) imported`)
      }} />}

      <div className="grid g4" style={{ marginBottom: 18 }}>
        {['Management', 'Supervisor', 'Employee'].map((r) => (
          <div className="card stat" key={r}><div><div className="val">{S.employees.filter((e) => e.role === r && e.status === 'Active').length}</div><div className="lbl">{r}s (active)</div></div></div>
        ))}
        <div className="card stat"><div><div className="val">{S.employees.filter((e) => e.panDoc || e.aadharDoc).length}/{S.employees.length}</div><div className="lbl">KYC documents uploaded</div></div></div>
      </div>

      <div className="card">
        <div className="card-b" style={{ paddingBottom: 0 }}>
          <div className="toolbar">
            
            <div className="chips">{['All', ...ROLES].map((r) => <button key={r} className={`chip ${role === r ? 'on' : ''}`} onClick={() => setRole(r)}>{r}</button>)}</div>
          </div>
        </div>
        <DataTable pageSize={8} rows={rows} columns={[
          { h: 'Employee', v: (e) => `${e.name} ${e.code} ${e.designation}`, r: (e) => <div className="person"><Avatar name={e.name} /><div><b>{e.name}</b><small>{e.code} · {e.designation}</small></div></div> },
          { h: 'Role', v: (e) => e.role, r: (e) => <Badge t={e.role === 'Management' ? 'violet' : e.role === 'Supervisor' ? 'info' : ''}>{e.role}</Badge> },
          { h: 'Site', v: (e) => site(e.siteId)?.name, cls: 'hide-sm' },
          { h: 'Joined', v: (e) => e.dateOfJoining, r: (e) => fmtDate(e.dateOfJoining), cls: 'hide-sm' },
          { h: 'KYC', v: (e) => (e.panDoc ? 1 : 0) + (e.aadharDoc ? 1 : 0), r: (e) => <><Badge t={e.panDoc ? 'ok' : 'warn'}>PAN</Badge> <Badge t={e.aadharDoc ? 'ok' : 'warn'}>Aadhar</Badge></> },
          { h: 'Gross / mo', num: true, v: (e) => gross(e), r: (e) => inr(gross(e)) },
          { h: 'Status', v: (e) => e.status, r: (e) => <Badge>{e.status}</Badge> },
          { h: 'Action', r: (e) => <span style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" title="View" onClick={() => setView(e)}><Eye size={15} /></button><button className="btn sm ghost" title="Edit" onClick={() => setForm(e)}><Pencil size={15} /></button></span> },
        ]} />
      </div>

      {form && (
        <Modal title={form.id ? 'Edit employee' : 'Add new employee'} size="lg" onClose={() => setForm(null)}
          footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Save employee</button></>}>
          <div className="form-grid">
            <div className="sec-title">Basic details</div>
            <Field label="Full name *"><input value={form.name} onChange={(e) => upd('name', e.target.value)} /></Field>
            <Field label="Designation *"><SelectBox value={form.designation} onChange={(v) => upd('designation', v)} noun="designation" placeholder="Select or add designation" options={toOpts(designations)} onCreate={(t) => t} /></Field>
            <Field label="Role"><SelectBox value={form.role} onChange={(v) => upd('role', v)} options={toOpts(ROLES)} noun="role" /></Field>
            <Field label="Work site"><SelectBox value={form.siteId} onChange={(v) => upd('siteId', v)} noun="site" options={S.sites.map((s) => ({ value: s.id, label: s.name }))} /></Field>
            <Field label="Phone"><input value={form.phone} onChange={(e) => upd('phone', e.target.value)} /></Field>
            <Field label="Email"><input value={form.email} onChange={(e) => upd('email', e.target.value)} /></Field>
            <Field label="Date of joining"><input type="date" value={form.dateOfJoining} onChange={(e) => upd('dateOfJoining', e.target.value)} /></Field>
            <Field label="Reporting supervisor"><SelectBox value={form.supervisorId || ''} onChange={(v) => upd('supervisorId', v)} noun="supervisor" placeholder="— None —" options={[{ value: '', label: '— None —' }, ...S.employees.filter((x) => x.role !== 'Employee').map((s) => ({ value: s.id, label: s.name, sub: s.designation }))]} /></Field>
            <Field label="Address" full><input value={form.address} onChange={(e) => upd('address', e.target.value)} /></Field>
            <div className="sec-title">Salary structure (monthly)</div>
            <Field label="Basic *"><input type="number" value={form.basic} onChange={(e) => upd('basic', e.target.value)} /></Field>
            <Field label="HRA"><input type="number" value={form.hra} onChange={(e) => upd('hra', e.target.value)} /></Field>
            <Field label="Other allowances"><input type="number" value={form.allowance} onChange={(e) => upd('allowance', e.target.value)} /></Field>
            <Field label="Gross"><input disabled value={inr((+form.basic || 0) + (+form.hra || 0) + (+form.allowance || 0))} /></Field>
            <div className="sec-title">KYC documents</div>
            <Field label="PAN number"><input value={form.pan} onChange={(e) => upd('pan', e.target.value.toUpperCase())} maxLength={10} /></Field>
            <Field label="Aadhar number"><input value={form.aadhar} onChange={(e) => upd('aadhar', e.target.value)} /></Field>
            <Field label="PAN card copy"><Upload label="Upload PAN card" value={form.panDoc} onChange={(v) => upd('panDoc', v)} /></Field>
            <Field label="Aadhar card copy"><Upload label="Upload Aadhar card" value={form.aadharDoc} onChange={(v) => upd('aadharDoc', v)} /></Field>
            <div className="sec-title">Bank details</div>
            <Field label="Account holder"><input value={form.bank.holder} onChange={(e) => updBank('holder', e.target.value)} /></Field>
            <Field label="Bank name"><SelectBox value={form.bank.name} onChange={(v) => updBank('name', v)} noun="bank" placeholder="Select or add bank" options={toOpts(bankNames)} onCreate={(t) => t} /></Field>
            <Field label="Account number"><input value={form.bank.account} onChange={(e) => updBank('account', e.target.value)} /></Field>
            <Field label="IFSC code"><input value={form.bank.ifsc} onChange={(e) => updBank('ifsc', e.target.value.toUpperCase())} /></Field>
          </div>
        </Modal>
      )}

      {view && (
        <Modal title="Employee profile" size="lg" onClose={() => setView(null)}
          footer={<>
            <button className="btn" onClick={() => { setLetter({ type: 'appointment', e: view }); setView(null) }}><FilePlus2 size={15} /> Appointment letter</button>
            <button className="btn" onClick={() => { setLetter({ type: 'resignation', e: view }); setView(null) }}><LogOut size={15} /> Resignation letter</button>
          </>}>
          <div className="person" style={{ marginBottom: 20 }}>
            <Avatar name={view.name} size="lg" />
            <div><h2>{view.name}</h2><div style={{ color: 'var(--muted)' }}>{view.designation} · {view.code}</div><div style={{ marginTop: 6 }}><Badge>{view.status}</Badge> <Badge t="info">{view.role}</Badge></div></div>
          </div>
          <div className="grid g2">
            <Card title="Contact & job"><dl className="kv">
              <dt>Phone</dt><dd>{view.phone}</dd><dt>Email</dt><dd>{view.email}</dd><dt>Site</dt><dd>{site(view.siteId)?.name}</dd>
              <dt>Joined</dt><dd>{fmtDate(view.dateOfJoining)}</dd><dt>Reports to</dt><dd>{emp(view.supervisorId)?.name || '—'}</dd><dt>Address</dt><dd>{view.address}</dd></dl></Card>
            <Card title="Bank & salary"><dl className="kv">
              <dt>Bank</dt><dd>{view.bank.name}</dd><dt>Account</dt><dd>{view.bank.account}</dd><dt>IFSC</dt><dd>{view.bank.ifsc}</dd>
              <dt>Basic</dt><dd>{inr(view.basic)}</dd><dt>HRA</dt><dd>{inr(view.hra)}</dd><dt>Allowances</dt><dd>{inr(view.allowance)}</dd><dt>Gross</dt><dd>{inr(gross(view))}</dd></dl></Card>
          </div>
          <div className="grid g2 mt">
            <Card title="PAN card"><div style={{ marginBottom: 8 }}><b>{view.pan}</b></div>{view.panDoc ? <img src={view.panDoc} alt="" style={{ maxWidth: '100%', borderRadius: 8 }} /> : <Badge t="warn">Document not uploaded</Badge>}</Card>
            <Card title="Aadhar card"><div style={{ marginBottom: 8 }}><b>{view.aadhar}</b></div>{view.aadharDoc ? <img src={view.aadharDoc} alt="" style={{ maxWidth: '100%', borderRadius: 8 }} /> : <Badge t="warn">Document not uploaded</Badge>}</Card>
          </div>
        </Modal>
      )}

      {letter && <LetterModal {...letter} onClose={() => setLetter(null)} />}
    </div>
  )
}

function LetterModal({ type, e, onClose }) {
  const { S, set, toast, site } = useStore()
  const [o, setO] = useState({ date: TODAY, probation: 6, notice: 30, hours: '9:00 AM to 6:00 PM', lastDay: e.resignation?.lastDay || '', reason: e.resignation?.reason || '', rdate: e.resignation?.date || TODAY })
  const c = S.company
  const isAp = type === 'appointment'
  const confirmResign = () => {
    set('employees', (a) => a.map((x) => (x.id === e.id ? { ...x, status: 'Resigned', resignation: { date: o.rdate, lastDay: o.lastDay, reason: o.reason } } : x)))
    toast('Resignation recorded for ' + e.name); onClose()
  }
  return (
    <Modal title={isAp ? 'Appointment letter' : 'Resignation letter'} size="xl" onClose={onClose}
      footer={<>
        {!isAp && e.status !== 'Resigned' && <button className="btn bad" onClick={confirmResign}><FileCheck2 size={15} /> Accept & mark resigned</button>}
        <button className="btn primary" onClick={() => window.print()}><Printer size={15} /> Print / Save as PDF</button></>}>
      <div className="no-print form-grid" style={{ marginBottom: 18 }}>
        <Field label="Letter date"><input type="date" value={o.date} onChange={(x) => setO({ ...o, date: x.target.value })} /></Field>
        {isAp ? <>
          <Field label="Probation (months)"><input type="number" value={o.probation} onChange={(x) => setO({ ...o, probation: x.target.value })} /></Field>
          <Field label="Notice period (days)"><input type="number" value={o.notice} onChange={(x) => setO({ ...o, notice: x.target.value })} /></Field>
          <Field label="Working hours"><input value={o.hours} onChange={(x) => setO({ ...o, hours: x.target.value })} /></Field></> : <>
          <Field label="Last working day"><input type="date" value={o.lastDay} onChange={(x) => setO({ ...o, lastDay: x.target.value })} /></Field>
          <Field label="Reason"><input value={o.reason} onChange={(x) => setO({ ...o, reason: x.target.value })} /></Field></>}
      </div>
      <div className="paper">
        <div className="lh"><div><Logo h={54} /><span style={{ color: '#555', fontSize: 12 }}>Engineering • Fabrication • Site Services</span></div><small>{c.address}<br />{c.phone} · {c.email}</small></div>
        {isAp ? (<>
          <p><b>Date:</b> {fmtDate(o.date)}<br /><b>Ref:</b> SOE/HR/APT/{e.code}</p>
          <p>To,<br /><b>{e.name}</b><br />{e.address}</p>
          <p><b><u>Subject: Letter of Appointment — {e.designation}</u></b></p>
          <p>Dear {e.name.split(' ')[0]},</p>
          <p>With reference to your application and subsequent interview, we are pleased to appoint you as <b>{e.designation}</b> at <b>{site(e.siteId)?.name}</b> with effect from <b>{fmtDate(e.dateOfJoining)}</b>, on the following terms and conditions:</p>
          <ol>
            <li><b>Probation:</b> You will be on probation for {o.probation} months from the date of joining, extendable at the discretion of the management.</li>
            <li><b>Remuneration:</b> Your monthly gross salary will be <b>{inr(gross(e))}</b> comprising Basic {inr(e.basic)}, HRA {inr(e.hra)} and Other Allowances {inr(e.allowance)}. Statutory deductions (PF, Professional Tax) apply as per law.</li>
            <li><b>Working hours:</b> {o.hours}, six days a week. Overtime, if approved in advance, will be paid as per company policy.</li>
            <li><b>Attendance:</b> Daily attendance must be marked through the company mobile application within the site premises (20 metres geo-fence).</li>
            <li><b>Notice period:</b> Either party may terminate this employment by giving {o.notice} days' written notice or salary in lieu thereof.</li>
            <li>You shall maintain strict confidentiality and follow all safety (PPE) and conduct rules of the company.</li>
          </ol>
          <p>Please sign and return the duplicate copy as a token of your acceptance. We welcome you to the StepOn family and wish you a successful career.</p>
          <p style={{ marginTop: 40 }}>For <b>{c.name}</b><br /><br /><br />Authorised Signatory<br /><small>Rajesh Patil, Site Manager</small></p>
          <p style={{ marginTop: 28, borderTop: '1px dashed #999', paddingTop: 10 }}><small>I accept the above terms. &nbsp; Signature: ______________ &nbsp; Date: ____________</small></p>
        </>) : (<>
          <p><b>Date:</b> {fmtDate(o.date)}</p>
          <p>To,<br />The Manager – Human Resources<br /><b>{c.name}</b><br />{c.address}</p>
          <p><b><u>Subject: Resignation from the post of {e.designation}</u></b></p>
          <p>Respected Sir / Madam,</p>
          <p>I, <b>{e.name}</b> (Employee Code: {e.code}), working as <b>{e.designation}</b> at {site(e.siteId)?.name} since {fmtDate(e.dateOfJoining)}, hereby tender my resignation from my position with the company{o.reason && <> due to the following reason: <i>{o.reason}</i></>}.</p>
          <p>As per the terms of my appointment, I request you to relieve me from my duties with effect from <b>{o.lastDay ? fmtDate(o.lastDay) : '__________'}</b> (last working day). I shall complete the handover of all assigned tasks, tools and company property before my departure.</p>
          <p>I request you to kindly process my full and final settlement and issue the relieving and experience letters. I thank the management for the opportunities and support extended to me during my tenure.</p>
          <p style={{ marginTop: 40 }}>Yours sincerely,<br /><br /><br /><b>{e.name}</b><br />{e.designation} · {e.code}</p>
          <table style={{ marginTop: 28, width: '100%', borderCollapse: 'collapse' }}>
            <tbody><tr><th colSpan={2}>For office use — Clearance & settlement</th></tr>
              <tr><td>Notice period served</td><td>__________</td></tr><tr><td>Tools / assets returned</td><td>__________</td></tr><tr><td>Pending salary / dues</td><td>__________</td></tr><tr><td>Management approval</td><td>__________</td></tr></tbody></table>
        </>)}
      </div>
    </Modal>
  )
}
