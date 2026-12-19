import { Logo } from '../Logo'
import { useState } from 'react'
import { Download, FileText, Printer, Wallet, Clock, TrendingDown, Banknote } from 'lucide-react'
import * as XLSX from 'xlsx'
import { useStore } from '../store'
import { DataTable, Badge, Card, Modal, PageHead, Person, Stat } from '../ui'
import { downloadPayslip } from '../payslip'
import { computePayroll, fmtDate, fmtHours, inr, monthLabel } from '../utils'

export default function Payroll() {
  const { S, toast } = useStore()
  const [month, setMonth] = useState('2026-11')
  const [slip, setSlip] = useState(null)
  const [bulk, setBulk] = useState(false)

  const rows = S.employees.filter((e) => e.status === 'Active' || e.resignation).map((e) => ({ e, p: computePayroll(e, month, S) }))
  const tot = (k) => rows.reduce((s, r) => s + r.p[k], 0)

  const exportXlsx = () => {
    const data = rows.map(({ e, p }) => ({ Code: e.code, Name: e.name, Designation: e.designation, 'Days in month': p.dim, Present: p.present, 'Half days': p.half, Absent: p.absent, 'Paid leave': p.paidLeave, LWP: p.lwp, 'Late marks': p.late, 'OT hours': p.otHours, Gross: p.gross, 'LOP deduction': p.lop, 'Late deduction': p.lateDed, 'OT pay': p.otPay, PF: p.pf, PT: p.pt, 'Net pay': p.net, Bank: e.bank.name, 'Account No': e.bank.account, IFSC: e.bank.ifsc }))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'Salary'); XLSX.writeFile(wb, `salary-${month}.xlsx`); toast('Salary register exported')
  }

  return (
    <div className="page">
      <PageHead title="Salary & Payslips" sub="Auto-calculated from attendance, leave, overtime and late-coming records">
        <select className="input" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="2026-12">December 2026 (in progress)</option><option value="2026-11">November 2026</option>
        </select>
        <button className="btn" onClick={exportXlsx}><Download size={15} /> Excel</button>
        <button className="btn primary" onClick={() => setBulk(true)}><FileText size={15} /> All payslips (PDF)</button>
      </PageHead>

      <div className="grid g4">
        <Stat icon={Wallet} color="c-blue" value={inr(tot('gross'))} label="Gross salary" />
        <Stat icon={TrendingDown} color="c-red" value={inr(tot('lop') + tot('lateDed') + tot('pf') + tot('pt'))} label="Total deductions" sub={`LOP ${inr(tot('lop'))} · Late ${inr(tot('lateDed'))}`} />
        <Stat icon={Clock} color="c-violet" value={inr(tot('otPay'))} label="Overtime pay" sub={`${tot('otHours')} approved hours`} />
        <Stat icon={Banknote} color="c-green" value={inr(tot('net'))} label="Net payable" sub={`${rows.length} employees`} subColor="var(--ok)" />
      </div>
      {month === '2026-12' && <div className="note warn mt">December is in progress — salary is calculated up to 19 Dec; future days are not counted as absent.</div>}

      <Card className="mt" title={`Payroll register — ${monthLabel(month)}`} pad={false}>
        <DataTable pageSize={10} rows={rows} columns={[
          { h: 'Employee', v: (r) => r.e.name, r: (r) => <Person e={r.e} /> },
          { h: 'Present', num: true, v: (r) => r.p.present, r: (r) => <>{r.p.present}{r.p.half > 0 && <small style={{ color: 'var(--muted)' }}> +{r.p.half}½</small>}</> },
          { h: 'Leave', num: true, v: (r) => r.p.paidLeave + r.p.lwp },
          { h: 'Absent', num: true, v: (r) => r.p.absent, r: (r) => (r.p.absent ? <Badge t="bad">{r.p.absent}</Badge> : 0) },
          { h: 'Late', num: true, v: (r) => r.p.late, r: (r) => (r.p.late ? <Badge t="warn">{r.p.late}</Badge> : 0) },
          { h: 'OT hrs', num: true, v: (r) => r.p.otHours },
          { h: 'Gross', num: true, v: (r) => r.p.gross, r: (r) => inr(r.p.gross) },
          { h: 'Deductions', num: true, v: (r) => r.p.lop + r.p.lateDed + r.p.pf + r.p.pt, r: (r) => <span style={{ color: 'var(--bad)' }}>−{inr(r.p.lop + r.p.lateDed + r.p.pf + r.p.pt)}</span> },
          { h: 'OT pay', num: true, v: (r) => r.p.otPay, r: (r) => (r.p.otPay ? <span style={{ color: 'var(--ok)' }}>+{inr(r.p.otPay)}</span> : '—') },
          { h: 'Net pay', num: true, v: (r) => r.p.net, r: (r) => <b>{inr(r.p.net)}</b> },
          { h: 'Payslip', r: (r) => <button className="btn sm" onClick={() => setSlip(r)}><FileText size={13} /> Payslip</button> },
        ]} foot={<tfoot><tr><td colSpan={6}>Total (all employees)</td><td className="num">{inr(tot('gross'))}</td><td className="num">−{inr(tot('lop') + tot('lateDed') + tot('pf') + tot('pt'))}</td><td className="num">{inr(tot('otPay'))}</td><td className="num">{inr(tot('net'))}</td><td /></tr></tfoot>} />
      </Card>

      <Card className="mt" title="How salary is calculated">
        <div className="grid g3" style={{ fontSize: 13 }}>
          <div><b>Attendance</b><br />Per-day rate = Gross ÷ days in month. Absent days, LWP and half-days reduce paid days. Sundays and holidays are paid.</div>
          <div><b>Late coming</b><br />Check-in after {S.company.lateAfter} is a late mark; every 3 late marks cut ½ day of salary.</div>
          <div><b>Overtime & statutory</b><br />Approved OT × {S.company.otRate}× hourly rate. PF 12% of basic (capped ₹15,000), Professional Tax ₹200.</div>
        </div>
      </Card>

      {slip && <Modal title="Payslip" size="lg" onClose={() => setSlip(null)} footer={<><button className="btn" onClick={() => downloadPayslip(S, slip.e, month, slip.p)}><Download size={15} /> Download PDF</button><button className="btn primary" onClick={() => window.print()}><Printer size={15} /> Print</button></>}><Payslip {...slip} month={month} /></Modal>}
      {bulk && <Modal title={`All payslips — ${monthLabel(month)}`} size="xl" onClose={() => setBulk(false)} footer={<button className="btn primary" onClick={() => window.print()}><Printer size={15} /> Print / Save all as PDF</button>}>
        {rows.map((r) => <div key={r.e.id} style={{ pageBreakAfter: 'always', marginBottom: 24 }}><Payslip {...r} month={month} /></div>)}</Modal>}
    </div>
  )
}

