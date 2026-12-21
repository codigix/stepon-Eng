// Decision analytics: turns the raw JSON tables into KPIs, trends, risks and recommended decisions.
// Pure functions of the store state, so they can be tested without a browser.
import { TODAY, computePayroll, dayMap, gross, toMin } from './utils.js'
import { addDays, isHoliday, isSunday, leaveBalance, recentWeeks } from './hrm.js'
import { bucketOf, slipOpen, stockByItem } from './im/stock.js'

const sum = (a, f = (x) => x) => a.reduce((t, x) => t + (+f(x) || 0), 0)
const r1 = (x) => Math.round(x * 10) / 10
const days = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5)
const SEV = { high: 3, med: 2, low: 1 }
export const rank = (list) => [...list].sort((a, b) => SEV[b.sev] - SEV[a.sev] || (b.impact || 0) - (a.impact || 0))
const D = (id, area, sev, title, detail, impact, impactLabel, to, action) => ({ id, area, sev, title, detail, impact: impact || 0, impactLabel, to, action })
const inrS = (n) => '₹' + Math.round(n).toLocaleString('en-IN')
export const compact = (n) => { n = Math.round(n); const a = Math.abs(n); return a >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : a >= 1e3 ? `₹${(n / 1e3).toFixed(1)} K` : `₹${n}` }

const workingDays = (S, from, to) => { const o = []; for (let d = from; d <= to; d = addDays(d, 1)) if (!isSunday(d) && !isHoliday(S, d)) o.push(d); return o }
const monthStart = (d = TODAY) => d.slice(0, 7) + '-01'
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const unitCost = (it) => +(it && it.purchasePrice) || 0
const isLate = (S, empId, d) => { const m = dayMap(S.attendance.filter((a) => a.empId === empId && a.date === d))[d]; return !!m && toMin(m.firstIn) > toMin(S.company.lateAfter) }

