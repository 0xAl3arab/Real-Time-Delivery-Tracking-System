import BrandMark from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';

export default function AdminDashboard() {
  const { user, logout } = useAuth();

  return (
    <div className="app-shell">
      <header className="navbar">
        <div className="navbar-inner">
          <div className="navbar-brand">
            <BrandMark size={28} />
            <span className="navbar-title">Delivery Ops</span>
          </div>

          <div className="navbar-actions">
            <div className="user-chip">
              <span className="user-chip-name">{user.name}</span>
              <span className="role-tag">{user.role}</span>
            </div>
            <button type="button" className="btn-outline" onClick={logout}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        <section className="page-header">
          <h1>Welcome, {user.name}</h1>
          <p className="page-subtitle">
            You are signed in to the administration portal.
          </p>
        </section>

        <section className="info-card">
          <div className="info-card-header">
            <h2>Account Details</h2>
            <span className="status-pill">Active</span>
          </div>

          <dl className="details-list">
            <div className="details-row">
              <dt>Full name</dt>
              <dd>{user.name}</dd>
            </div>
            <div className="details-row">
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div className="details-row">
              <dt>Role</dt>
              <dd>{user.role}</dd>
            </div>
          </dl>
        </section>
      </main>
    </div>
  );
}
