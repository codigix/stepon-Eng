import { useEffect, useState } from 'react'
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Users, Fingerprint, CalendarClock, Wallet, TrendingUp, Boxes, PackagePlus, FileOutput,
  ClipboardList, Receipt, Workflow, ClipboardCheck, Hammer, Trash2, ArrowLeftRight, SlidersHorizontal, BookOpen, Gauge, Package, Layers, Tags, Wrench, Ruler, BadgeCheck, Factory, Truck, FlaskConical, Files, ShieldCheck, Menu, Bell, Download, Smartphone, Search, HardHat, RotateCcw, CheckCircle2, AlertCircle,
} from 'lucide-react'
import { useStore } from './store'
import { Avatar, SelectBox } from './ui'
import { roleNames, userOf } from './im/perm'
import { useInstall } from './pwa'
import { Logo } from './Logo'
import { Modal } from './ui'

const nav = [
  ['Overview', [['/', 'Executive Dashboard', LayoutDashboard]], 'Executive'],
  ['Quick access', [['/payroll', 'Salary & Payslips', Wallet], ['/performance', 'Weekly Performance', TrendingUp], ['/expenses', 'Onsite Expenses', Receipt], ['/stock/overview', 'Stock Overview', Boxes], ['/stock/inspection', 'Quality Inspection', ClipboardCheck]], 'Executive'],
  ['Overview', [['/', 'HRM Dashboard', LayoutDashboard]], 'HRM'],
  ['Overview', [['/', 'Inventory Dashboard', LayoutDashboard]], 'Inventory'],
  ['Attendance & Salary', [
    ['/employees', 'Employees', Users],
    ['/attendance', 'Attendance (Mobile)', Fingerprint],
    ['/leave', 'Leave / OT / Late', CalendarClock],
    ['/payroll', 'Salary & Payslips', Wallet],
  ], 'HRM'],
  ['Performance', [['/performance', 'Weekly Performance', TrendingUp]], 'HRM'],
  ['Inventory Management', [
    ['/im', 'Dashboard', Gauge],
    ['/im/items', 'Item Master', Package],
    ['/im/categories', 'Item Categories', Layers],
    ['/im/types', 'Item Types', Tags],
    ['/im/services', 'Service Master', Wrench],
    ['/im/uom', 'UOM Master', Ruler],
    ['/im/brands', 'Brand Master', BadgeCheck],
    ['/im/manufacturers', 'Manufacturer Master', Factory],
    ['/im/suppliers', 'Supplier Mapping', Truck],
    ['/im/specs', 'Technical Specifications', FlaskConical],
    ['/im/documents', 'Item Documents', Files],
    ['/im/approval', 'Item Approval', ShieldCheck],
  ], 'Inventory'],
  ['Stock Operations', [
    ['/stock', 'Stock Dashboard', Workflow],
    ['/stock/inward', 'Stock Inward', PackagePlus],
    ['/stock/inspection', 'Quality Inspection', ClipboardCheck],
    ['/stock/overview', 'Stock Overview', Boxes],
    ['/stock/batches', 'Batch Management', Layers],
    ['/stock/issue', 'Material Issue', FileOutput],
    ['/stock/return', 'Material Return', RotateCcw],
    ['/stock/consumption', 'Material Consumption', Hammer],
    ['/stock/wastage', 'Wastage / Damage', Trash2],
    ['/stock/transfer', 'Stock Transfer', ArrowLeftRight],
    ['/stock/adjustment', 'Stock Adjustment', SlidersHorizontal],
    ['/stock/ledger', 'Stock Ledger', BookOpen],
  ], 'Inventory'],
  ['Site Operations', [['/expenses', 'Onsite Expenses', Receipt]], 'HRM'],
]

