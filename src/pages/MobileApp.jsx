import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, CalendarOff, Clock4, Download, Fingerprint, Wallet, LocateFixed, LogIn, LogOut, MapPin, ShieldAlert, ShieldCheck, Smartphone, UserRound, WifiOff } from 'lucide-react'
import { useStore } from '../store'
import { NOW_TIME, TODAY, dayMap, fmtDate, fmtHours, haversine, toMin, uid } from '../utils'
import { isHoliday, isSunday } from '../hrm'
import { useInstall } from '../pwa'
import { Logo } from '../Logo'
import { LeaveTab, OtLateTab, PayslipTab } from './MobileTabs'

const KEY = 'stepon-mobile-emp'
const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** Standalone, installable attendance app (PWA). Shares the same JSON/localStorage store, so punches show on the admin dashboard live. */
export default function MobileApp() {
  const { S, set, toast, toasts } = useStore()
  const [empId, setEmpId] = useState(() => localStorage.getItem(KEY))
  const me = S.employees.find((e) => e.id === empId && e.status === 'Active')
  const inst = useInstall()
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => { const a = () => setOnline(true), b = () => setOnline(false); window.addEventListener('online', a); window.addEventListener('offline', b); return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) } }, [])
  const [tab, setTab] = useState('att')
  const logout = () => { localStorage.removeItem(KEY); setEmpId(null) }

  return (
    <div className="mob">
      <div className="mob-top">
        <div className="mob-brand"><span className="mob-logo-chip"><Logo h={26} /></span> {!online && <span className="mob-off"><WifiOff size={12} /> offline</span>}</div>
        {me && <button className="mob-link" onClick={logout}>Sign out</button>}
      </div>
      {!inst.installed && inst.canPrompt && <button className="mob-install" onClick={inst.install}><Download size={15} /> Install this app on your phone</button>}
      {me ? (tab === 'att' ? <Home me={me} S={S} set={set} toast={toast} /> : tab === 'leave' ? <LeaveTab me={me} S={S} set={set} toast={toast} /> : tab === 'ot' ? <OtLateTab me={me} S={S} set={set} toast={toast} /> : <PayslipTab me={me} S={S} />) : <Login S={S} onLogin={(id) => { localStorage.setItem(KEY, id); setEmpId(id) }} />}
      {me && <nav className="mob-nav">{[['att', 'Attendance', Fingerprint], ['leave', 'Leave', CalendarOff], ['ot', 'OT / Late', Clock4], ['pay', 'Payslips', Wallet]].map(([k, l, Ic]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Ic size={20} />{l}</button>)}</nav>}
      <div className="toasts">{toasts.map((t) => <div key={t.id} className={`toast ${t.type === 'err' ? 'err' : ''}`}>{t.msg}</div>)}</div>
    </div>
  )
}

function Login({ S, onLogin }) {
  const [code, setCode] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const go = (e) => {
    e.preventDefault()
    const x = S.employees.find((m) => m.code.toLowerCase() === code.trim().toLowerCase() && m.status === 'Active')
    if (!x) return setErr('Employee code not found')
    if (pin !== String(x.phone).slice(-4)) return setErr('Wrong PIN. PIN = last 4 digits of your registered mobile number')
    onLogin(x.id)
  }
  return (
    <form className="mob-card" onSubmit={go}>
      <div style={{ textAlign: 'center' }}><Logo h={46} style={{ margin: '0 auto 8px' }} /><h2>Attendance · Sign in</h2><p className="mob-sub">Use your employee code and PIN</p></div>
      <label>Employee code</label><input className="mob-in" autoCapitalize="characters" placeholder="e.g. SOE-104" value={code} onChange={(e) => setCode(e.target.value)} />
      <label>PIN</label><input className="mob-in" inputMode="numeric" maxLength={4} type="password" placeholder="Last 4 digits of mobile" value={pin} onChange={(e) => setPin(e.target.value)} />
      {err && <div className="mob-err">{err}</div>}
      <button className="mob-btn" type="submit">Sign in</button>
      <p className="mob-sub" style={{ marginTop: 14 }}>Demo: codes {S.employees.filter((e) => e.status === 'Active').slice(2, 5).map((e) => `${e.code} (PIN ${String(e.phone).slice(-4)})`).join(', ')}</p>
    </form>
  )
}

