import { useEffect, useMemo, useState } from 'react'
import { Building2, CalendarCheck, Check, LocateFixed, LogIn, LogOut, MapPin, Plus, ShieldAlert, ShieldCheck, Smartphone, Wand2, X } from 'lucide-react'
import { useStore } from '../store'
import { SelectBox, DataTable, Badge, Card, Field, Modal, PageHead, Person, Stat, Tabs, toOpts } from '../ui'
import { NOW_TIME, TODAY, computePayroll, dayMap, fmtDate, fmtHours, haversine, toMin, uid } from '../utils'
import { REG_TYPES, addDays, empMode, isHoliday, isSunday, siteMode } from '../hrm'

const STD_IN = '09:00', STD_OUT = '17:30'
const statusOf = (S, m, onLeave) => (m ? (m.entries.some((x) => !x.outTime) ? 'Working' : toMin(m.firstIn) > toMin(S.company.lateAfter) ? 'Late' : 'Present') : onLeave ? 'On leave' : 'Absent')
const tone = { Working: 'info', Late: 'warn', Present: 'ok', 'On leave': 'violet', Absent: 'bad', 'Half day': 'warn' }
const modeOf = (S, r) => r.mode || (siteMode(S, r.siteId) === 'Onsite' ? 'Mobile' : 'Biometric')

export default function Attendance() {
  const { S, set, toast, emp, site } = useStore()
  const staff = S.employees.filter((e) => e.status === 'Active' && e.role !== 'Management')
  const [tab, setTab] = useState('Onsite (mobile punch)')
  const onLeaveOn = (id, ds) => S.leaves.find((l) => l.empId === id && l.status === 'Approved' && l.from <= ds && l.to >= ds)
  const pendingReg = S.regularisations.filter((r) => r.status === 'Pending').length

  // ---------- board ----------
  const board = staff.map((e) => { const m = dayMap(S.attendance.filter((a) => a.empId === e.id && a.date === TODAY))[TODAY]; const lv = onLeaveOn(e.id, TODAY); return { e, m, lv, st: statusOf(S, m, lv), mode: empMode(S, e) } })
  const cnt = (f) => board.filter(f).length

  return (
    <div className="page">
      <PageHead title="Attendance" sub="Onsite staff punch on mobile inside the 20 m geo-fence. In-house staff are recorded in the daily register / biometric. Exceptions go through regularisation." />
      <div className="grid g4">
        <Stat icon={CalendarCheck} color="c-green" value={cnt((b) => ['Present', 'Late', 'Working'].includes(b.st))} label="Present today" sub={`${cnt((b) => b.st === 'Late')} late`} subColor="var(--warn)" />
        <Stat icon={Smartphone} color="c-blue" value={cnt((b) => b.mode === 'Onsite' && b.m)} label="Onsite · punched" sub={`of ${cnt((b) => b.mode === 'Onsite')} onsite staff`} />
        <Stat icon={Building2} color="c-violet" value={cnt((b) => b.mode === 'In-house' && b.m)} label="In-house · marked" sub={`of ${cnt((b) => b.mode === 'In-house')} in-house staff`} />
        <Stat icon={ShieldAlert} color="c-amber" value={pendingReg} label="Regularisations pending" sub={`${cnt((b) => b.st === 'Absent')} absent today`} />
      </div>
      <div className="mt"><Tabs tabs={['Onsite (mobile punch)', 'In-house register', "Today's board", 'Monthly log', 'Regularisation']} value={tab} onChange={setTab} /></div>
      {tab === 'Onsite (mobile punch)' && <MobilePunch staff={staff} />}
      {tab === 'In-house register' && <Register staff={staff} onLeaveOn={onLeaveOn} />}
      {tab === "Today's board" && (
        <Card className="mt" title={`Today's board — ${fmtDate(TODAY)}`} sub="Both attendance modes in one view" pad={false}>
          <DataTable rows={board} columns={[
            { h: 'Employee', v: (b) => b.e.name, r: (b) => <Person e={b.e} /> },
            { h: 'Site', v: (b) => site(b.e.siteId)?.name, cls: 'hide-sm' },
            { h: 'Mode', v: (b) => b.mode, r: (b) => <Badge t={b.mode === 'Onsite' ? 'info' : 'violet'}>{b.mode}</Badge> },
            { h: 'Status', v: (b) => b.st, r: (b) => <Badge t={tone[b.st]}>{b.st}</Badge> },
            { h: 'First in', v: (b) => b.m?.firstIn || '', r: (b) => b.m?.firstIn || '—' },
            { h: 'Last out', v: (b) => b.m?.lastOut || '', r: (b) => b.m?.lastOut || '—' },
            { h: 'Hours', num: true, v: (b) => b.m?.hours || 0, r: (b) => (b.m ? fmtHours(b.m.hours) : '—') },
            { h: 'Recorded via', v: (b) => (b.m ? modeOf(S, b.m.entries[0]) : ''), r: (b) => (b.m ? modeOf(S, b.m.entries[0]) : '—') },
          ]} />
        </Card>
      )}
      {tab === 'Monthly log' && <MonthlyLog staff={staff} />}
      {tab === 'Regularisation' && <Regularisation staff={staff} />}
    </div>
  )
}

