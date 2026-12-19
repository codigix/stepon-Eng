import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { StoreProvider } from './store'
import Layout from './Layout'
import MobileApp from './pages/MobileApp'
import Dashboard from './pages/Dashboard'
import Employees from './pages/Employees'
import Attendance from './pages/Attendance'
import Leave from './pages/Leave'
import Payroll from './pages/Payroll'
import Performance from './pages/Performance'
import StockFlow from './pages/stock/StockFlow'
import { StockInward, QualityInspection, StockOverview, BatchManagement } from './pages/stock/StockIn'
import { MaterialIssue, MaterialReturn, MaterialConsumption, WastageDamage, StockTransfer, StockAdjustment, StockLedger } from './pages/stock/StockOut'
import Expenses from './pages/Expenses'
import ImDashboard from './pages/im/ImDashboard'
import ItemList from './pages/im/ItemList'
import ItemForm from './pages/im/ItemForm'
import ItemView from './pages/im/ItemView'
import { ItemTypes, ItemCategories, ServiceMaster, UomMaster, BrandMaster, ManufacturerMaster } from './pages/im/Masters'
import { SupplierMapping, TechSpecs, ItemDocuments, ItemApproval } from './pages/im/ImPages'

export default function App() {
  return (
    <StoreProvider>
      <BrowserRouter>
        <Routes>
          <Route path="m/*" element={<MobileApp />} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="employees" element={<Employees />} />
            <Route path="attendance" element={<Attendance />} />
            <Route path="leave" element={<Leave />} />
            <Route path="payroll" element={<Payroll />} />
            <Route path="performance" element={<Performance />} />
            <Route path="stock" element={<StockFlow />} />
            <Route path="stock/inward" element={<StockInward />} />
            <Route path="stock/inspection" element={<QualityInspection />} />
            <Route path="stock/overview" element={<StockOverview />} />
            <Route path="stock/batches" element={<BatchManagement />} />
            <Route path="stock/issue" element={<MaterialIssue />} />
            <Route path="stock/return" element={<MaterialReturn />} />
            <Route path="stock/consumption" element={<MaterialConsumption />} />
            <Route path="stock/wastage" element={<WastageDamage />} />
            <Route path="stock/transfer" element={<StockTransfer />} />
            <Route path="stock/adjustment" element={<StockAdjustment />} />
            <Route path="stock/ledger" element={<StockLedger />} />
            <Route path="expenses" element={<Expenses />} />
            <Route path="im" element={<ImDashboard />} />
            <Route path="im/items" element={<ItemList />} />
            <Route path="im/items/new" element={<ItemForm />} />
            <Route path="im/items/:id" element={<ItemView />} />
            <Route path="im/items/:id/edit" element={<ItemForm />} />
            <Route path="im/categories" element={<ItemCategories />} />
            <Route path="im/types" element={<ItemTypes />} />
            <Route path="im/services" element={<ServiceMaster />} />
            <Route path="im/uom" element={<UomMaster />} />
            <Route path="im/brands" element={<BrandMaster />} />
            <Route path="im/manufacturers" element={<ManufacturerMaster />} />
            <Route path="im/suppliers" element={<SupplierMapping />} />
            <Route path="im/specs" element={<TechSpecs />} />
            <Route path="im/documents" element={<ItemDocuments />} />
            <Route path="im/approval" element={<ItemApproval />} />
            <Route path="*" element={<Dashboard />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </StoreProvider>
  )
}