/* =============================== HRM =============================== */
export function hrmInsights(S) {
  const active = S.employees.filter((e) => e.status === 'Active')
  const staff = active.filter((e) => e.role !== 'Management')
  const wd = workingDays(S, addDays(TODAY, -40), addDays(TODAY, -1))
  const recent = wd.slice(-6), prior = wd.slice(-12, -6)
  const present = (ds, list = staff) => ds.reduce((t, d) => t + list.filter((e) => S.attendance.some((a) => a.empId === e.id && a.date === d)).length, 0)
  const onLeave = (ds, list = staff) => ds.reduce((t, d) => t + list.filter((e) => S.leaves.some((l) => l.empId === e.id && l.status === 'Approved' && l.from <= d && l.to >= d)).length, 0)
  const pct = (ds, list = staff) => (ds.length && list.length ? Math.round((present(ds, list) / (ds.length * list.length)) * 1000) / 10 : 0)
  const attNow = pct(recent), attPrev = pct(prior)
  const absentPct = (ds, list = staff) => (ds.length && list.length ? r1(((ds.length * list.length - present(ds, list) - onLeave(ds, list)) / (ds.length * list.length)) * 100) : 0)
  const bySite = S.sites.map((s) => {
    const l = staff.filter((e) => e.siteId === s.id)
    return { site: s, n: l.length, att: pct(recent, l), prev: pct(prior, l), unplanned: absentPct(recent, l), late: recent.reduce((t, d) => t + l.filter((e) => isLate(S, e.id, d)).length, 0) }
  }).filter((x) => x.n)
  const trend = workingDays(S, addDays(TODAY, -20), addDays(TODAY, -1)).slice(-14).map((d) => ({ day: d.slice(8) + '/' + d.slice(5, 7), Present: present([d]), Late: staff.filter((e) => isLate(S, e.id, d)).length, Absent: Math.max(0, staff.length - present([d]) - onLeave([d])) }))

  // payroll
  const M = TODAY.slice(0, 7), P = prevMonth(M), cutoff = +TODAY.slice(8), dim = new Date(+M.slice(0, 4), +M.slice(5), 0).getDate()
  const scale = dim / cutoff
  const payP = active.map((e) => computePayroll(e, P, S)), payM = active.map((e) => computePayroll(e, M, S))
  const netPrev = sum(payP, (p) => p.net), grossPrev = sum(payP, (p) => p.gross)
  const projNet = sum(payM, (p) => p.gross - (p.lop + p.lateDed) * scale + p.otPay * scale - p.pf - p.pt)
  const otCostM = sum(payM, (p) => p.otPay) * scale, otCostP = sum(payP, (p) => p.otPay)
  const grossM = sum(payM, (p) => p.gross)
  const otPct = grossM ? r1((otCostM / grossM) * 100) : 0, otPctPrev = grossPrev ? r1((otCostP / grossPrev) * 100) : 0
  const OT_BUDGET_PCT = 5
  const lopCost = sum(payM, (p) => p.lop + p.lateDed) * scale
  const costBySite = S.sites.map((s) => ({ name: s.name.split(' ')[0], Salary: Math.round(sum(active.filter((e) => e.siteId === s.id), (e) => gross(e))) })).filter((x) => x.Salary)

  // late / OT risk
  const lateOff = staff.map((e) => { const p = computePayroll(e, M, S); return { e, late: p.late, ded: p.lateDed } }).filter((x) => x.late >= 3).sort((a, b) => b.late - a.late)
  const otHeavy = staff.map((e) => ({ e, h: sum(S.overtime.filter((o) => o.empId === e.id && o.date.startsWith(M) && o.status !== 'Rejected'), (o) => o.hours) })).filter((x) => x.h >= 35).sort((a, b) => b.h - a.h)

  // approvals ageing
  const pend = [
    ...S.leaves.filter((l) => l.status === 'Pending').map((l) => ({ k: 'leaves', id: l.id, who: l.empId, label: `${l.type} · ${l.days}d`, age: days(l.applied || l.from, TODAY), to: '/leave?tab=leave' })),
    ...S.overtime.filter((l) => l.status === 'Pending').map((l) => ({ k: 'overtime', id: l.id, who: l.empId, label: `Overtime · ${l.hours}h`, age: days(l.applied || l.date, TODAY), to: '/leave?tab=ot' })),
    ...S.lateRequests.filter((l) => l.status === 'Pending').map((l) => ({ k: 'lateRequests', id: l.id, who: l.empId, label: l.type, age: days(l.applied || l.date, TODAY), to: '/leave?tab=late' })),
    ...S.regularisations.filter((l) => l.status === 'Pending').map((l) => ({ k: 'regularisations', id: l.id, who: l.empId, label: `Regularise · ${l.type}`, age: days(l.applied || l.date, TODAY), to: '/attendance' })),
    ...S.expenses.filter((l) => l.status === 'Pending').map((l) => ({ k: 'expenses', id: l.id, who: l.empId, label: `Expense · ${inrS(l.amount)}`, age: days(l.date, TODAY), to: '/expenses' })),
  ].sort((a, b) => b.age - a.age)

  // performance
  const curW = recentWeeks(1)[0], w4 = recentWeeks(4)[0]
  const rated = S.employees.filter((e) => e.role === 'Employee' && e.status === 'Active').map((e) => {
    const rows = S.performance.filter((p) => p.empId === e.id && p.ratings)
    const avg = (p) => sum(Object.values(p.ratings)) / Object.values(p.ratings).length
    const score = rows.length ? sum(rows, avg) / rows.length : 0
    const last3 = [...rows].sort((a, b) => b.week.localeCompare(a.week)).slice(0, 3).map(avg)
    const incidents = sum(S.performance.filter((p) => p.empId === e.id && p.week >= w4), (p) => p.safetyIncidents)
    const slab = score >= 4.5 && !incidents ? 0.15 : score >= 4 ? 0.1 : score >= 3 ? 0.05 : 0
    return { e, score, last3, incidents, slab, bonus: Math.round(e.basic * slab), weeks: rows.length }
  })
  const promo = rated.filter((r) => r.score >= 4.5 && !r.incidents), pip = rated.filter((r) => r.weeks && r.score < 3)
  const declining = rated.filter((r) => r.last3.length === 3 && r.last3[0] < r.last3[2] - 0.5 && r.score >= 3)
  const bonusPool = sum(rated, (r) => r.bonus)
  const withData = rated.filter((r) => r.weeks)
  const avgRating = withData.length ? r1(sum(withData, (r) => r.score) / withData.length) : 0
  const missingData = rated.filter((r) => !S.performance.some((p) => p.empId === r.e.id && p.week === curW))
  const awaitingRating = S.performance.filter((p) => !p.ratings).length
  const incidents4w = sum(rated, (r) => r.incidents)

  // leave / staffing outlook
  const upcoming = S.leaves.filter((l) => l.status === 'Approved' && l.from >= TODAY && l.from <= addDays(TODAY, 21))
  const eLiability = Math.round(sum(active, (e) => Math.max(0, leaveBalance(S, e.id, 'Earned Leave').left || 0) * (gross(e) / S.company.workingDays)))
  const leaveClash = S.sites.map((s) => {
    const n = staff.filter((e) => e.siteId === s.id).length
    const worst = Math.max(0, ...workingDays(S, TODAY, addDays(TODAY, 21)).map((d) => S.leaves.filter((l) => l.status === 'Approved' && l.from <= d && l.to >= d && staff.find((e) => e.id === l.empId)?.siteId === s.id).length))
    return { s, n, worst }
  }).filter((x) => x.n && x.worst / x.n >= 0.34)

  const decisions = []
  const oldest = pend[0]
  if (pend.length) decisions.push(D('appr', 'HRM', oldest.age >= 3 ? 'high' : 'med', `${pend.length} approval${pend.length > 1 ? 's' : ''} waiting`, `Oldest is ${oldest.age} day(s) old (${oldest.label}). Delays hit the payroll cut-off.`, pend.length * 1000, `${pend.length} pending`, oldest.to, 'Review & approve'))
  if (lateOff.length) decisions.push(D('late', 'HRM', 'med', `${lateOff.length} employee(s) with 3+ un-excused late marks`, `${lateOff.slice(0, 3).map((x) => x.e.name.split(' ')[0]).join(', ')}: policy cuts ½ day per 3 marks (${inrS(sum(lateOff, (x) => x.ded))} this month). Decide: counsel, enforce, or review shift timing.`, sum(lateOff, (x) => x.ded), `${inrS(sum(lateOff, (x) => x.ded))} deduction`, '/leave?tab=late', 'Open late report'))
  if (otPct > OT_BUDGET_PCT) decisions.push(D('ot', 'HRM', otPct > OT_BUDGET_PCT * 1.5 ? 'high' : 'med', `OT cost at ${otPct}% of payroll (budget ${OT_BUDGET_PCT}%)`, `Projected ${inrS(otCostM)} this month vs ${inrS(otCostP)} last month. Decide: add manpower, shift rosters or tighten OT pre-approval.`, otCostM - (grossM * OT_BUDGET_PCT) / 100, `${inrS(otCostM - (grossM * OT_BUDGET_PCT) / 100)} over budget`, '/leave?tab=ot', 'Review overtime'))
  if (otHeavy.length) decisions.push(D('othv', 'HRM', 'med', `${otHeavy.length} employee(s) near the 50 h OT cap`, `${otHeavy.map((x) => `${x.e.name.split(' ')[0]} ${x.h}h`).join(', ')}. Fatigue and compliance risk.`, 0, 'Compliance', '/leave?tab=ot', 'Check OT'))
  bySite.filter((x) => x.unplanned >= 10).forEach((x) => decisions.push(D('abs' + x.site.id, 'HRM', x.unplanned >= 20 ? 'high' : 'med', `${x.site.name}: ${x.unplanned}% unplanned absence`, `Attendance ${x.att}% over the last 6 working days (was ${x.prev}%). Check supervisor follow-up and site conditions.`, 0, `${x.unplanned}% absent`, '/attendance', 'Open attendance')))
  if (incidents4w > 0) decisions.push(D('safe', 'HRM', 'high', `${incidents4w} safety incident(s) in the last 4 weeks`, 'Promotion is blocked for affected employees. Decide: site safety audit, toolbox talk, PPE review.', incidents4w * 50000, 'Safety risk', '/performance', 'See performance'))
  if (pip.length) decisions.push(D('pip', 'HRM', 'med', `${pip.length} employee(s) below 3.0 rating`, `${pip.map((r) => r.e.name.split(' ')[0]).join(', ')}: start an improvement plan or reassign. No bonus applies.`, 0, 'Productivity', '/performance', 'Open report'))
  if (declining.length) decisions.push(D('dec', 'HRM', 'low', `${declining.length} employee(s) with a falling rating trend`, `${declining.map((r) => r.e.name.split(' ')[0]).join(', ')}: ratings dropped over the last 3 weeks. Early coaching is cheaper than attrition.`, 0, 'Retention', '/performance', 'Open report'))
  if (bonusPool > 0) decisions.push(D('bonus', 'HRM', 'low', `Bonus pool ${inrS(bonusPool)} for ${rated.filter((r) => r.slab).length} performers`, `${promo.length} promotion candidate(s): ${promo.map((r) => r.e.name.split(' ')[0]).join(', ') || 'none'}. Approve the pool or adjust slabs.`, bonusPool, inrS(bonusPool), '/performance', 'Bonus report'))
  if (missingData.length) decisions.push(D('miss', 'HRM', 'low', `Supervisor data missing for ${missingData.length} employee(s) in ${curW.slice(5)}`, `Ratings and bonus need weekly data. Chase: ${missingData.slice(0, 3).map((r) => r.e.name.split(' ')[0]).join(', ')}…`, 0, 'Data gap', '/performance', 'Open sheet'))
  leaveClash.forEach((x) => decisions.push(D('clash' + x.s.id, 'HRM', 'med', `${x.s.name}: up to ${x.worst} of ${x.n} staff on leave together`, 'Approved leaves overlap in the next 3 weeks. Plan cover or stagger approvals.', 0, 'Staffing risk', '/leave', 'See leaves')))

  return { active, staff, attNow, attPrev, bySite, trend, netPrev, projNet, otCostM, otCostP, otPct, otPctPrev, OT_BUDGET_PCT, lopCost, costBySite, grossM, lateOff, otHeavy, pend, rated, promo, pip, declining, bonusPool, avgRating, missingData, awaitingRating, incidents4w, upcoming, eLiability, leaveClash, decisions: rank(decisions), M, P, scale, absentRecent: absentPct(recent) }
}