/* ================= onsite mobile punch ================= */
function MobilePunch({ staff }) {
  const { S, set, toast, emp } = useStore()
  const onsiteSites = S.sites.filter((s) => s.mode === 'Onsite')
  const [empId, setEmpId] = useState(staff.find((e) => empMode(S, e) === 'Onsite')?.id || staff[0].id)
  const me = emp(empId)
  const own = S.sites.find((s) => s.id === me.siteId)
  const [siteId, setSiteId] = useState(own?.mode === 'Onsite' ? own.id : onsiteSites[0]?.id)
  const [dist, setDist] = useState(12)
  const [angle, setAngle] = useState(40)
  const [gps, setGps] = useState(null)
  const [reg, setReg] = useState(null)
  const pick = (v) => { setEmpId(v); setGps(null); const e = emp(v); const s = S.sites.find((x) => x.id === e.siteId); setSiteId(s?.mode === 'Onsite' ? s.id : onsiteSites[0]?.id) }
  const st = S.sites.find((s) => s.id === siteId)
  const deputed = me.siteId !== siteId
  const sim = useMemo(() => { const r = (angle * Math.PI) / 180; return { lat: st.lat + (dist * Math.cos(r)) / 111320, lng: st.lng + (dist * Math.sin(r)) / (111320 * Math.cos((st.lat * Math.PI) / 180)) } }, [dist, angle, st])
  const pos = gps || sim
  const d = Math.round(haversine(pos.lat, pos.lng, st.lat, st.lng) * 10) / 10
  const inside = d <= st.radius
  const todayRows = S.attendance.filter((a) => a.empId === empId && a.date === TODAY)
  const open = todayRows.find((r) => !r.outTime)
  const dm = dayMap(todayRows)[TODAY]
  const lv = S.leaves.find((l) => l.empId === empId && l.status === 'Approved' && l.from <= TODAY && l.to >= TODAY && !l.half)
  const blocked = !!lv || isSunday(TODAY) || isHoliday(S, TODAY)

  const punch = () => {
    if (lv) return toast(`${me.name} is on approved ${lv.type} today`, 'err')
    if (!inside) return toast(`You are ${d} m away. Move within ${st.radius} m of site or request regularisation`, 'err')
    const loc = { lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6) }
    if (open) { set('attendance', (a) => a.map((r) => (r.id === open.id ? { ...r, outTime: NOW_TIME, outDistance: d, outLoc: loc } : r))); toast(`Punched OUT at ${NOW_TIME}`) }
    else { set('attendance', (a) => [...a, { id: uid('A'), empId, date: TODAY, inTime: NOW_TIME, outTime: null, siteId: st.id, distance: d, mode: 'Mobile', loc, deputed }]); toast(`Punched IN at ${NOW_TIME}${deputed ? ' (deputation)' : ''}`) }
  }
  const useGps = () => {
    if (!navigator.geolocation) return toast('GPS not available', 'err')
    navigator.geolocation.getCurrentPosition((p) => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude }); toast('Real GPS location captured') }, () => toast('GPS permission denied — use simulator', 'err'))
  }
  const scale = 2, rad = (angle * Math.PI) / 180
  const dx = 130 + Math.min(d, 62) * scale * Math.sin(rad), dy = 130 - Math.min(d, 62) * scale * Math.cos(rad)
  const log = [...todayRows].sort((a, b) => a.inTime.localeCompare(b.inTime))

  return (
    <div className="grid mt" style={{ gridTemplateColumns: '370px 1fr', alignItems: 'start' }}>
      <div>
        <div className="phone"><div className="phone-screen">
          <div className="phone-top">
            <div className="phone-notch" />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, opacity: .8 }}><span><Smartphone size={12} /> StepOn Staff App</span><span>{NOW_TIME}</span></div>
            <div style={{ fontSize: 12, marginTop: 14, opacity: .7 }}>Logged in as</div>
            <SelectBox dark value={empId} noun="employee" onChange={pick} options={staff.map((e) => ({ value: e.id, label: e.name, sub: `${e.designation} · ${empMode(S, e)}` }))} />
            <div style={{ fontSize: 12, marginTop: 10, opacity: .85 }}>Punching at</div>
            <SelectBox dark value={siteId} noun="site" onChange={(v) => { setSiteId(v); setGps(null) }} options={onsiteSites.map((s) => ({ value: s.id, label: s.name, sub: s.id === me.siteId ? 'Home site' : 'Deputation' }))} />
          </div>
          <div style={{ padding: 16, marginTop: -14, background: '#f3f5fa', borderRadius: '22px 22px 0 0', flex: 1 }}>
            <div className="radar" style={{ position: 'relative' }}>
              <svg viewBox="0 0 260 260" width="100%">
                {[1, 2, 3].map((i) => <circle key={i} cx="130" cy="130" r={i * 40 * (62 / 60)} fill="none" stroke="#1d3d70" strokeDasharray="3 4" />)}
                <circle cx="130" cy="130" r={st.radius * scale} fill={inside ? '#1abc9c33' : '#f7b84b22'} stroke={inside ? '#4ade80' : '#fb923c'} strokeWidth="2" />
                <text x="130" y="134" textAnchor="middle" fontSize="11" fill="#9db4dc">SITE</text>
                <line x1="130" y1="130" x2={dx} y2={dy} stroke="#ffffff55" strokeDasharray="2 3" />
                <circle cx={dx} cy={dy} r="7" fill={inside ? '#4ade80' : '#f87171'}><animate attributeName="r" values="6;9;6" dur="1.6s" repeatCount="indefinite" /></circle>
                <text x="10" y="250" fontSize="10" fill="#7f97c2">Geo-fence radius: {st.radius} m</text>
              </svg>
            </div>
            <div style={{ textAlign: 'center', margin: '10px 0' }}>
              {inside ? <Badge t="ok"><ShieldCheck size={13} /> Inside site · {d} m</Badge> : <Badge t="bad"><ShieldAlert size={13} /> Outside · {d} m away</Badge>}
            </div>
            {!gps && <div className="field" style={{ marginBottom: 10 }}>
              <label><MapPin size={12} /> Simulate phone distance from site: <b>{dist} m</b></label>
              <input type="range" min="0" max="60" value={dist} onChange={(e) => setDist(+e.target.value)} style={{ padding: 0 }} />
              <label style={{ marginTop: 6 }}>Direction: {angle}°</label>
              <input type="range" min="0" max="359" value={angle} onChange={(e) => setAngle(+e.target.value)} style={{ padding: 0 }} />
            </div>}
            <button className={`punch ${open ? 'out' : 'in'}`} disabled={!inside || blocked} onClick={punch}><div>{open ? <LogOut size={26} /> : <LogIn size={26} />}<br />{open ? 'PUNCH OUT' : 'PUNCH IN'}</div></button>
            <div style={{ textAlign: 'center', marginTop: 12, fontSize: 12.5, color: 'var(--muted)' }}>{dm ? <>Today: <b>{todayRows.length}</b> entries · <b>{fmtHours(dm.hours)}</b> worked</> : 'No punch yet today'}</div>
            <button className="btn sm" style={{ width: '100%', justifyContent: 'center', marginTop: 12 }} onClick={gps ? () => setGps(null) : useGps}><LocateFixed size={14} /> {gps ? 'Back to simulator' : 'Use my real GPS'}</button>
          </div>
        </div></div>
      </div>
      <div>
        <Card title="Punch flow" sub="How an onsite day works">
          {['Open the app and pick the site (home site, or deputation site)', 'Punch IN only works inside the geo-fence; location and distance are stored', 'Multiple IN/OUT pairs per day are allowed; hours = sum of pairs', 'Outside the fence or phone issue? Raise a regularisation request for supervisor approval'].map((t, i) => <div className="list-row" key={i}><span className="badge info">{i + 1}</span><div className="grow">{t}</div></div>)}
          {empMode(S, me) === 'In-house' && <div className="note warn" style={{ marginTop: 10 }}>{me.name} normally works in-house ({S.sites.find((s) => s.id === me.siteId)?.name}); mobile punch is being used for a deputation to {st.name}.</div>}
          {lv && <div className="note warn" style={{ marginTop: 10 }}>{me.name} is on approved {lv.type} today, so punching is disabled.</div>}
          {(isSunday(TODAY) || isHoliday(S, TODAY)) && <div className="note warn" style={{ marginTop: 10 }}>Today is a weekly off / holiday. Work done today should be claimed as OT.</div>}
        </Card>
        <Card className="mt" title={`${me.name} · today's punches`} action={<button className="btn sm" onClick={() => setReg({ empId, date: TODAY, type: inside ? 'Missed punch' : 'Out of geo-fence', siteId: st.id, inTime: '', outTime: '', reason: '' })}><Plus size={13} /> Regularise</button>}>
          {log.length === 0 && <div className="empty">No punches today</div>}
          {log.map((r) => <div className="list-row" key={r.id}><div className="grow"><b>{r.inTime} → {r.outTime || 'working…'}</b><small>{S.sites.find((s) => s.id === r.siteId)?.name} · {modeOf(S, r)}{r.distance != null ? ` · ${r.distance} m from site` : ''}{r.deputed ? ' · deputation' : ''}</small></div><Badge t={r.outTime ? 'ok' : 'info'}>{r.outTime ? 'Closed' : 'Open'}</Badge></div>)}
        </Card>
      </div>
      {reg && <RegModal init={reg} staff={staff} onClose={() => setReg(null)} />}
      <style>{`@media (max-width:1100px){.page > .grid.mt{grid-template-columns:1fr !important}}`}</style>
    </div>
  )
}

