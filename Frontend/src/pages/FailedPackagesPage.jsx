import { useEffect, useState } from 'react';
import { getCouriers } from '../api/couriersApi';
import {
  getFailedPackages,
  getPackageHistory,
  retryPackage,
  returnPackage,
} from '../api/packagesApi';
import { getShops } from '../api/shopsApi';
import AdminLayout from '../components/AdminLayout';
import PackageHistoryPanel from '../components/PackageHistoryPanel';

export default function FailedPackagesPage() {
  const [packages, setPackages] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [shops, setShops] = useState([]);
  const [couriers, setCouriers] = useState([]);

  const [shopFilter, setShopFilter] = useState('');
  const [courierFilter, setCourierFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [page, setPage] = useState(1);

  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadReferenceData() {
    try {
      const [shopsData, couriersData] = await Promise.all([
        getShops({ limit: 100 }),
        getCouriers(),
      ]);
      setShops(shopsData.shops);
      setCouriers(couriersData.couriers);
    } catch {
      // Action errors appear in main alert
    }
  }

  async function loadFailed(targetPage = page) {
    try {
      setLoading(true);
      setError('');
      const data = await getFailedPackages({
        shopId: shopFilter || undefined,
        courierId: courierFilter || undefined,
        city: cityFilter.trim() || undefined,
        page: targetPage,
        limit: 10,
      });
      setPackages(data.packages);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReferenceData();
  }, []);

  useEffect(() => {
    loadFailed(page);
  }, [shopFilter, courierFilter, page]);

  async function handleRetry(pkg) {
    setError('');
    setMessage('');
    try {
      await retryPackage(pkg.id);
      setMessage(`Package ${pkg.trackingNumber} returned to RECEIVED for retry.`);
      await loadFailed(page);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReturn(pkg) {
    if (!window.confirm(`Mark ${pkg.trackingNumber} as RETURNED to shop?`)) {
      return;
    }
    setError('');
    setMessage('');
    try {
      await returnPackage(pkg.id);
      setMessage(`Package ${pkg.trackingNumber} marked as RETURNED.`);
      await loadFailed(page);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleViewHistory(pkg) {
    setError('');
    try {
      const data = await getPackageHistory(pkg.id);
      setHistory(data);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AdminLayout
      title="Failed Deliveries"
      subtitle="Review failed delivery attempts and decide whether to retry or return to the shop."
    >
      {error && <div className="alert-error">{error}</div>}
      {message && <div className="alert-success">{message}</div>}

      <PackageHistoryPanel history={history} onClose={() => setHistory(null)} />

      <section className="panel">
        <div className="panel-header">
          <h2>Failed Packages ({pagination.total})</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              loadFailed(1);
            }}
            className="filter-bar"
          >
            <input
              type="text"
              placeholder="City..."
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
            />
            <select
              value={shopFilter}
              onChange={(e) => {
                setShopFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All shops</option>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
            <select
              value={courierFilter}
              onChange={(e) => {
                setCourierFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All couriers</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="submit" className="btn-sm btn-outline">
              Apply
            </button>
          </form>
        </div>

        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading failed packages...</p>
          ) : packages.length === 0 ? (
            <p className="empty-state">No failed packages found.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Tracking #</th>
                  <th>Shop</th>
                  <th>Courier</th>
                  <th>Attempts</th>
                  <th>Latest Reason</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {packages.map((pkg) => (
                  <tr key={pkg.id}>
                    <td className="mono">{pkg.trackingNumber}</td>
                    <td>{pkg.shop?.name || '—'}</td>
                    <td>{pkg.courier?.name || '—'}</td>
                    <td>{pkg.attemptCount}</td>
                    <td>{pkg.latestFailureReason || 'No reason provided'}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn-sm btn-outline"
                          onClick={() => handleViewHistory(pkg)}
                        >
                          History
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-primary"
                          onClick={() => handleRetry(pkg)}
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-danger-outline"
                          onClick={() => handleReturn(pkg)}
                        >
                          Return to Shop
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="pagination-bar">
          <span className="pagination-info">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="row-actions">
            <button
              type="button"
              className="btn-sm btn-outline"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn-sm btn-outline"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </AdminLayout>
  );
}
