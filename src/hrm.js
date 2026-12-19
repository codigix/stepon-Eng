// HRM rules shared by Attendance, Leave/OT/Late and Performance screens.
import { TODAY, dayMap, pad, toMin } from './utils.js'

export const LEAVE_TYPES = [
  { name: 'Casual Leave', quota: 12, paid: true, note: 'Max 3 days at a time' },
  { name: 'Sick Leave', quota: 8, paid: true, note: 'Medical certificate needed above 2 days' },
  { name: 'Earned Leave', quota: 15, paid: true, note: 'Apply at least 3 days in advance' },
  { name: 'Leave Without Pay', quota: null, paid: false, note: 'Salary is deducted for these days' },
]
export const OT_TYPES = [{ name: 'Weekday', extra: 0 }, { name: 'Weekly off (Sunday)', extra: 0.5 }, { name: 'Holiday', extra: 1 }]
export const OT_MAX_DAY = 4, OT_MAX_MONTH = 50
export const LATE_TYPES = ['Late arrival', 'Early going', 'Short leave (permission)']
export const LATE_CATS = ['Traffic', 'Transport breakdown', 'Medical', 'Family emergency', 'Official work', 'Personal', 'Other']
export const REG_TYPES = ['Missed punch', 'Forgot to punch out', 'Out of geo-fence', 'On duty / client visit', 'Device / network issue']
export const SHORT_LEAVE_MONTH = 2

export const siteMode = (S, siteId) => S.sites.find((s) => s.id === siteId)?.mode || 'In-house'
export const empMode = (S, e) => siteMode(S, e.siteId)
export const addDays = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const isSunday = (ds) => new Date(ds + 'T00:00:00').getDay() === 0
export const isHoliday = (S, ds) => S.holidays.some((h) => h.date === ds)
export const dayType = (S, ds) => (isHoliday(S, ds) ? 'Holiday' : isSunday(ds) ? 'Weekly off (Sunday)' : 'Weekday')

/** working days in [from,to] (Sundays and holidays excluded); half-day counts 0.5 */
export function leaveDays(S, from, to, half) {
  if (!from || !to || to < from) return 0
  let n = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (!isSunday(d) && !isHoliday(S, d)) n++
  return half && from === to ? Math.min(n, 0.5) : n
}
export const leaveYear = (ds) => ds.slice(0, 4)
export function leaveBalance(S, empId, type, year = leaveYear(TODAY), excludeId) {
  const t = LEAVE_TYPES.find((x) => x.name === type)
  const used = S.leaves.filter((l) => l.empId === empId && l.type === type && l.id !== excludeId && l.status === 'Approved' && leaveYear(l.from) === year).reduce((s, l) => s + l.days, 0)
  const pending = S.leaves.filter((l) => l.empId === empId && l.type === type && l.id !== excludeId && l.status === 'Pending' && leaveYear(l.from) === year).reduce((s, l) => s + l.days, 0)
  return { quota: t?.quota ?? null, used, pending, left: t?.quota == null ? null : t.quota - used - pending }
}
export const leaveOverlap = (S, empId, from, to, excludeId) => S.leaves.find((l) => l.empId === empId && l.id !== excludeId && ['Pending', 'Approved'].includes(l.status) && l.from <= to && l.to >= from)

export function validateLeave(S, f) {
  const err = [], warn = []
  const days = leaveDays(S, f.from, f.to, f.half)
  if (!f.empId) err.push('Select an employee')
  if (!f.from || !f.to) err.push('Select from and to dates')
  else if (f.to < f.from) err.push('"To" date cannot be before "From" date')
  else if (days === 0) err.push('Selected dates are only Sundays / holidays: no leave needed')
  if (f.half && f.from !== f.to) err.push('Half day applies to a single date')
  if (!f.reason?.trim() || f.reason.trim().length < 5) err.push('Give a proper reason (at least 5 characters)')
  if (!f.contact?.trim()) err.push('Contact number during leave is required')
  const ov = f.from && f.to && leaveOverlap(S, f.empId, f.from, f.to)
  if (ov) err.push(`Overlaps with an existing ${ov.status.toLowerCase()} leave (${ov.from} to ${ov.to})`)
  if (days > 0) {
    const b = leaveBalance(S, f.empId, f.type)
    if (b.left !== null && days > b.left) err.push(`Only ${b.left} day(s) of ${f.type} left; this request is for ${days}. Choose Leave Without Pay or fewer days`)
    if (f.type === 'Casual Leave' && days > 3) err.push('Casual Leave is limited to 3 days at a time')
    if (f.type === 'Earned Leave' && f.from < addDays(TODAY, 3)) warn.push('Earned Leave should be applied at least 3 days in advance')
    if (f.type === 'Sick Leave' && days > 2 && !f.attachment) err.push('Medical certificate is required for Sick Leave above 2 days')
    if (f.from < TODAY && f.type !== 'Sick Leave') warn.push('Back-dated leave: needs a reason for late application')
  }
  return { err, warn, days }
}