/* ================= in-house register ================= */
function Register({ staff, onLeaveOn }) {
  const { S, set, toast } = useStore()
  const inSites = S.sites.filter((s) => s.mode === 'In-house')
  const [siteId, setSiteId] = useState(inSites[0]?.id)
  const [date, setDate] = useState(TODAY)
  const [rows, setRows] = useState({})
  const roster = staff.filter((e) => e.siteId === siteId)
  const off = isSunday(date) || isHoliday(S, date)
  useEffect(() => {
    const init = {}
    roster.forEach((e) => {
      const m = dayMap(S.attendance.filter((a) => a.empId === e.id && a.date === date))[date]
      const r0 = m?.entries[0]
      const hrs = m ? m.hours : 0
      init[e.id] = m ? { status: hrs && hrs < 6 ? 'Half day' : 'Present', inTime: m.firstIn || '', outTime: m.lastOut || '', source: r0.source || (r0.mode === 'Register' ? 'Gate register' : 'Biometric'), remarks: r0.remarks || '' } : { status: 'Absent', inTime: '', outTime: '', source: 'Biometric', remarks: '' }
    })
    setRows(init)
    // eslint-disable-next-line
  }, [siteId, date, S.attendance.length])
  const upd = (id, p) => setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }))
  const setStatus = (id, status) => upd(id, status === 'Absent' ? { status, inTime: '', outTime: '' } : status === 'Half day' ? { status, inTime: rows[id].inTime || STD_IN, outTime: '13:30' } : { status, inTime: rows[id].inTime || STD_IN, outTime: rows[id].outTime && rows[id].status === 'Present' ? rows[id].outTime : STD_OUT })
  const fillAll = () => setRows((r) => Object.fromEntries(Object.entries(r).map(([id, x]) => [id, onLeaveOn(id, date) || off ? x : { ...x, status: 'Present', inTime: x.inTime || STD_IN, outTime: x.outTime || STD_OUT }])))
  const save = () => {
    if (date > TODAY) return toast('Cannot mark attendance for a future date', 'err')
    const bad = roster.find((e) => ['Present', 'Half day'].includes(rows[e.id]?.status) && (!rows[e.id].inTime || !rows[e.id].outTime || toMin(rows[e.id].outTime) <= toMin(rows[e.id].inTime)))
    if (bad) return toast(`${bad.name}: enter valid in and out times (out after in)`, 'err')
    const ids = roster.map((e) => e.id)
    set('attendance', (a) => [...a.filter((r) => !(ids.includes(r.empId) && r.date === date && r.mode !== 'Mobile')), ...roster.filter((e) => ['Present', 'Half day'].includes(rows[e.id]?.status)).map((e) => ({ id: uid('A'), empId: e.id, date, inTime: rows[e.id].inTime, outTime: rows[e.id].outTime, siteId, distance: 0, mode: rows[e.id].source === 'Biometric' ? 'Biometric' : 'Register', source: rows[e.id].source, remarks: rows[e.id].remarks }))])
    toast(`Register saved: ${roster.filter((e) => ['Present', 'Half day'].includes(rows[e.id]?.status)).length} present of ${roster.length}`)
  }
  const sum = (s) => roster.filter((e) => rows[e.id]?.status === s).length
  return (
    <Card className="mt" title="In-house daily register" sub="HR / supervisor marks attendance for plant and office staff (biometric import or gate register)" pad={false}
      action={<div className="toolbar" style={{ margin: 0 }}>
        <SelectBox style={{ minWidth: 210 }} value={siteId} noun="site" onChange={setSiteId} options={inSites.map((s) => ({ value: s.id, label: s.name }))} />
        <input className="input" type="date" max={TODAY} value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="btn sm" onClick={fillAll}><Wand2 size={13} /> Fill standard shift ({STD_IN}–{STD_OUT})</button>
        <button className="btn primary sm" onClick={save}><Check size={13} /> Save register</button></div>}>
      <div style={{ padding: '4px 18px 0' }}>
        <div className="legend"><span><i style={{ background: '#1abc9c' }} />Present {sum('Present')}</span><span><i style={{ background: '#f7b84b' }} />Half day {sum('Half day')}</span><span><i style={{ background: '#f1556c' }} />Absent {sum('Absent')}</span></div>
        {off && <div className="note warn" style={{ marginTop: 8 }}>{fmtDate(date)} is a {isSunday(date) ? 'Sunday' : 'holiday'}. Anyone who works must also have an approved OT entry.</div>}
      </div>
      <div className="tbl-wrap"><table>
        <thead><tr><th>Employee</th><th>Status</th><th>In</th><th>Out</th><th>Hours</th><th>Source</th><th>Remarks</th></tr></thead>
        <tbody>{roster.map((e) => {
          const x = rows[e.id]; if (!x) return null
          const lv = onLeaveOn(e.id, date)
          const h = x.inTime && x.outTime ? Math.max(0, (toMin(x.outTime) - toMin(x.inTime)) / 60) : 0
          const late = x.inTime && toMin(x.inTime) > toMin(S.company.lateAfter)
          return (<tr key={e.id}>
            <td><Person e={e} /></td>
            <td style={{ minWidth: 150 }}>{lv ? <Badge t="violet">{lv.type}</Badge> : <SelectBox value={x.status} noun="status" onChange={(v) => setStatus(e.id, v)} options={toOpts(['Present', 'Half day', 'Absent'])} />}</td>
            <td><input className="input" type="time" disabled={x.status === 'Absent' || !!lv} value={x.inTime} onChange={(ev) => upd(e.id, { inTime: ev.target.value })} style={{ width: 120 }} />{late && <Badge t="warn">Late</Badge>}</td>
            <td><input className="input" type="time" disabled={x.status === 'Absent' || !!lv} value={x.outTime} onChange={(ev) => upd(e.id, { outTime: ev.target.value })} style={{ width: 120 }} /></td>
            <td>{h ? fmtHours(h) : '—'}</td>
            <td style={{ minWidth: 150 }}><SelectBox value={x.source} noun="source" onChange={(v) => upd(e.id, { source: v })} options={toOpts(['Biometric', 'Gate register', 'Manual (HR)'])} /></td>
            <td><input className="input" value={x.remarks} onChange={(ev) => upd(e.id, { remarks: ev.target.value })} placeholder="Optional" /></td>
          </tr>)
        })}
          {!roster.length && <tr><td colSpan={7} className="hint">No employees at this site.</td></tr>}</tbody></table></div>
    </Card>
  )
}