function Home({ me, S, set, toast }) {
  const sites = S.sites.filter((s) => s.id === me.siteId || s.mode === 'Onsite')
  const [siteId, setSiteId] = useState(me.siteId)
  const st = S.sites.find((s) => s.id === siteId)
  const [mode, setMode] = useState('demo') // demo = simulator, gps = real location
  const [dist, setDist] = useState(8)
  const [gps, setGps] = useState(null)
  const [busy, setBusy] = useState(false)
  const sim = useMemo(() => ({ lat: st.lat + dist / 111320, lng: st.lng }), [dist, st])
  const pos = mode === 'gps' && gps ? gps : sim
  const d = Math.round(haversine(pos.lat, pos.lng, st.lat, st.lng) * 10) / 10
  const inside = d <= st.radius
  const todayRows = S.attendance.filter((a) => a.empId === me.id && a.date === TODAY).sort((a, b) => a.inTime.localeCompare(b.inTime))
  const open = todayRows.find((r) => !r.outTime)
  const dm = dayMap(todayRows)[TODAY]
  const lv = S.leaves.find((l) => l.empId === me.id && l.status === 'Approved' && l.from <= TODAY && l.to >= TODAY && !l.half)
  const off = isSunday(TODAY) || isHoliday(S, TODAY)

  const locate = () => {
    if (!navigator.geolocation) return toast('GPS not available on this device', 'err')
    setBusy(true)
    navigator.geolocation.getCurrentPosition((p) => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude }); setMode('gps'); setBusy(false); toast('Location captured') }, () => { setBusy(false); toast('Location permission denied. Using demo mode', 'err') }, { enableHighAccuracy: true, timeout: 10000 })
  }
  const punch = () => {
    if (lv) return toast(`You are on approved ${lv.type} today`, 'err')
    if (!inside) return toast(`You are ${d} m away. Move within ${st.radius} m of ${st.name}`, 'err')
    const t = nowHM(); const loc = { lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6) }
    if (open) { set('attendance', (a) => a.map((r) => (r.id === open.id ? { ...r, outTime: t, outDistance: d, outLoc: loc } : r))); toast(`Checked OUT at ${t}`) }
    else { set('attendance', (a) => [...a, { id: uid('A'), empId: me.id, date: TODAY, inTime: t, outTime: null, siteId: st.id, distance: d, mode: 'Mobile', via: 'PWA', loc, deputed: me.siteId !== st.id }]); toast(`Checked IN at ${t}`) }
  }
  const last = [...new Set(S.attendance.filter((a) => a.empId === me.id).map((a) => a.date))].sort().reverse().slice(0, 7)
  const dmap = dayMap(S.attendance.filter((a) => a.empId === me.id))

  return (
    <>
      <div className="mob-card mob-hello">
        <div><small>Welcome</small><h2>{me.name}</h2><small>{me.designation} · {me.code}</small></div>
        <div style={{ textAlign: 'right' }}><b>{fmtDate(TODAY)}</b><br /><small>{NOW_TIME}</small></div>
      </div>
      <div className="mob-card">
        <label><MapPin size={13} /> Site</label>
        <select className="mob-in" value={siteId} onChange={(e) => { setSiteId(e.target.value); setGps(null); setMode('demo') }}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}{s.id !== me.siteId ? ' (deputation)' : ''}</option>)}</select>
        <div className={`mob-fence ${inside ? 'in' : 'out'}`}>{inside ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />}<div><b>{inside ? 'Inside site' : 'Outside site'}</b><small>{d} m from {st.name} · fence {st.radius} m</small></div></div>
        {mode === 'demo' && <><label style={{ marginTop: 10 }}>Demo distance from site: <b>{dist} m</b></label><input type="range" min="0" max="60" value={dist} onChange={(e) => setDist(+e.target.value)} style={{ width: '100%' }} /></>}
        <button className={`mob-punch ${open ? 'out' : 'in'}`} disabled={!inside || !!lv} onClick={punch}>{open ? <LogOut size={30} /> : <LogIn size={30} />}<span>{open ? 'CHECK OUT' : 'CHECK IN'}</span></button>
        <div className="mob-sub" style={{ textAlign: 'center' }}>{dm ? <>Today: <b>{todayRows.length}</b> entr{todayRows.length > 1 ? 'ies' : 'y'} · <b>{fmtHours(dm.hours)}</b> worked</> : 'No check-in yet today'}</div>
        <button className="mob-ghost" onClick={mode === 'gps' ? () => setMode('demo') : locate} disabled={busy}><LocateFixed size={14} /> {mode === 'gps' ? 'Switch to demo location' : busy ? 'Locating…' : 'Use my real GPS location'}</button>
        {lv && <div className="mob-err">You are on {lv.type} today; check-in is disabled.</div>}
        {off && !lv && <div className="mob-err" style={{ background: '#fff4de', color: '#8a5d0c' }}>Weekly off / holiday. Work today should be claimed as overtime.</div>}
      </div>
      <div className="mob-card">
        <h3><CalendarDays size={15} /> Today</h3>
        {todayRows.length === 0 && <p className="mob-sub">No entries yet</p>}
        {todayRows.map((r) => <div className="mob-row" key={r.id}><b>{r.inTime} → {r.outTime || 'working…'}</b><small>{r.distance} m · {r.via === 'PWA' ? 'mobile app' : r.mode || 'mobile'}</small></div>)}
        <h3 style={{ marginTop: 16 }}>Last 7 days</h3>
        {last.map((ds) => { const m = dmap[ds]; const late = toMin(m.firstIn) > toMin(S.company.lateAfter); return <div className="mob-row" key={ds}><b>{fmtDate(ds)}</b><small>{m.firstIn} → {m.lastOut || '…'} · {fmtHours(m.hours)}{late ? ' · late' : ''}</small></div> })}
      </div>
    </>
  )
}
