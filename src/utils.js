// Demo "today" so the seeded data always lines up (change to new Date() for real use)
export const TODAY = '2026-12-19'
export const NOW_TIME = '10:42'

export const pad = (n, l = 2) => String(n).padStart(l, '0')
export const uid = (p = 'X') => p + Math.random().toString(36).slice(2, 8).toUpperCase()

export const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 })

export const fmtDate = (d) => {
  if (!d) return '—'
  const dt = new Date(d + 'T00:00:00')
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
export const monthLabel = (m) =>
  new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

export const toMin = (t) => {
  if (!t) return 0
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
export const fmtHours = (h) => `${Math.floor(h)}h ${pad(Math.round((h % 1) * 60))}m`

export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const rad = (x) => (x * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

export const initials = (n = '') =>
  n.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase()

export const gross = (e) => (e.basic || 0) + (e.hra || 0) + (e.allowance || 0)

/** Group attendance rows of one employee by date -> { date: {entries, hours, firstIn, lastOut} } */
export function dayMap(rows) {
  const map = {}
  rows.forEach((r) => {
    const d = (map[r.date] ||= { date: r.date, entries: [], hours: 0, firstIn: r.inTime, lastOut: r.outTime })
    d.entries.push(r)
    if (r.outTime) d.hours += (toMin(r.outTime) - toMin(r.inTime)) / 60
    if (toMin(r.inTime) < toMin(d.firstIn)) d.firstIn = r.inTime
    if (r.outTime && toMin(r.outTime) > toMin(d.lastOut || '00:00')) d.lastOut = r.outTime
  })
  return map
}

export function computePayroll(emp, month, S) {
  const [y, m] = month.split('-').map(Number)
  const dim = new Date(y, m, 0).getDate()
  const g = gross(emp)
  const perDay = g / dim
  const cutoff = month === TODAY.slice(0, 7) ? Number(TODAY.slice(8)) : dim
  const days = dayMap(S.attendance.filter((a) => a.empId === emp.id && a.date.startsWith(month)))
  const hol = new Set(S.holidays.map((h) => h.date))
  const leaveDays = { paid: new Set(), lwp: new Set() }
  const halfLeave = new Set()
  const condoned = new Set((S.lateRequests || []).filter((r) => r.empId === emp.id && r.type === 'Late arrival' && r.status === 'Approved').map((r) => r.date))
  S.leaves
    .filter((l) => l.empId === emp.id && l.status === 'Approved')
    .forEach((l) => {
      for (let d = new Date(l.from + 'T00:00:00'); d <= new Date(l.to + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
        const ds = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
        if (ds.startsWith(month) && l.half) halfLeave.add(ds)
        if (ds.startsWith(month) && d.getDay() !== 0) (l.type === 'Leave Without Pay' ? leaveDays.lwp : leaveDays.paid).add(ds)
      }
    })
  let present = 0, half = 0, late = 0, absent = 0, entries = 0, hours = 0, sundays = 0, holidays = 0
  for (let d = 1; d <= dim; d++) {
    const ds = `${month}-${pad(d)}`
    const dow = new Date(y, m - 1, d).getDay()
    if (dow === 0) { sundays++; continue }
    if (hol.has(ds)) { holidays++; continue }
    if (d > cutoff) continue
    const rec = days[ds]
    if (rec) {
      entries += rec.entries.length
      hours += rec.hours
      if (halfLeave.has(ds)) present++
      else if (rec.hours >= 6) present++
      else if (rec.hours >= 4) { half++ }
      else { half++ }
      if (toMin(rec.firstIn) > toMin(S.company.lateAfter) && !condoned.has(ds)) late++
    } else if (leaveDays.paid.has(ds) || leaveDays.lwp.has(ds)) {
      // handled below
    } else absent++
  }
  const paidLeave = [...leaveDays.paid].filter((d) => Number(d.slice(8)) <= cutoff).length
  const lwp = [...leaveDays.lwp].filter((d) => Number(d.slice(8)) <= cutoff).length
  const lateDays = Math.floor(late / 3) * 0.5
  const lopDays = absent + lwp + half * 0.5
  const otRows = S.overtime.filter((o) => o.empId === emp.id && o.status === 'Approved' && o.date.startsWith(month))
  const otHours = otRows.reduce((s, o) => s + o.hours, 0)
  const hourly = g / (S.company.workingDays * S.company.stdHours)
  const otRate = hourly * S.company.otRate
  const otPayRaw = otRows.reduce((s, o) => s + o.hours * hourly * (o.rate || S.company.otRate), 0)
  const lop = Math.round(perDay * lopDays)
  const lateDed = Math.round(perDay * lateDays)
  const otPay = Math.round(otPayRaw)
  const pf = Math.round(Math.min(emp.basic, 15000) * 0.12)
  const pt = g > 10000 ? 200 : 0
  const net = Math.round(g - lop - lateDed + otPay - pf - pt)
  return {
    dim, gross: g, perDay, present, half, late, absent, paidLeave, lwp, sundays, holidays, entries, hours,
    lopDays, lateDays, otHours, otRate, lop, lateDed, otPay, pf, pt, net,
    payableDays: dim - lopDays - lateDays,
    partial: cutoff < dim,
  }
}

/** Stock position per item, optionally up to (and including) a date */
export function stockPosition(S, upTo) {
  const pos = {}
  S.items.forEach((i) => (pos[i.id] = { ...i, inQty: 0, outQty: 0, stock: i.opening }))
  S.inward.forEach((b) => (!upTo || b.date <= upTo) && b.lines.forEach((l) => pos[l.itemId] && ((pos[l.itemId].inQty += l.qty), (pos[l.itemId].stock += l.qty))))
  S.issues.forEach((b) => (!upTo || b.date <= upTo) && b.lines.forEach((l) => pos[l.itemId] && ((pos[l.itemId].outQty += l.qty), (pos[l.itemId].stock -= l.qty))))
  return pos
}

export function exportCsv(name, rows) {
  const keys = Object.keys(rows[0] || {})
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = name
  a.click()
}

export const fileToDataUrl = (file, max = 900) =>
  new Promise((res) => {
    const r = new FileReader()
    r.onload = () => {
      if (!file.type.startsWith('image/')) return res(r.result)
      const img = new Image()
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = img.width * k
        c.height = img.height * k
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        res(c.toDataURL('image/jpeg', 0.7))
      }
      img.src = r.result
    }
    r.readAsDataURL(file)
  })
