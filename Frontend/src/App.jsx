import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import AdminDashboard from './pages/AdminDashboard';
import AssignmentsPage from './pages/AssignmentsPage';
import DeliveryRunsPage from './pages/DeliveryRunsPage';
import CouriersPage from './pages/CouriersPage';
import FailedPackagesPage from './pages/FailedPackagesPage';
import HistoryPage from './pages/HistoryPage';
import LoginPage from './pages/LoginPage';
import CourierPortal from './pages/CourierPortal';
import TrackingPage from './pages/TrackingPage';
import PackagesPage from './pages/PackagesPage';
import ShopsPage from './pages/ShopsPage';

const PAGE_TITLES = {
  '/login': 'Sign In',
  '/track': 'Track a Package',
  '/courier': 'Courier Portal',
  '/courier/portal': 'Courier Portal',
  '/admin': 'Dashboard',
  '/admin/couriers': 'Couriers',
  '/admin/shops': 'Shops',
  '/admin/packages': 'Packages',
  '/admin/assignments': 'Courier Assignments',
  '/admin/runs': 'Delivery Runs',
  '/admin/failed': 'Failed Deliveries',
  '/admin/history': 'Delivery History',
};

function PageTitle() {
  const { pathname } = useLocation(); 

  useEffect(() => {
    const pageTitle = PAGE_TITLES[pathname] || 'Page Not Found';
    document.title = `${pageTitle} | Delivery Ops`;
  }, [pathname]);

  return null;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <PageTitle />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/track" element={<TrackingPage />} />
          <Route
            path="/courier"
            element={
              <ProtectedRoute allowedRoles={['DELIVERY']}>
                <CourierPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/courier/portal"
            element={
              <ProtectedRoute allowedRoles={['DELIVERY']}>
                <Navigate to="/courier" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/couriers"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <CouriersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/shops"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <ShopsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/packages"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <PackagesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/assignments"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AssignmentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/runs"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <DeliveryRunsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/failed"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <FailedPackagesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/history"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <HistoryPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
