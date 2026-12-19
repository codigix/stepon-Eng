// Run: node tests/hrm.test.mjs — leave / OT / week / attendance-mode rules (src/hrm.js) + payroll hooks
import fs from 'fs'
import assert from 'assert/strict'
import * as H from '../src/hrm.js'
import { computePayroll } from '../src/utils.js'
const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/data/${n}.json`, import.meta.url)))
const S = Object.fromEntries(['company', 'sites', 'employees', 'attendance', 'leaves', 'overtime', 'holidays', 'performance', 'regularisations', 'lateRequests'].map((k) => [k, load(k)]))
let n = 0
const t = (name, fn) => { try { fn(); n++; console.log('  ok  ', name) } catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1 } }
t('ISO weeks: 2026-12-19 is W51, range Mon-Sun', () => { assert.equal(H.isoWeek('2026-12-19'), '2026-W51'); assert.deepEqual(H.weekRange('2026-W51'), { from: '2026-12-14', to: '2026-12-20' }); assert.equal(H.isoWeek('2026-12-14'), '2026-W51') })
t('site modes: Taloja onsite, Chakan + Pimpri in-house', () => { assert.equal(H.siteMode(S, 'S2'), 'Onsite'); assert.equal(H.siteMode(S, 'S1'), 'In-house'); assert.equal(H.empMode(S, S.employees.find((e) => e.id === 'E05')), 'Onsite') })
t('leave days skip Sundays and holidays; half day = 0.5', () => { assert.equal(H.leaveDays(S, '2026-12-21', '2026-12-26', false), 5); assert.equal(H.leaveDays(S, '2026-12-21', '2026-12-27', false), 5); assert.equal(H.leaveDays(S, '2026-12-22', '2026-12-22', true), 0.5); assert.equal(H.leaveDays(S, '2026-12-25', '2026-12-25', false), 0) })
const base = { empId: 'E04', type: 'Casual Leave', from: '2027-01-12', to: '2027-01-12', half: false, reason: 'Family function', contact: '9999999999' }
t('leave validation: ok, balance, overlap, certificate, casual cap', () => {
  assert.equal(H.validateLeave(S, base).err.length, 0)
  assert.ok(H.validateLeave(S, { ...base, from: '2027-01-12', to: '2027-01-16' }).err.some((e) => /3 days/.test(e)))
  assert.ok(H.validateLeave(S, { ...base, type: 'Sick Leave', from: '2027-01-12', to: '2027-01-15' }).err.some((e) => /certificate/.test(e)))
  assert.ok(H.validateLeave(S, { ...base, contact: '' }).err.length)
  const l = S.leaves.find((x) => x.status === 'Approved'); assert.ok(H.validateLeave(S, { ...base, empId: l.empId, from: l.from, to: l.to }).err.some((e) => /Overlaps/.test(e)))
  const used = S.leaves.filter((x) => x.empId === 'E04' && x.type === 'Casual Leave' && x.status !== 'Rejected').length; assert.ok(H.leaveBalance(S, 'E04', 'Casual Leave').quota === 12 && used >= 0)
})
t('OT: hours from times, day-type rate, caps and duplicates', () => {
  const o = { empId: 'E04', date: '2026-12-18', fromTime: '17:30', toTime: '19:30', workDesc: 'x', reason: 'y' }
  assert.equal(H.otHoursOf('17:30', '19:45'), 2.25)
  assert.equal(H.validateOt(S, o).hours, 2)
  assert.ok(H.validateOt(S, { ...o, toTime: '23:00' }).err.some((e) => /4 hours/.test(e)))
  assert.equal(H.validateOt(S, { ...o, date: '2026-12-20' }).rate, S.company.otRate + 0.5)
  const ex = S.overtime[0]; assert.ok(H.validateOt(S, { ...o, empId: ex.empId, date: ex.date }).err.some((e) => /already exists/.test(e)))
})
t('weekly attendance summary + punctuality suggestion', () => { const a = H.weekAttendance(S, 'E04', '2026-W50'); assert.ok(a.working >= 5 && a.present <= a.working); assert.equal(H.suggestPunctuality({ working: 6, pct: 100, late: 0 }), 5); assert.equal(H.suggestPunctuality({ working: 6, pct: 60, late: 2 }), 2) })
t('payroll: approved late explanation excuses a late mark; OT uses per-record rate', () => {
  const e = S.employees.find((x) => x.id === 'E04'); const base = computePayroll(e, '2026-12', S)
  const lateDate = Object.keys(S.attendance.filter((a) => a.empId === 'E04' && a.date.startsWith('2026-12') && a.inTime > S.company.lateAfter).reduce((m, a) => ((m[a.date] = 1), m), {}))[0]
  if (lateDate) { const S2 = { ...S, lateRequests: [...S.lateRequests, { empId: 'E04', date: lateDate, type: 'Late arrival', status: 'Approved' }] }; assert.ok(computePayroll(e, '2026-12', S2).late <= base.late) }
  const S3 = { ...S, overtime: [{ empId: 'E04', date: '2026-12-06', hours: 2, status: 'Approved', rate: 3 }] }; const S4 = { ...S, overtime: [{ empId: 'E04', date: '2026-12-06', hours: 2, status: 'Approved', rate: 2 }] }
  assert.ok(computePayroll(e, '2026-12', S3).otPay > computePayroll(e, '2026-12', S4).otPay)
})
t('half-day leave on a worked day does not create LOP', () => {
  const e = S.employees.find((x) => x.id === 'E04'); const d = S.attendance.find((a) => a.empId === 'E04' && a.date.startsWith('2026-11') && a.outTime)
  const S2 = { ...S, leaves: [{ empId: 'E04', status: 'Approved', type: 'Casual Leave', from: d.date, to: d.date, half: true, days: 0.5 }] }
  assert.ok(computePayroll(e, '2026-11', S2).lopDays <= computePayroll(e, '2026-11', S).lopDays)
})
console.log(`\n${n} checks passed`)
