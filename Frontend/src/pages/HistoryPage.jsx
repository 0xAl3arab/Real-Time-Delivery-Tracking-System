import { useEffect, useState } from 'react';
import { getCouriers } from '../api/couriersApi';
import { getDeliveryHistory } from '../api/dashboardApi';
import { getPackageHistory } from '../api/packagesApi';
import { getShops } from '../api/shopsApi';
import AdminLayout from '../components/AdminLayout';
import PackageHistoryPanel from '../components/PackageHistoryPanel';

export default function HistoryPage() {
  const [packages, setPackages] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [shops, setShops] = useState([]);
  const [couriers, setCouriers] = useState([]);

  const [status, setStatus] = useState('');
  const [shopId, setShopId] = useState('');
  const [courierId, setCourierId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadReferenceData() {
    try {
      const [shopsData, couriersData] = await Promise.all([
        getShops({ limit: 100 }),
        getCouriers(),
      ]);
      setShops(shopsData.shops);
      setCouriers(couriersData.couriers);
    } catch {
      // Main errors surface on history load
    }
  }

  async function loadHistory(targetPage = page) {
    try {
      setLoading(true);
      setError('');
      const data = await getDeliveryHistory({
        status: status || undefined,
        shopId: shopId || undefined,
        courierId: courierId || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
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
    loadHistory(page);
  }, [status, shopId, courierId, page]);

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
      title="Delivery History"
      subtitle="Completed, failed, and returned packages."
    >
      {error && <div className="alert-error">{error}</div>}

      <PackageHistoryPanel history={history} onClose={() => setHistory(null)} />

      <section className="panel">
        <div className="panel-header">
          <h2>History ({pagination.total})</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              loadHistory(1);
            }}
            className="filter-bar"
          >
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
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All outcomes</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="FAILED">FAILED</option>
              <option value="RETURNED">RETURNED</option>
            </select>
            <select
              value={shopId}
              onChange={(e) => {
                setShopId(e.target.value);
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
              value={courierId}
              onChange={(e) => {
                setCourierId(e.target.value);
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
            <p className="empty-state">Loading delivery history...</p>
          ) : packages.length === 0 ? (
            <p className="empty-state">No historical packages found.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Tracking #</th>
                  <th>Shop</th>
                  <th>Courier</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {packages.map((pkg) => (
                  <tr key={pkg.id}>
                    <td className="mono">{pkg.trackingNumber}</td>
                    <td>{pkg.shop?.name || '—'}</td>
                    <td>{pkg.courier?.name || '—'}</td>
                    <td>{pkg.customerName}</td>
                    <td>
                      <span
                        className={`badge ${
                          pkg.status === 'DELIVERED'
                            ? 'badge-green'
                            : pkg.status === 'FAILED'
                            ? 'badge-red'
                            : 'badge-neutral'
                        }`}
                      >
                        {pkg.status}
                      </span>
                    </td>
                    <td>{new Date(pkg.updatedAt).toLocaleDateString()}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-sm btn-outline"
                        onClick={() => handleViewHistory(pkg)}
                      >
                        Attempts
                      </button>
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
