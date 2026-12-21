import { createServer } from 'vite'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
// Run:  node tests/render-smoke.mjs   — server-renders every route (and each role) to catch runtime errors.

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { StoreProvider } = await vite.ssrLoadModule('/src/store.jsx')
const Layout = (await vite.ssrLoadModule('/src/Layout.jsx')).default
const mods = {
  Dashboard: (await vite.ssrLoadModule('/src/pages/Dashboard.jsx')).default,
  ImDashboard: (await vite.ssrLoadModule('/src/pages/im/ImDashboard.jsx')).default,
  ItemList: (await vite.ssrLoadModule('/src/pages/im/ItemList.jsx')).default,
  ItemForm: (await vite.ssrLoadModule('/src/pages/im/ItemForm.jsx')).default,
  ItemView: (await vite.ssrLoadModule('/src/pages/im/ItemView.jsx')).default,
  ...(await vite.ssrLoadModule('/src/pages/im/Masters.jsx')),
  ...(await vite.ssrLoadModule('/src/pages/im/ImPages.jsx')),
  StockFlow: (await vite.ssrLoadModule('/src/pages/stock/StockFlow.jsx')).default,
  ...(await vite.ssrLoadModule('/src/pages/stock/StockIn.jsx')),
  ...(await vite.ssrLoadModule('/src/pages/stock/StockOut.jsx')),
}
const { roleNames } = await vite.ssrLoadModule('/src/im/perm.js')

const routes = [
  ['/', 'Dashboard', 'Executive'], ['/', 'Dashboard', 'HRM'], ['/', 'Dashboard', 'Inventory'], ['/im', 'ImDashboard'], ['/im/items', 'ItemList'], ['/im/items/new', 'ItemForm'], ['/im/items/MI001', 'ItemView'], ['/im/items/MI001/edit', 'ItemForm'], ['/im/items/MI017/edit', 'ItemForm'],
  ['/im/categories', 'ItemCategories'], ['/im/types', 'ItemTypes'], ['/im/services', 'ServiceMaster'], ['/im/uom', 'UomMaster'], ['/im/brands', 'BrandMaster'], ['/im/manufacturers', 'ManufacturerMaster'],
  ['/stock', 'StockFlow'], ['/stock/inward', 'StockInward'], ['/stock/inspection', 'QualityInspection'], ['/stock/overview', 'StockOverview'], ['/stock/batches', 'BatchManagement'], ['/stock/issue', 'MaterialIssue'], ['/stock/return', 'MaterialReturn'], ['/stock/consumption', 'MaterialConsumption'], ['/stock/wastage', 'WastageDamage'], ['/stock/transfer', 'StockTransfer'], ['/stock/adjustment', 'StockAdjustment'], ['/stock/ledger', 'StockLedger'],
  ['/im/suppliers', 'SupplierMapping'], ['/im/specs', 'TechSpecs'], ['/im/documents', 'ItemDocuments'], ['/im/approval', 'ItemApproval'],
]
let fail = 0
for (const role of roleNames) {
  for (const [url, name, deptOv] of routes) {
    const Comp = mods[name]
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify({ role, dept: deptOv || 'HRM' }), setItem() {}, removeItem() {} } })
    const pattern = url.includes('/MI') ? (url.endsWith('/edit') ? '/im/items/:id/edit' : '/im/items/:id') : url
    try {
      const html = renderToString(React.createElement(StoreProvider, null, React.createElement(MemoryRouter, { initialEntries: [url] },
        React.createElement(Routes, null, React.createElement(Route, { element: React.createElement(Layout) }, React.createElement(Route, { path: pattern, element: React.createElement(Comp) }))))))
      if (!html.includes('class="page"')) throw new Error('page did not render')
      if (!html.includes(role)) throw new Error('role not applied')
    } catch (e) { fail++; console.error(`FAIL [${role}] ${url}:`, e.message.split('\n')[0]) }
  }
}
console.log(fail ? `${fail} render failures` : `render smoke OK: ${routes.length} routes x ${roleNames.length} roles`)
await vite.close()
process.exit(fail ? 1 : 0)