/* ================= monthly log ================= */
function MonthlyLog({ staff }) {
  const { S, emp } = useStore()
  const [viewEmp, setViewEmp] = useState(staff[0].id)
  const [month, setMonth] = useState('2026-12')
  const e = emp(viewEmp)
  const rows = Object.values(dayMap(S.attendance.filter((a) => a.empId === viewEmp && a.date.startsWith(month)))).sort((a, b) => b.date.localeCompare(a.date))
  const p = computePayroll(e, month, S)
  const cond = new Set(S.lateRequests.filter((r) => r.empId === viewEmp && r.status === 'Approved' && r.type === 'Late arrival').map((r) => r.date))
  return (
    <>
      <div className="grid g4 mt">
        <Stat icon={CalendarCheck} color="c-green" value={p.present} label="Full days present" sub={`${p.half} half days`} />
        <Stat icon={ShieldAlert} color="c-amber" value={p.late} label="Late marks" sub="after excused ones" />
        <Stat icon={X} color="c-red" value={p.absent} label="Absent days" sub={`${p.paidLeave} paid leave · ${p.lwp} LWP`} />
        <Stat icon={LogIn} color="c-blue" value={fmtHours(p.hours)} label="Hours worked" sub={`${p.entries} punch entries`} />
      </div>
      <Card className="mt" title="Attendance log" pad={false}
        action={<div className="toolbar" style={{ margin: 0 }}>
          <SelectBox style={{ minWidth: 220 }} value={viewEmp} noun="employee" onChange={setViewEmp} options={staff.map((x) => ({ value: x.id, label: x.name, sub: `${x.designation} · ${empMode(S, x)}` }))} />
          <select className="input" value={month} onChange={(ev) => setMonth(ev.target.value)}><option value="2026-12">Dec 2026</option><option value="2026-11">Nov 2026</option></select></div>}>
        <DataTable rows={rows} columns={[
          { h: 'Date', v: (r) => r.date, r: (r) => <b>{fmtDate(r.date)}</b> },
          { h: 'Punch entries', v: (r) => r.entries.map((x) => `${x.inTime}-${x.outTime}`).join(' '), r: (r) => r.entries.map((x) => <span key={x.id} className="badge" style={{ marginRight: 4 }}>{x.inTime} → {x.outTime || '…'}</span>) },
          { h: 'Mode', v: (r) => modeOf(S, r.entries[0]), r: (r) => <Badge t={modeOf(S, r.entries[0]) === 'Mobile' ? 'info' : 'violet'}>{modeOf(S, r.entries[0])}</Badge> },
          { h: 'Site', v: (r) => S.sites.find((s) => s.id === r.entries[0].siteId)?.name || '', cls: 'hide-sm' },
          { h: 'Hours', num: true, v: (r) => r.hours, r: (r) => fmtHours(r.hours) },
          { h: 'Flags', r: (r) => { const late = toMin(r.firstIn) > toMin(S.company.lateAfter); const extra = Math.max(0, r.hours - S.company.stdHours - 1); return <>{late && <Badge t={cond.has(r.date) ? 'ok' : 'warn'}>{cond.has(r.date) ? 'Late (excused)' : 'Late'}</Badge>} {r.entries.length > 1 && <Badge t="info">Multiple entries</Badge>} {r.entries.some((x) => x.mode === 'Regularised') && <Badge t="violet">Regularised</Badge>} {extra > 0.4 && <Badge t="violet">OT {fmtHours(extra)}</Badge>}</> } },
        ]} />
      </Card>
    </>
  )
}

