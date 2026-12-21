import { useStore } from '../store'
import InvDash from './dash/InvDash'
import HrmDash from './dash/HrmDash'
import ExecDashboard from './dash/ExecDashboard'

export default function Dashboard() {
  const { S } = useStore()
  return S.dept === 'Inventory' ? <InvDash /> : S.dept === 'HRM' ? <HrmDash /> : <ExecDashboard />
}