/** OT hours between two times */
export const otHoursOf = (from, to) => (from && to && toMin(to) > toMin(from) ? Math.round(((toMin(to) - toMin(from)) / 60) * 4) / 4 : 0)
export function validateOt(S, f) {
  const err = [], warn = []
  const hours = otHoursOf(f.fromTime, f.toTime)
  if (!f.empId) err.push('Select an employee')
  if (!f.date) err.push('Select the date')
  if (!hours) err.push('Enter a valid OT start and end time (end after start)')
  if (hours > OT_MAX_DAY) err.push(`OT is limited to ${OT_MAX_DAY} hours a day`)
  if (!f.workDesc?.trim()) err.push('Describe the work done during OT')
  if (!f.reason?.trim()) err.push('Reason is required')
  if (S.overtime.some((o) => o.empId === f.empId && o.date === f.date && o.id !== f.id && o.status !== 'Rejected')) err.push('An OT entry already exists for this employee and date')
  const month = (f.date || '').slice(0, 7)
  const mTotal = S.overtime.filter((o) => o.empId === f.empId && o.date.startsWith(month) && o.status !== 'Rejected' && o.id !== f.id).reduce((s, o) => s + o.hours, 0)
  if (mTotal + hours > OT_MAX_MONTH) err.push(`Monthly OT limit of ${OT_MAX_MONTH} h exceeded (already ${mTotal} h this month)`)
  const dm = f.empId && f.date ? dayMap(S.attendance.filter((a) => a.empId === f.empId && a.date === f.date))[f.date] : null
  const dt = dayType(S, f.date)
  if (!dm) warn.push(dt === 'Weekday' ? 'No attendance punch found for this date' : `No attendance punch found for this ${dt.toLowerCase()}`)
  else if (dt === 'Weekday' && hours > Math.max(0, dm.hours - S.company.stdHours) + 0.5) warn.push(`Attendance shows only ${(Math.max(0, dm.hours - S.company.stdHours)).toFixed(1)} h beyond the ${S.company.stdHours}-h shift; OT claimed ${hours} h`)
  const policy = OT_TYPES.find((t) => t.name === dt)
  return { err, warn, hours, dayType: dt, rate: S.company.otRate + (policy?.extra || 0) }
}

/* ---------------- weeks ---------------- */
export function isoWeek(ds) {
  const d = new Date(ds + 'T00:00:00'); const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day + 3)
  const y = d.getFullYear(); const first = new Date(y, 0, 4)
  const w = 1 + Math.round(((d - first) / 864e5 - 3 + ((first.getDay() + 6) % 7)) / 7)
  return `${y}-W${pad(w)}`
}
export function weekRange(w) {
  const [y, n] = w.split('-W').map(Number)
  const jan4 = new Date(y, 0, 4); const mon = new Date(jan4); mon.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (n - 1) * 7)
  const f = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
  return { from: f(mon), to: f(sun) }
}
export const weekLabel = (w) => { const r = weekRange(w); const s = (x) => new Date(x + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }); return `${w.slice(5)} · ${s(r.from)}–${s(r.to)}` }
export const recentWeeks = (n = 8, from = TODAY) => { const out = []; let d = from; for (let i = 0; i < n; i++) { out.push(isoWeek(d)); d = addDays(d, -7) } return [...new Set(out)].reverse() }

/** attendance summary for an employee over a week */
export function weekAttendance(S, empId, week) {
  const { from, to } = weekRange(week)
  const days = dayMap(S.attendance.filter((a) => a.empId === empId && a.date >= from && a.date <= to))
  let working = 0
  for (let d = from; d <= to && d <= TODAY; d = addDays(d, 1)) if (!isSunday(d) && !isHoliday(S, d)) working++
  const list = Object.values(days)
  const condoned = new Set((S.lateRequests || []).filter((r) => r.empId === empId && r.type === 'Late arrival' && r.status === 'Approved').map((r) => r.date))
  const late = list.filter((x) => toMin(x.firstIn) > toMin(S.company.lateAfter) && !condoned.has(x.date)).length
  const leave = S.leaves.filter((l) => l.empId === empId && l.status === 'Approved' && l.from <= to && l.to >= from).reduce((s, l) => s + leaveDays(S, l.from < from ? from : l.from, l.to > to ? to : l.to, l.half), 0)
  const ot = S.overtime.filter((o) => o.empId === empId && o.status === 'Approved' && o.date >= from && o.date <= to).reduce((s, o) => s + o.hours, 0)
  return { present: list.length, working, late, leave, ot, hours: list.reduce((s, x) => s + x.hours, 0), pct: working ? Math.round((list.length / working) * 100) : 0 }
}
export const suggestPunctuality = (a) => (a.working ? (a.pct >= 100 && a.late === 0 ? 5 : a.pct >= 90 && a.late <= 1 ? 4 : a.pct >= 75 ? 3 : a.pct >= 50 ? 2 : 1) : 3)

export function validateLate(S, f) {
  const err = []
  const need = f.type === 'Late arrival' ? 'Actual arrival time' : f.type === 'Early going' ? 'Time of leaving' : 'Permission from'
  const usedShort = S.lateRequests.filter((r) => r.empId === f.empId && r.type.startsWith('Short') && r.date.startsWith((f.date || '').slice(0, 7)) && r.status !== 'Rejected').length
  if (!f.time) err.push(`${need} is required`)
  if (f.type.startsWith('Short')) {
    if (!f.till) err.push('Enter the end time of the permission')
    else if (toMin(f.till) <= toMin(f.time)) err.push('End time must be after start time')
    else if (toMin(f.till) - toMin(f.time) > 120) err.push('Short leave is limited to 2 hours')
    if (usedShort >= SHORT_LEAVE_MONTH) err.push(`Only ${SHORT_LEAVE_MONTH} short leaves are allowed per month`)
  }
  if ((f.reason || '').trim().length < 8) err.push('Give a clear reason (at least 8 characters)')
  if (f.type === 'Late arrival' && !S.attendance.some((a) => a.empId === f.empId && a.date === f.date)) err.push('No attendance found for this date. Use Attendance → Regularisation')
  if (S.lateRequests.some((r) => r.empId === f.empId && r.date === f.date && r.type === f.type && r.status !== 'Rejected')) err.push('A request for this date already exists')
  return { err, warn: [], need }
}