/* ============================= INVENTORY ============================= */
export function invInsights(S) {
  const rows = stockByItem(S)
  const approved = rows.filter((r) => r.item.status === 'Approved')
  const itemOf = (id) => S.mItems.find((i) => i.id === id)
  const cost = (id) => unitCost(itemOf(id))
  const nm = (id) => itemOf(id)?.name || id
  const from30 = addDays(TODAY, -30), from60 = addDays(TODAY, -60)
  const stockValue = sum(rows, (r) => r.value)
  const issued30 = {}, byCC = {}
  S.matIssues.filter((s) => s.date >= from30).forEach((s) => s.lines.forEach((l) => { issued30[l.itemId] = (issued30[l.itemId] || 0) + l.baseQty; byCC[s.costCentreId] = (byCC[s.costCentreId] || 0) + l.baseQty * cost(l.itemId) }))
  const issueValue30 = sum(Object.entries(issued30), ([id, q]) => q * cost(id))
  const wasteValue30 = sum(S.wastages.filter((w) => w.date >= from30), (w) => w.baseQty * cost(w.itemId))
  const wastePct = issueValue30 ? r1((wasteValue30 / issueValue30) * 100) : 0

  const reorder = approved.filter((r) => r.low).map((r) => {
    const it = r.item; const daily = (issued30[it.id] || 0) / 30
    const qty = Math.max(Math.ceil((+it.reorderLevel || 0) * 2 - r.wh - r.q), +it.moq || 1)
    const sup = S.itemSuppliers.filter((x) => x.itemId === it.id).sort((a, b) => (b.preferred ? 1 : 0) - (a.preferred ? 1 : 0))[0]
    return { r, qty, value: qty * unitCost(it), cover: daily ? Math.floor(r.wh / daily) : null, lead: +(sup && sup.leadDays) || +it.leadDays || 7, vendor: S.vendors.find((v) => v.id === (sup && sup.vendorId))?.name || 'No supplier mapped', critical: r.wh <= (+it.reorderLevel || 0) * 0.5 }
  }).sort((a, b) => (b.critical ? 1 : 0) - (a.critical ? 1 : 0) || b.value - a.value)
  const reorderValue = sum(reorder, (x) => x.value)

  const live = S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) !== 'Rejected' && r.expiryDate)
  const expired = live.filter((r) => r.expiryDate < TODAY), soon = live.filter((r) => r.expiryDate >= TODAY && days(TODAY, r.expiryDate) <= 60)
  const expiredValue = sum(expired, (r) => r.qty * cost(r.itemId)), soonValue = sum(soon, (r) => r.qty * cost(r.itemId))
  const rejected = S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) === 'Rejected'), rejectedValue = sum(rejected, (r) => r.qty * cost(r.itemId))
  const qcHold = S.qcRecords.filter((q) => q.holdQty > 0).map((q) => ({ q, age: days(q.date, TODAY), value: q.holdQty * cost(q.itemId) })).sort((a, b) => b.age - a.age)
  const qcLate = qcHold.filter((x) => x.age >= 3)
  const qcHoldValue = sum(qcHold, (x) => x.value)

  const moved = new Set(S.stockLedger.filter((e) => e.date >= from60 && ['Issue', 'Consumption'].includes(e.type)).map((e) => e.itemId))
  const slow = approved.filter((r) => r.wh > 0 && !moved.has(r.item.id)).sort((a, b) => b.value - a.value)
  const slowValue = sum(slow, (r) => r.value)

  const sorted = [...rows].filter((r) => r.value > 0).sort((a, b) => b.value - a.value); let cum = 0
  const abc = sorted.map((r) => { const before = cum / (stockValue || 1); cum += r.value; return { ...r, cls: before < 0.7 ? 'A' : before < 0.9 ? 'B' : 'C' } })
  const abcSum = ['A', 'B', 'C'].map((c) => ({ cls: c, items: abc.filter((x) => x.cls === c).length, value: sum(abc.filter((x) => x.cls === c), (x) => x.value) }))

  const scorecard = S.vendors.map((v) => {
    const grns = S.grns.filter((g) => g.vendorId === v.id)
    const lines = grns.flatMap((g) => g.lines)
    const recv = sum(lines, (l) => l.baseQty * (cost(l.itemId) || 1))
    const rej = sum(S.qcRecords.filter((q) => q.type === 'Inward' && grns.some((g) => g.id === q.refId)), (q) => q.rejectedQty * (cost(q.itemId) || 1))
    const variance = lines.map((l) => { const it = itemOf(l.itemId); if (!it || !l.rate || !l.qty || !unitCost(it)) return 0; return ((l.rate / (l.baseQty / l.qty) - unitCost(it)) / unitCost(it)) * 100 }).filter((x) => x)
    return { v, grns: grns.length, recv, rej, rejPct: recv ? r1((rej / recv) * 100) : 0, varPct: variance.length ? r1(sum(variance) / variance.length) : 0 }
  }).filter((x) => x.grns)

  const costCentres = S.costCentres.map((c) => ({ c, material: Math.round(byCC[c.id] || 0) }))
  const pendAdj = S.adjustments.filter((a) => a.status === 'Pending Approval'), pendAdjValue = sum(pendAdj, (a) => Math.abs(a.diff) * cost(a.itemId))
  const itemsPending = S.mItems.filter((i) => !i.deleted && i.status === 'Pending Approval')
  const openSlips = S.matIssues.filter((s) => slipOpen(s) > 0)
  const onSiteValue = sum(openSlips, (s) => sum(s.lines, (l) => (l.baseQty - l.consumed - l.returned - l.wasted) * cost(l.itemId)))
  const byType = S.itemTypes.map((t) => ({ name: t.name, value: sum(rows.filter((r) => r.item.typeId === t.id), (r) => r.value) })).filter((x) => x.value > 0)
  const byWh = S.warehouses.map((w) => ({ name: w.name, value: Math.round(sum(S.itemStock.filter((r) => r.qty > 0 && bucketOf(r) === 'Warehouse' && r.warehouseId === w.id), (r) => r.qty * cost(r.itemId))) }))
  const atRisk = expiredValue + soonValue + rejectedValue + sum(qcLate, (x) => x.value)

  const decisions = []
  if (reorder.length) decisions.push(D('ro', 'Inventory', reorder.some((x) => x.critical) ? 'high' : 'med', `Reorder ${reorder.length} item(s): purchase ≈ ${compact(reorderValue)}`, `${reorder.filter((x) => x.critical).length} critical (below 50% of reorder level). Top: ${reorder.slice(0, 3).map((x) => `${x.r.item.name.split(' ').slice(0, 2).join(' ')} (${x.qty} ${x.r.item.baseUom} from ${x.vendor}, ${x.lead} d lead)`).join('; ')}.`, reorderValue, compact(reorderValue), '/stock/inward', 'Raise purchase'))
  if (expiredValue > 0) decisions.push(D('exp', 'Inventory', 'high', `Expired stock worth ${compact(expiredValue)} still on shelf`, `${expired.length} batch(es) are blocked from issue. Decide: write-off, return to supplier or approved re-test.`, expiredValue, compact(expiredValue), '/stock/batches', 'Open batches'))
  if (soonValue > 0) decisions.push(D('soon', 'Inventory', 'med', `${compact(soonValue)} expires within 60 days`, `${soon.length} batch(es): ${soon.slice(0, 3).map((r) => `${nm(r.itemId).split(' ').slice(0, 2).join(' ')} ${r.batchNo}`).join(', ')}. Prioritise on live jobs (FEFO) or negotiate a return.`, soonValue, compact(soonValue), '/stock/batches', 'Plan usage'))
  if (qcLate.length) decisions.push(D('qc', 'Inventory', 'high', `QC backlog: ${compact(sum(qcLate, (x) => x.value))} held ${qcLate[0].age}+ days`, `${qcLate.length} inspection(s) overdue. Material cannot be issued, so jobs may stall. Assign an inspector.`, sum(qcLate, (x) => x.value), compact(sum(qcLate, (x) => x.value)), '/stock/inspection', 'Inspect now'))
  if (rejectedValue > 0) decisions.push(D('rej', 'Inventory', 'med', `${compact(rejectedValue)} of rejected stock awaiting disposal`, 'Return to supplier and claim a credit note, or scrap. Capital is locked until closed.', rejectedValue, compact(rejectedValue), '/stock/overview?tab=rejected', 'Dispose / return'))
  if (wastePct > 3) decisions.push(D('wst', 'Inventory', wastePct > 8 ? 'high' : 'med', `Wastage ${wastePct}% of material issued (30 d)`, `${compact(wasteValue30)} lost. Review pot-life, mixing practice and quantity estimation on sites.`, wasteValue30, compact(wasteValue30), '/stock/wastage', 'See wastage'))
  scorecard.filter((x) => x.rejPct >= 5).forEach((x) => decisions.push(D('sup' + x.v.id, 'Inventory', x.rejPct >= 15 ? 'high' : 'med', `Supplier ${x.v.name}: ${x.rejPct}% of value rejected at QC`, 'Raise a quality review, claim replacement, or move volume to an alternate approved supplier.', x.rej, compact(x.rej), '/im/suppliers', 'Review supplier')))
  scorecard.filter((x) => Math.abs(x.varPct) >= 5).forEach((x) => decisions.push(D('pv' + x.v.id, 'Inventory', 'low', `Price variance ${x.varPct > 0 ? '+' : ''}${x.varPct}% vs master with ${x.v.name}`, 'Billed rates differ from item master price. Renegotiate or update the master and tolerance.', 0, `${x.varPct}%`, '/im/suppliers', 'Check prices')))
  if (pendAdj.length) decisions.push(D('adj', 'Inventory', 'med', `${pendAdj.length} stock adjustment(s) need approval (${compact(pendAdjValue)})`, 'Variance above 10% of batch quantity. Verify the count before approving, to avoid hiding loss or theft.', pendAdjValue, compact(pendAdjValue), '/stock/adjustment', 'Approve / reject'))
  if (itemsPending.length) decisions.push(D('itm', 'Inventory', 'low', `${itemsPending.length} item(s) waiting for master approval`, 'Items that are not Approved cannot be received or issued, which blocks purchase.', 0, `${itemsPending.length} pending`, '/im/approval', 'Approve items'))
  if (slowValue > 0 && slow.length >= 3) decisions.push(D('slow', 'Inventory', 'low', `${compact(slowValue)} in slow-moving stock (no issue in 60 d)`, `${slow.length} items, top: ${slow.slice(0, 3).map((r) => r.item.name.split(' ').slice(0, 2).join(' ')).join(', ')}. Pause buying; use on upcoming jobs or sell off.`, slowValue, compact(slowValue), '/stock/overview', 'See stock'))

  return { rows, approved, stockValue, issueValue30, wasteValue30, wastePct, reorder, reorderValue, expired, soon, expiredValue, soonValue, rejected, rejectedValue, qcHold, qcLate, qcHoldValue, slow, slowValue, abc, abcSum, scorecard, costCentres, pendAdj, pendAdjValue, itemsPending, openSlips, onSiteValue, byType, byWh, atRisk, decisions: rank(decisions), issued30 }
}