/* ================= regularisation ================= */
function RegModal({ init, staff, onClose }) {
  const { S, set, toast } = useStore()
  const [f, setF] = useState(init)
  const save = () => {
    const err = []
    if (!f.empId) err.push('Select employee'); if (!f.date || f.date > TODAY) err.push('Date cannot be in the future')
    else if (f.date < addDays(TODAY, -7)) err.push('Requests older than 7 days need HR approval offline')
    if (f.type === 'Forgot to punch out') { if (!f.outTime) err.push('Enter the actual out time') } else if (!f.inTime || !f.outTime) err.push('Enter both in and out times')
    if (f.inTime && f.outTime && toMin(f.outTime) <= toMin(f.inTime)) err.push('Out time must be after in time')
    if ((f.reason || '').trim().length < 8) err.push('Give a clear reason (at least 8 characters)')
    if (S.regularisations.some((r) => r.empId === f.empId && r.date === f.date && r.status === 'Pending')) err.push('A pending request already exists for this date')
    if (err.length) return toast(err[0], 'err')
    set('regularisations', (a) => [{ ...f, id: uid('R'), status: 'Pending', applied: TODAY }, ...a]); toast('Regularisation request sent for approval'); onClose()
  }
  return (
    <Modal title="Attendance regularisation" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Submit request</button></>}>
      <div className="form-grid">
        <Field label="Employee"><SelectBox value={f.empId} noun="employee" onChange={(v) => setF({ ...f, empId: v })} options={staff.map((e) => ({ value: e.id, label: e.name, sub: e.designation }))} /></Field>
        <Field label="Date"><input className="input" type="date" max={TODAY} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Type"><SelectBox value={f.type} noun="type" onChange={(v) => setF({ ...f, type: v })} options={toOpts(REG_TYPES)} /></Field>
        <Field label="Site"><SelectBox value={f.siteId} noun="site" onChange={(v) => setF({ ...f, siteId: v })} options={S.sites.map((s) => ({ value: s.id, label: s.name }))} /></Field>
        {f.type !== 'Forgot to punch out' && <Field label="Actual in time"><input className="input" type="time" value={f.inTime} onChange={(e) => setF({ ...f, inTime: e.target.value })} /></Field>}
        <Field label="Actual out time"><input className="input" type="time" value={f.outTime} onChange={(e) => setF({ ...f, outTime: e.target.value })} /></Field>
        <Field label="Reason" full><textarea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}

