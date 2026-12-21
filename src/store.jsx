import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import company from './data/company.json'
import sites from './data/sites.json'
import costCentres from './data/costCentres.json'
import employees from './data/employees.json'
import attendance from './data/attendance.json'
import leaves from './data/leaves.json'
import overtime from './data/overtime.json'
import holidays from './data/holidays.json'
import performance from './data/performance.json'
import checklist from './data/checklist.json'
import vendors from './data/vendors.json'
import expenses from './data/expenses.json'
import regularisations from './data/regularisations.json'
import lateRequests from './data/lateRequests.json'

import im_itemTypes from './data/im_itemTypes.json'
import im_categories from './data/im_categories.json'
import im_subcategories from './data/im_subcategories.json'
import im_services from './data/im_services.json'
import im_uoms from './data/im_uoms.json'
import im_brands from './data/im_brands.json'
import im_manufacturers from './data/im_manufacturers.json'
import im_warehouses from './data/im_warehouses.json'
import im_attrDefs from './data/im_attrDefs.json'
import im_items from './data/im_items.json'
import im_itemServices from './data/im_itemServices.json'
import im_itemUomConv from './data/im_itemUomConv.json'
import im_itemSuppliers from './data/im_itemSuppliers.json'
import im_itemSpecs from './data/im_itemSpecs.json'
import im_itemDocs from './data/im_itemDocs.json'
import im_itemHistory from './data/im_itemHistory.json'
import im_itemStock from './data/im_itemStock.json'
import im_itemTxns from './data/im_itemTxns.json'
import im_itemSeq from './data/im_itemSeq.json'
import im_audit from './data/im_audit.json'

import st_grns from './data/st_grns.json'
import st_qcRecords from './data/st_qcRecords.json'
import st_matIssues from './data/st_matIssues.json'
import st_matReturns from './data/st_matReturns.json'
import st_consumptions from './data/st_consumptions.json'
import st_wastages from './data/st_wastages.json'
import st_transfers from './data/st_transfers.json'
import st_adjustments from './data/st_adjustments.json'
import st_stockLedger from './data/st_stockLedger.json'

// JSON files in src/data are the seed "database". Changes are persisted in localStorage.
const expenseCategories = ['Travel', 'Fuel', 'Food & Refreshments', 'Repair & Maintenance', 'Tools & Hardware', 'Labour Payment', 'Miscellaneous']
const imSeed = { itemTypes: im_itemTypes, categories: im_categories, subcategories: im_subcategories, services: im_services, uoms: im_uoms, brands: im_brands, manufacturers: im_manufacturers, warehouses: im_warehouses, attrDefs: im_attrDefs, mItems: im_items, itemServices: im_itemServices, itemUomConv: im_itemUomConv, itemSuppliers: im_itemSuppliers, itemSpecs: im_itemSpecs, itemDocs: im_itemDocs, itemHistory: im_itemHistory, itemStock: im_itemStock, itemTxns: im_itemTxns, itemSeq: im_itemSeq, audit: im_audit }
const stSeed = { grns: st_grns, qcRecords: st_qcRecords, matIssues: st_matIssues, matReturns: st_matReturns, consumptions: st_consumptions, wastages: st_wastages, transfers: st_transfers, adjustments: st_adjustments, stockLedger: st_stockLedger }
const seed = { role: 'Inventory Admin', dept: 'Executive', ...imSeed, ...stSeed, expenseCategories, company, sites, costCentres, employees, attendance, leaves, overtime, holidays, performance, checklist, vendors, expenses, regularisations, lateRequests }
const LS = 'stepon-demo-db-v4'
const Ctx = createContext(null)

export function StoreProvider({ children }) {
  const [S, setS] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LS))
      if (saved) return { ...seed, ...saved, company: seed.company }
    } catch { /* ignore */ }
    return seed
  })
  const [toasts, setToasts] = useState([])

  useEffect(() => {
    try { localStorage.setItem(LS, JSON.stringify(S)) } catch { /* quota */ }
  }, [S])

  const set = useCallback((key, v) => setS((s) => ({ ...s, [key]: typeof v === 'function' ? v(s[key]) : v })), [])
  // atomic multi-table update (acts like a DB transaction): fn(state) -> partial state
  const commit = useCallback((fn) => setS((s) => ({ ...s, ...fn(s) })), [])
  const toast = useCallback((msg, type = 'ok') => {
    const id = Math.random()
    setToasts((t) => [...t, { id, msg, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])
  // another window (e.g. the installed mobile attendance app) changed the data: pick it up live
  useEffect(() => {
    const on = (e) => {
      if (e.key !== LS || !e.newValue) return
      try {
        const next = { ...seed, ...JSON.parse(e.newValue), company: seed.company }
        setS((prev) => {
          const seen = new Set(prev.attendance.map((a) => a.id))
          const fresh = next.attendance.filter((a) => !seen.has(a.id) && a.via === 'PWA')
          const closed = next.attendance.filter((a) => a.via === 'PWA' && a.outTime && prev.attendance.find((p) => p.id === a.id && !p.outTime))
          const nm = (id) => next.employees.find((x) => x.id === id)?.name
          fresh.forEach((a) => toast(`${nm(a.empId)} checked IN at ${a.inTime} (mobile app)`))
          ;[['leaves', 'leave'], ['overtime', 'overtime'], ['lateRequests', 'late / permission']].forEach(([k, label]) => { const old = new Set((prev[k] || []).map((x) => x.id)); (next[k] || []).filter((x) => !old.has(x.id) && x.via === 'PWA').forEach((x) => toast(`${nm(x.empId)} applied for ${label} (mobile app)`)) })
          closed.forEach((a) => toast(`${nm(a.empId)} checked OUT at ${a.outTime} (mobile app)`))
          return next
        })
      } catch { /* ignore */ }
    }
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [toast])

  const reset = () => { localStorage.removeItem(LS); setS(seed); toast('Demo data reset to JSON seed') }
  const emp = (id) => S.employees.find((e) => e.id === id)
  const site = (id) => S.sites.find((e) => e.id === id)
  const cc = (id) => S.costCentres.find((e) => e.id === id)
  const vendor = (id) => S.vendors.find((e) => e.id === id)

  return (
    <Ctx.Provider value={{ S, set, commit, toast, toasts, reset, emp, site, cc, vendor }}>{children}</Ctx.Provider>
  )
}
export const useStore = () => useContext(Ctx)
