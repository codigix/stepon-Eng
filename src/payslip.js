import { computePayroll, fmtDate, fmtHours, inr, monthLabel } from './utils'
import { payslipPdf } from './docio'

/** build the payslip document (same layout as the on-screen payslip) and download it as PDF */
export function downloadPayslip(S, e, month, p = computePayroll(e, month, S)) {
  const site = S.sites.find((s) => s.id === e.siteId)
  return payslipPdf({
    company: S.company, monthLabel: monthLabel(month), file: `payslip-${e.code}-${month}`, partial: p.partial, net: inr(p.net),
    employee: [['Employee', e.name, 'Code', e.code], ['Designation', e.designation, 'Site', site?.name || ''], ['Date of joining', fmtDate(e.dateOfJoining), 'PAN', e.pan || ''], ['Bank', `${e.bank?.name || ''} · ${e.bank?.account || ''}`, 'IFSC', e.bank?.ifsc || '']],
    attendance: [['Days in month', p.dim, 'Total hours worked', fmtHours(p.hours)], ['Present (full)', p.present, 'Punch entries recorded', p.entries], ['Half days', p.half, 'Late marks', p.late], ['Paid leave / LWP', `${p.paidLeave} / ${p.lwp}`, 'Overtime hours', p.otHours], ['Sundays & holidays', p.sundays + p.holidays, 'Payable days', p.payableDays]],
    money: [['Basic', inr(e.basic), `Loss of pay (${p.lopDays} d)`, inr(p.lop)], ['HRA', inr(e.hra), `Late coming (${p.lateDays} d)`, inr(p.lateDed)], ['Other allowances', inr(e.allowance), 'Provident Fund (12%)', inr(p.pf)], [`Overtime (${p.otHours} h)`, inr(p.otPay), 'Professional Tax', inr(p.pt)], ['Total earnings', inr(p.gross + p.otPay), 'Total deductions', inr(p.lop + p.lateDed + p.pf + p.pt)]],
  })
}
