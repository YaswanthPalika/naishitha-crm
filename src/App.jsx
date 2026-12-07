import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Center, Loader } from '@mantine/core';
import { SIGNED_OUT_KEY, useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import Login from './pages/Login';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const WalkIn = lazy(() => import('./pages/WalkIn'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerProfile = lazy(() => import('./pages/CustomerProfile'));
const Estimates = lazy(() => import('./pages/Estimates'));
const Transactions = lazy(() => import('./pages/Transactions'));
const Leads = lazy(() => import('./pages/Leads'));
const Enquiries = lazy(() => import('./pages/Enquiries'));
const Renewals = lazy(() => import('./pages/Renewals'));
const Recovery = lazy(() => import('./pages/Recovery'));
const Funds = lazy(() => import('./pages/Funds'));
const Attendance = lazy(() => import('./pages/Attendance'));
const Mailbox = lazy(() => import('./pages/Mailbox'));
const Branches = lazy(() => import('./pages/admin/Branches'));
const Users = lazy(() => import('./pages/admin/Users'));
const Settings = lazy(() => import('./pages/admin/Settings'));
const Approvals = lazy(() => import('./pages/admin/Approvals'));
const Payments = lazy(() => import('./pages/admin/Payments'));
const Inventory = lazy(() => import('./pages/admin/Inventory'));
const Bills = lazy(() => import('./pages/admin/Bills'));
const CashRegister = lazy(() => import('./pages/admin/CashRegister'));
const Blacklist = lazy(() => import('./pages/admin/Blacklist'));
const Reports = lazy(() => import('./pages/admin/Reports'));
const AuditLog = lazy(() => import('./pages/admin/AuditLog'));
const Ornaments = lazy(() => import('./pages/admin/Ornaments'));
const Company = lazy(() => import('./pages/admin/Company'));
const PrintDocument = lazy(() => import('./pages/PrintDocument'));
const NotFound = lazy(() => import('./pages/NotFound'));

const fallback = (
  <Center h="60vh">
    <Loader />
  </Center>
);

function RequireAuth() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    // After a deliberate sign-out, don't send the next person back to the previous user's page.
    let signedOut = false;
    try {
      signedOut = sessionStorage.getItem(SIGNED_OUT_KEY) === '1';
    } catch {
      /* ignore */
    }
    return <Navigate to="/login" replace state={signedOut ? null : { from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

function RequirePermission({ perm }) {
  const { can } = useAuth();
  // Someone without access (e.g. a branch manager following an old link) just lands on their dashboard.
  if (!can(perm)) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** A transaction opened from the list: the walk-in page in view mode, fresh for each sale. */
function SaleRoute() {
  const { saleId } = useParams();
  return <WalkIn key={saleId} />;
}

export default function App() {
  return (
    <Suspense fallback={fallback}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<RequireAuth />}>
          <Route path="/print/:kind/:id" element={<PrintDocument />} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="walk-in" element={<WalkIn key="new-walk-in" />} />
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:id" element={<CustomerProfile />} />
            <Route path="estimates" element={<Estimates />} />
            <Route path="transactions" element={<Transactions />} />
            <Route path="transactions/:saleId" element={<SaleRoute />} />
            <Route path="leads" element={<Leads />} />
            <Route path="enquiries" element={<Enquiries />} />
            <Route path="renewals" element={<Renewals />} />
            <Route element={<RequirePermission perm="recovery.manage" />}>
              <Route path="recovery" element={<Recovery />} />
            </Route>
            <Route element={<RequirePermission perm="funds.manage" />}>
              <Route path="funds" element={<Funds />} />
            </Route>
            <Route path="attendance" element={<Attendance />} />
            <Route path="mailbox" element={<Mailbox />} />
            <Route element={<RequirePermission perm="branches.manage" />}>
              <Route path="admin/branches" element={<Branches />} />
              <Route path="admin/users" element={<Users />} />
              <Route path="admin/approvals" element={<Approvals />} />
              <Route path="admin/payments" element={<Payments />} />
              <Route path="settings" element={<Settings />} />
              <Route path="inventory" element={<Inventory />} />
              <Route path="bills" element={<Bills />} />
              <Route path="cash-register" element={<CashRegister />} />
              <Route path="blacklist" element={<Blacklist />} />
              <Route path="reports" element={<Reports />} />
              <Route path="audit" element={<AuditLog />} />
              <Route path="ornaments" element={<Ornaments />} />
              <Route path="company" element={<Company />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