export default function Layout() {
  const [open, setOpen] = useState(false)
  const { S, set, reset, toasts } = useStore()
  const inst = useInstall()
  const [appOpen, setAppOpen] = useState(false)
  const loc = useLocation()
  const navigate = useNavigate()
  const routeDept = /^\/(im|stock)/.test(loc.pathname) ? 'Inventory' : loc.pathname === '/' ? null : loc.pathname === '/payroll' || loc.pathname === '/performance' || loc.pathname === '/expenses' ? S.dept === 'Executive' ? 'Executive' : 'HRM' : 'HRM'
  const dept = routeDept || S.dept || 'HRM'
  useEffect(() => { if (routeDept && S.dept !== routeDept) set('dept', routeDept) /* eslint-disable-next-line */ }, [routeDept])
  const pickDept = (d) => { set('dept', d); navigate('/') }
  const pending = S.leaves.filter((l) => l.status === 'Pending').length + S.overtime.filter((l) => l.status === 'Pending').length + S.expenses.filter((l) => l.status === 'Pending').length
  const pendX = S.expenses.filter((l) => l.status === 'Pending').length

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <div className="brand">
          <div><Logo h={34} /><small style={{ display: 'block', marginTop: 3 }}>{dept === 'HRM' ? 'HRM & Payroll' : dept === 'Executive' ? 'Owner view' : 'Inventory & Stores'}</small></div>
        </div>
        <nav className="nav">
          {nav.filter((n) => n[2] === dept).map(([g, links]) => (
            <div key={g + dept}>
              <div className="nav-title">{g}</div>
              {links.map(([to, label, Icon]) => (
                <NavLink key={to} to={to} end={to === '/' || to === '/inventory' || to === '/im'}>
                  <Icon size={18} /> {label}
                  {to === '/expenses' && pendX > 0 && <span className="badge-n">{pendX}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <div className="me">
            <Avatar name={userOf(S.role)} size="sm" />
            <div><b>{userOf(S.role)}</b><small>{S.role}</small></div>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(!open)}><Menu size={18} /></button>
          <div className="dept-switch">{[['Executive', Gauge], ['HRM', Users], ['Inventory', Boxes]].map(([d, Ic]) => <button key={d} className={dept === d ? 'on' : ''} onClick={() => pickDept(d)}><Ic size={15} /> {d}</button>)}</div>
          <div className="spacer" />
          <div className="search"><Search size={15} /><input placeholder="Search employees, items, bills…" /></div>
          {!inst.installed && <button className="btn sm primary" onClick={() => setAppOpen(true)} title="Mobile attendance app"><Download size={14} /> <span className="tb-lbl">Get app</span></button>}
          <button className="btn sm" onClick={reset} title="Reset JSON data"><RotateCcw size={14} /> <span className="tb-lbl">Reset demo</span></button>
          <Link to="/leave" className="icon-btn" title="Pending approvals"><Bell size={17} />{pending > 0 && <span className="dot">{pending}</span>}</Link>
          <div className="user-chip"><SelectBox style={{ width: 175 }} value={S.role} onChange={(v) => set('role', v)} noun="role" options={roleNames.map((r) => ({ value: r, label: r, sub: userOf(r) }))} /><Avatar name={userOf(S.role)} /></div>
        </header>
        <Outlet />
      </div>

      {appOpen && (
        <Modal title="StepOn Engineers Attendance app (PWA)" onClose={() => setAppOpen(false)} footer={<><button className="btn" onClick={() => setAppOpen(false)}>Close</button><a className="btn" href="/m/" target="_blank" rel="noreferrer"><Smartphone size={14} /> Open app</a>{inst.canPrompt && <button className="btn primary" onClick={async () => { await inst.install(); setAppOpen(false) }}><Download size={14} /> Install now</button>}</>}>
          <p>A lightweight app for <b>attendance only</b>: employees sign in with their code and check in / check out inside the site geo-fence. Every punch appears here instantly (Attendance board, monthly log, payroll).</p>
          <div className="note" style={{ margin: '10px 0' }}>Share this link with staff: <b>{window.location.origin}/m/</b></div>
          <ol style={{ paddingLeft: 18, lineHeight: 1.8 }}>
            <li><b>Android (Chrome):</b> open the link → menu ⋮ → <i>Install app</i> / <i>Add to Home screen</i>.</li>
            <li><b>iPhone (Safari):</b> open the link → Share → <i>Add to Home Screen</i>.</li>
            <li><b>Desktop (Chrome / Edge):</b> use <i>Install now</i> above or the install icon in the address bar.</li>
          </ol>
          <p className="hint">Demo sign-in: employee code (e.g. SOE-104) and PIN = last 4 digits of the registered mobile number.</p>
        </Modal>
      )}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type === 'err' ? 'err' : ''}`}>
            {t.type === 'err' ? <AlertCircle size={18} color="#f87171" /> : <CheckCircle2 size={18} color="#4ade80" />} {t.msg}
          </div>
        ))}
      </div>
    </div>
  )
}