export function Payslip({ e, p, month }) {
  const { S, site } = useStore()
  return (
    <div className="paper" style={{ fontFamily: 'Inter, sans-serif' }}>
      <div className="lh"><div><Logo h={54} /><span style={{ color: '#555', fontSize: 12 }}>{S.company.name} · Payslip for {monthLabel(month)}</span></div><small>{S.company.address}<br />{S.company.phone}</small></div>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}><tbody>
        <tr><td><b>Employee</b></td><td>{e.name}</td><td><b>Code</b></td><td>{e.code}</td></tr>
        <tr><td><b>Designation</b></td><td>{e.designation}</td><td><b>Site</b></td><td>{site(e.siteId)?.name}</td></tr>
        <tr><td><b>Date of joining</b></td><td>{fmtDate(e.dateOfJoining)}</td><td><b>PAN</b></td><td>{e.pan}</td></tr>
        <tr><td><b>Bank</b></td><td>{e.bank.name} · {e.bank.account}</td><td><b>IFSC</b></td><td>{e.bank.ifsc}</td></tr>
      </tbody></table>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}>
        <thead><tr><th>Attendance summary</th><th>Days</th><th>Other</th><th>Value</th></tr></thead>
        <tbody>
          <tr><td>Days in month</td><td>{p.dim}</td><td>Total hours worked</td><td>{fmtHours(p.hours)}</td></tr>
          <tr><td>Present (full)</td><td>{p.present}</td><td>Punch entries recorded</td><td>{p.entries}</td></tr>
          <tr><td>Half days</td><td>{p.half}</td><td>Late marks</td><td>{p.late}</td></tr>
          <tr><td>Paid leave / LWP</td><td>{p.paidLeave} / {p.lwp}</td><td>Overtime hours</td><td>{p.otHours}</td></tr>
          <tr><td>Sundays & holidays</td><td>{p.sundays + p.holidays}</td><td><b>Payable days</b></td><td><b>{p.payableDays}</b></td></tr>
        </tbody></table>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th>Earnings</th><th style={{ textAlign: 'right' }}>Amount</th><th>Deductions</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
        <tbody>
          <tr><td>Basic</td><td align="right">{inr(e.basic)}</td><td>Loss of pay ({p.lopDays} d)</td><td align="right">{inr(p.lop)}</td></tr>
          <tr><td>HRA</td><td align="right">{inr(e.hra)}</td><td>Late coming ({p.lateDays} d)</td><td align="right">{inr(p.lateDed)}</td></tr>
          <tr><td>Other allowances</td><td align="right">{inr(e.allowance)}</td><td>Provident Fund (12%)</td><td align="right">{inr(p.pf)}</td></tr>
          <tr><td>Overtime ({p.otHours} h)</td><td align="right">{inr(p.otPay)}</td><td>Professional Tax</td><td align="right">{inr(p.pt)}</td></tr>
          <tr><td><b>Total earnings</b></td><td align="right"><b>{inr(p.gross + p.otPay)}</b></td><td><b>Total deductions</b></td><td align="right"><b>{inr(p.lop + p.lateDed + p.pf + p.pt)}</b></td></tr>
        </tbody></table>
      <div className="net-bar" style={{ background: '#1b2a4a', color: '#fff', padding: '14px 18px', borderRadius: 10, marginTop: 16, display: 'flex', justifyContent: 'space-between', fontSize: 16 }}>
        <span>Net pay</span><b>{inr(p.net)}</b>
      </div>
      <p style={{ fontSize: 11, color: '#777', marginTop: 14 }}>This is a system-generated payslip. {p.partial && 'Month in progress — figures are provisional.'}</p>
    </div>
  )
}