/* ============================= EXECUTIVE ============================= */
export function execInsights(S) {
  const h = hrmInsights(S), i = invInsights(S)
  const M = TODAY.slice(0, 7), start = monthStart()
  const hourly = (empId) => gross(S.employees.find((e) => e.id === empId) || {}) / (S.company.workingDays * S.company.stdHours)
  const costCentres = S.costCentres.map((c) => {
    const material = sum(S.matIssues.filter((s) => s.costCentreId === c.id && s.date >= start), (s) => sum(s.lines, (l) => l.baseQty * unitCost(S.mItems.find((x) => x.id === l.itemId))))
    const expenses = sum(S.expenses.filter((e) => e.costCentreId === c.id && e.date >= start && e.status !== 'Rejected'), (e) => e.amount)
    const ot = sum(S.overtime.filter((o) => o.costCentreId === c.id && o.date >= start && o.status !== 'Rejected'), (o) => o.hours * hourly(o.empId) * (o.rate || S.company.otRate))
    return { c, material: Math.round(material), expenses: Math.round(expenses), ot: Math.round(ot), total: Math.round(material + expenses + ot) }
  }).sort((a, b) => b.total - a.total)
  const expPend = sum(S.expenses.filter((e) => e.status === 'Pending'), (e) => e.amount)
  const expMonth = sum(S.expenses.filter((e) => e.date.startsWith(M) && e.status !== 'Rejected'), (e) => e.amount)
  const expPrev = sum(S.expenses.filter((e) => e.date.startsWith(h.P) && e.status !== 'Rejected'), (e) => e.amount)
  const decisions = rank([...h.decisions, ...i.decisions])
  const outlook = [
    ['Payroll this month (net, projected)', compact(h.projNet), 'Based on attendance and OT so far'],
    ['Purchases needed to restock', compact(i.reorderValue), `${i.reorder.length} item(s) below reorder level`],
    ['Stock expiring in 60 days', compact(i.soonValue), `${i.soon.length} batch(es)`],
    ['Approved leave in next 3 weeks', `${sum(h.upcoming, (l) => l.days)} days`, `${new Set(h.upcoming.map((l) => l.empId)).size} employee(s)`],
    ['Bonus pool to fund', compact(h.bonusPool), `${h.rated.filter((r) => r.slab).length} performers`],
    ['Earned-leave liability', compact(h.eLiability), 'Value of unused earned leave'],
  ]
  return { h, i, costCentres, expPend, expMonth, expPrev, decisions, outlook }
}
