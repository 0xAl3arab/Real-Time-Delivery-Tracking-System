import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';

export default function AdminLayout({ title, subtitle, children }) {
  const { user, logout } = useAuth();

  return (
    <div className="admin-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <BrandMark size={26} />
          <span>Delivery Ops</span>
        </div>

        <nav className="sidebar-nav">
          <NavLink to="/admin" end className="nav-link">
            Overview
          </NavLink>
          <NavLink to="/admin/couriers" className="nav-link">
            Couriers
          </NavLink>
          <NavLink to="/admin/shops" className="nav-link">
            Shops
          </NavLink>
          <NavLink to="/admin/packages" className="nav-link">
            Packages
          </NavLink>
          <NavLink to="/admin/assignments" className="nav-link">
            Assignments
          </NavLink>
          <NavLink to="/admin/runs" className="nav-link">
            Delivery Runs
          </NavLink>
          <NavLink to="/admin/failed" className="nav-link">
            Failed Deliveries
          </NavLink>
          <NavLink to="/admin/history" className="nav-link">
            Delivery History
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="sidebar-user-name">{user?.name}</span>
            <span className="sidebar-user-email">{user?.email}</span>
          </div>
          <button type="button" className="btn-outline btn-full" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="main-area">
        <div className="page-container">
          <header className="page-header">
            <h1>{title}</h1>
            {subtitle && <p className="page-subtitle">{subtitle}</p>}
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}
