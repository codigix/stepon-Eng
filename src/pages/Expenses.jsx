import { useState } from 'react'
import { Camera, Eye, Plus, Receipt, Wallet, Clock, CheckCircle2 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../store'
import { UploadCloud } from 'lucide-react'
import ImportFill from '../ImportFill'
import { expenseSpec } from '../importSpecs'
import { toDate, toNum } from '../docio'
import { SelectBox, toOpts, DataTable, Badge, Card, Field, Modal, PageHead, Person, Stat, Upload } from '../ui'
import { TODAY, fmtDate, inr, uid } from '../utils'

const CATS = ['Travel', 'Fuel', 'Food & Refreshments', 'Repair & Maintenance', 'Tools & Hardware', 'Labour Payment', 'Miscellaneous']

export default function Expenses() {
  const { S, set, toast, emp, cc } = useStore()
  const [form, setForm] = useState(null)
  const [view, setView] = useState(null)
  const [f, setF] = useState('All')
  const [imp, setImp] = useState(false)
  const field = S.employees.filter((e) => e.status === 'Active' && e.role !== 'Management')
  const rows = S.expenses.filter((e) => f === 'All' || e.status === f).sort((a, b) => b.date.localeCompare(a.date))
  const sum = (st) => S.expenses.filter((e) => !st || e.status === st).reduce((s, e) => s + e.amount, 0)
  const byCC = S.costCentres.map((c) => ({ name: c.name.split(' ')[0], Amount: S.expenses.filter((e) => e.costCentreId === c.id && e.status !== 'Rejected').reduce((s, e) => s + e.amount, 0) }))

  const save = () => {
    if (!form.amount || !form.description) return toast('Amount and description are required', 'err')
    set('expenses', (a) => [{ ...form, id: uid('X'), amount: +form.amount, status: 'Pending' }, ...a]); toast('Expense submitted for approval'); setForm(null)
  }
  const decide = (id, status) => { set('expenses', (a) => a.map((x) => (x.id === id ? { ...x, status } : x))); toast(`Expense ${status.toLowerCase()}`); setView(null) }

  return (
    <div className="page">
      <PageHead title="Onsite Expenses" sub="Supervisors / employees record site expenses and scan the bill using their mobile">
        <button className="btn" onClick={() => setImp(true)}><UploadCloud size={15} /> Import (Excel / CSV / PDF)</button>
        <button className="btn primary" onClick={() => setForm({ date: TODAY, empId: field[0].id, category: S.expenseCategories[0], amount: '', costCentreId: S.costCentres[0].id, description: '', bill: null })}><Plus size={15} /> New expense</button>
      </PageHead>
      {imp && <ImportFill spec={expenseSpec(S)} applyLabel="Add expenses" onClose={() => setImp(false)} onApply={(res) => {
        const ok = res.lines.filter((l) => !l.err.length)
        set('expenses', (a) => [...ok.map((l) => ({ id: uid('X'), date: toDate(l.date) || TODAY, empId: l.empId, category: l.category || S.expenseCategories[0], amount: toNum(l.amount), costCentreId: l.ccId, description: l.description, bill: null, status: 'Pending' })), ...a])
        toast(`${ok.length} expense(s) imported for approval`)
      }} />}
      <div className="grid g4">
        <Stat icon={Receipt} color="c-blue" value={S.expenses.length} label="Total claims" />
        <Stat icon={Clock} color="c-amber" value={inr(sum('Pending'))} label="Pending approval" sub={`${S.expenses.filter((e) => e.status === 'Pending').length} claims`} subColor="var(--warn)" />
        <Stat icon={CheckCircle2} color="c-green" value={inr(sum('Approved'))} label="Approved" />
        <Stat icon={Wallet} color="c-violet" value={S.expenses.filter((e) => e.bill).length} label="Bills scanned" sub={`of ${S.expenses.length} claims`} />
      </div>
      <div className="grid g-main mt">
        <Card title="Expense claims" pad={false} action={<div className="chips">{['All', 'Pending', 'Approved', 'Rejected'].map((s) => <button key={s} className={`chip ${f === s ? 'on' : ''}`} onClick={() => setF(s)}>{s}</button>)}</div>}>
          <DataTable rows={rows} columns={[
            { h: 'Date', v: (x) => x.date, r: (x) => fmtDate(x.date) },
            { h: 'By', v: (x) => emp(x.empId)?.name + ' ' + x.description, r: (x) => <Person e={emp(x.empId)} sub={x.description.slice(0, 28)} /> },
            { h: 'Category', v: (x) => x.category },
            { h: 'Cost centre', v: (x) => cc(x.costCentreId)?.name, cls: 'hide-sm' },
            { h: 'Amount', num: true, v: (x) => x.amount, r: (x) => <b>{inr(x.amount)}</b> },
            { h: 'Bill', v: (x) => (x.bill ? 'Scanned' : 'No bill'), r: (x) => (x.bill ? <Badge t="ok"><Camera size={12} /> Scanned</Badge> : <Badge t="warn">No bill</Badge>) },
            { h: 'Status', v: (x) => x.status, r: (x) => <Badge>{x.status}</Badge> },
            { h: 'View', r: (x) => <button className="btn sm ghost" onClick={() => setView(x)}><Eye size={15} /></button> },
          ]} />
        </Card>
        <Card title="Spend by cost centre" sub="Excludes rejected">
          <ResponsiveContainer width="100%" height={280}><BarChart data={byCC}><CartesianGrid vertical={false} stroke="#eef0f5" /><XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11 }} width={44} tickLine={false} axisLine={false} /><Tooltip formatter={(v) => inr(v)} /><Bar dataKey="Amount" fill="#6658dd" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
        </Card>
      </div>

      {form && <Modal title="Record onsite expense" onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" onClick={save}>Submit expense</button></>}>
        <div className="form-grid">
          <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Spent by"><SelectBox value={form.empId} onChange={(v) => setForm({ ...form, empId: v })} noun="employee" options={field.map((e) => ({ value: e.id, label: e.name, sub: e.designation }))} /></Field>
          <Field label="Category"><SelectBox value={form.category} onChange={(v) => setForm({ ...form, category: v })} noun="category" options={toOpts(S.expenseCategories)} onCreate={(t) => { set('expenseCategories', (a) => [...a, t]); toast('Category added'); return t }} /></Field>
          <Field label="Amount (₹) *"><input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="Cost centre" full><SelectBox value={form.costCentreId} onChange={(v) => setForm({ ...form, costCentreId: v })} noun="cost centre" options={S.costCentres.map((c) => ({ value: c.id, label: c.name }))} onCreate={(t) => { const id = 'CC' + Date.now().toString(36); set('costCentres', (a) => [...a, { id, name: t }]); toast('Cost centre added'); return id }} /></Field>
          <Field label="Description *" full><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Bill / receipt (scan with mobile camera or upload)" full><Upload label="Scan or upload bill" accept="image/*" capture="environment" value={form.bill} onChange={(v) => setForm({ ...form, bill: v })} /></Field>
        </div></Modal>}

      {view && <Modal title="Expense details" onClose={() => setView(null)} footer={view.status === 'Pending' && <><button className="btn bad" onClick={() => decide(view.id, 'Rejected')}>Reject</button><button className="btn ok" onClick={() => decide(view.id, 'Approved')}>Approve</button></>}>
        <dl className="kv"><dt>Date</dt><dd>{fmtDate(view.date)}</dd><dt>Spent by</dt><dd>{emp(view.empId)?.name}</dd><dt>Category</dt><dd>{view.category}</dd><dt>Amount</dt><dd>{inr(view.amount)}</dd><dt>Cost centre</dt><dd>{cc(view.costCentreId)?.name}</dd><dt>Description</dt><dd>{view.description}</dd><dt>Status</dt><dd><Badge>{view.status}</Badge></dd></dl>
        <div style={{ marginTop: 16 }}>{view.bill ? <img src={view.bill} alt="Bill" style={{ maxWidth: '100%', borderRadius: 10, border: '1px solid var(--line)' }} /> : <div className="note warn">No bill attached for this claim.</div>}</div>
      </Modal>}
    </div>
  )
}