function Regularisation({ staff }) {
  const { S, set, toast, emp } = useStore()
  const [m, setM] = useState(null)
  const decide = (r, status) => {
    if (status === 'Approved') {
      set('attendance', (a) => {
        if (r.type === 'Forgot to punch out') { const open = a.find((x) => x.empId === r.empId && x.date === r.date && !x.outTime); if (open) return a.map((x) => (x.id === open.id ? { ...x, outTime: r.outTime, mode: x.mode || 'Mobile', regularised: true } : x)) }
        return [...a, { id: uid('A'), empId: r.empId, date: r.date, inTime: r.inTime, outTime: r.outTime, siteId: r.siteId, distance: 0, mode: 'Regularised', regularised: true }]
      })
    }
    set('regularisations', (a) => a.map((x) => (x.id === r.id ? { ...x, status, decidedBy: 'Rajesh Patil' } : x))); toast(`Request ${status.toLowerCase()}${status === 'Approved' ? ' and attendance updated' : ''}`)
  }
  return (
    <>
      <Card className="mt" title="Regularisation requests" sub="Missed punches, out-of-fence punches, on-duty visits. Approval writes the attendance entry." pad={false} action={<button className="btn primary sm" onClick={() => setM({ empId: staff[0].id, date: TODAY, type: REG_TYPES[0], siteId: staff[0].siteId, inTime: '', outTime: '', reason: '' })}><Plus size={13} /> New request</button>}>
        <DataTable rows={S.regularisations} columns={[
          { h: 'Employee', v: (r) => emp(r.empId)?.name, r: (r) => <Person e={emp(r.empId)} /> },
          { h: 'Date', v: (r) => r.date, r: (r) => fmtDate(r.date) },
          { h: 'Type', v: (r) => r.type },
          { h: 'Time', v: (r) => r.inTime, r: (r) => `${r.inTime || '—'} → ${r.outTime || '—'}` },
          { h: 'Reason', v: (r) => r.reason, cls: 'hide-sm' },
          { h: 'Status', v: (r) => r.status, r: (r) => <Badge>{r.status}</Badge> },
          { h: 'Action', r: (r) => r.status === 'Pending' && <span style={{ whiteSpace: 'nowrap' }}><button className="btn sm ok" onClick={() => decide(r, 'Approved')}>Approve</button> <button className="btn sm bad" onClick={() => decide(r, 'Rejected')}>Reject</button></span> },
        ]} />
      </Card>
      {m && <RegModal init={m} staff={staff} onClose={() => setM(null)} />}
    </>
  )
}
