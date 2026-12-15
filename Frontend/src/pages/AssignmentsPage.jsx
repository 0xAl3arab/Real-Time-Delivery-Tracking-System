import { useEffect, useState } from 'react';
import {
  assignPackages,
  getCourierRuns,
  getUnassignedPackages,
} from '../api/assignmentsApi';
import { getCouriers } from '../api/couriersApi';
import { getShops } from '../api/shopsApi';
import AdminLayout from '../components/AdminLayout';
import Pagination from '../components/Pagination';

export default function AssignmentsPage() {
  const [unassigned, setUnassigned] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [shops, setShops] = useState([]);
  const [couriers, setCouriers] = useState([]);

  const [shopFilter, setShopFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState([]);
  const [targetCourierId, setTargetCourierId] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadReferenceData() {
    try {
      const [shopsData, couriersData, runsData] = await Promise.all([
        getShops({ limit: 100 }),
        getCouriers(true),
        getCourierRuns(),
      ]);
      setShops(shopsData.shops);
      const busyCourierIds = new Set(
        runsData.runs
          .filter((run) => ['PLANNED', 'ACTIVE'].includes(run.status))
          .map((run) => String(run.courierId))
      );
      setCouriers(couriersData.couriers.filter((courier) => !busyCourierIds.has(String(courier.id))));
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadUnassigned(targetPage = page) {
    try {
      setLoading(true);
      setError('');
      const data = await getUnassignedPackages({
        shopId: shopFilter || undefined,
        city: cityFilter.trim() || undefined,
        page: targetPage,
        limit: 10,
      });
      setUnassigned(data.packages);
      setPagination(data.pagination);
      setSelectedIds([]);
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
    loadUnassigned(page);
  }, [shopFilter, page]);

  function toggleId(id, list, setList) {
    setList(
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
    );
  }

  async function handleAssign() {
    if (!targetCourierId || selectedIds.length === 0) return;
    setError('');
    setMessage('');

    try {
      const data = await assignPackages(Number(targetCourierId), selectedIds);
      setMessage(`Created Run #${data.run.id} with ${data.packages.length} package(s) for ${data.run.courierName}.`);
      setTargetCourierId('');
      await loadReferenceData();
      await loadUnassigned(page);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AdminLayout
      title="Package Assignments"
      subtitle="Select a courier and a batch of packages. Assigning the batch creates its delivery run automatically."
    >
      {error && <div className="alert-error">{error}</div>}
      {message && <div className="alert-success">{message}</div>}

      <section className="panel">
        <div className="panel-header">
          <h2>Packages Ready to Assign ({pagination.total})</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              loadUnassigned(1);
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
            <button type="submit" className="btn-sm btn-outline">
              Filter
            </button>
          </form>
        </div>

        <div className="panel-toolbar">
          <div className="filter-bar">
            <select
              value={targetCourierId}
              onChange={(e) => setTargetCourierId(e.target.value)}
            >
              <option value="">Choose an available courier...</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn-sm btn-outline" onClick={loadReferenceData}>
              Refresh couriers
            </button>
            <button
              type="button"
              className="btn-sm btn-primary"
              disabled={!targetCourierId || selectedIds.length === 0}
              onClick={handleAssign}
            >
              Assign and Create Run ({selectedIds.length})
            </button>
          </div>
          <p className="helper-text">Only active couriers without a planned or active run are listed.</p>
        </div>

        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading unassigned packages...</p>
          ) : unassigned.length === 0 ? (
            <p className="empty-state">No packages are waiting to be assigned.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th></th>
                  <th>Tracking #</th>
                  <th>Status</th>
                  <th>Shop</th>
                  <th>Address</th>
                  <th>City</th>
                  <th>Weight</th>
                  <th>COD</th>
                </tr>
              </thead>
              <tbody>
                {unassigned.map((pkg) => (
                  <tr key={pkg.id}>
                    <td>
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={selectedIds.includes(pkg.id)}
                        onChange={() =>
                          toggleId(pkg.id, selectedIds, setSelectedIds)
                        }
                      />
                    </td>
                    <td className="mono">{pkg.trackingNumber}</td>
                    <td>{pkg.status === 'RETURNED' ? 'Returned to depot' : 'Received'}</td>
                    <td>{pkg.shop?.name || '—'}</td>
                    <td>{pkg.address}</td>
                    <td>{pkg.city}</td>
                    <td>{pkg.weightKg} kg</td>
                    <td>{pkg.amountToCollect}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          onPageChange={setPage}
        />
      </section>

    </AdminLayout>
  );
}
