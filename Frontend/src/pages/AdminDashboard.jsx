import { useEffect, useState } from 'react';
import { getStatistics } from '../api/dashboardApi';
import AdminLayout from '../components/AdminLayout';
import { useAuth } from '../context/AuthContext';

export default function AdminDashboard() {
  const { user } = useAuth();

  const [stats, setStats] = useState(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadStats() {
    try {
      setLoading(true);
      setError('');
      const data = await getStatistics({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setStats(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStats();
  }, []);

  function handleFilter(e) {
    e.preventDefault();
    loadStats();
  }

  return (
    <AdminLayout
      title={`Welcome, ${user.name}`}
      subtitle="Operational overview and delivery statistics."
    >
      {error && <div className="alert-error">{error}</div>}

      <section className="panel">
        <div className="panel-header">
          <h2>Date Range Filter</h2>
          <form onSubmit={handleFilter} className="filter-bar">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Start date"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="End date"
            />
            <button type="submit" className="btn-sm btn-primary">
              Apply
            </button>
            {(startDate || endDate) && (
              <button
                type="button"
                className="btn-sm btn-outline"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  getStatistics({}).then(setStats).catch((err) => setError(err.message));
                }}
              >
                Clear
              </button>
            )}
          </form>
        </div>
      </section>

      {loading ? (
        <p className="empty-state">Loading statistics...</p>
      ) : stats ? (
        <>
          <div className="stats-grid">
            <div className="stat-card">
                <span className="stat-label">All Packages</span>
              <span className="stat-value">{stats.totalPackages}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Delivered Today</span>
              <span className="stat-value">{stats.deliveredToday}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Failed Today</span>
              <span className="stat-value">{stats.failedToday}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Success Rate</span>
              <span className="stat-value">
                {stats.deliverySuccessRate.successRatePercent}%
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">COD Cash Collected</span>
              <span className="stat-value">
                {Number(stats.totalCashCollected || 0).toFixed(2)}
              </span>
            </div>
          </div>

          <section className="panel">
            <div className="panel-header">
              <h2>Packages by Status</h2>
            </div>
            <div className="status-grid">
              {Object.entries(stats.totalByStatus).map(([status, count]) => (
                <div key={status} className="status-item">
                  <span className="status-item-label">{status}</span>
                  <span className="status-item-count">{count}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Deliveries &amp; Cash per Courier</h2>
            </div>
            <div className="table-wrap">
              {stats.deliveriesPerCourier.length === 0 ? (
                <p className="empty-state">
                  No completed or failed deliveries in this range.
                </p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Courier</th>
                      <th>Email</th>
                      <th>Delivered</th>
                      <th>Failed</th>
                      <th>Total</th>
                      <th>COD Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.deliveriesPerCourier.map((row) => (
                      <tr key={row.courierId}>
                        <td>{row.name}</td>
                        <td>{row.email || '—'}</td>
                        <td>{row.deliveredCount}</td>
                        <td>{row.failedCount}</td>
                        <td>{row.totalCount}</td>
                        <td className="mono">
                          {Number(row.codCollected ?? row.cashCollected ?? 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      ) : null}
    </AdminLayout>
  );
}
