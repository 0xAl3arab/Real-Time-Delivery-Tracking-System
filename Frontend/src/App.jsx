import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import AdminDashboard from './pages/AdminDashboard';
import AssignmentsPage from './pages/AssignmentsPage';
import CouriersPage from './pages/CouriersPage';
import FailedPackagesPage from './pages/FailedPackagesPage';
import HistoryPage from './pages/HistoryPage';
import LoginPage from './pages/LoginPage';
import CourierDashboard from './pages/CourierDashboard';
import CourierPortal from './pages/CourierPortal';
import TrackingPage from './pages/TrackingPage';
import PackagesPage from './pages/PackagesPage';
import ShopsPage from './pages/ShopsPage';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/track" element={<TrackingPage />} />
          <Route
            path="/courier"
            element={
              <ProtectedRoute allowedRoles={['DELIVERY']}>
                <CourierDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/courier/portal"
            element={
              <ProtectedRoute allowedRoles={['DELIVERY']}>
                <CourierPortal />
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
