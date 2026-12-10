import { useEffect, useState } from 'react';
import {
  assignPackages,
  getCourierPackages,
  getUnassignedPackages,
  reassignPackages,
  unassignPackages,
} from '../api/assignmentsApi';
import { getCouriers } from '../api/couriersApi';
import { getShops } from '../api/shopsApi';
import AdminLayout from '../components/AdminLayout';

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

  const [inspectCourierId, setInspectCourierId] = useState('');
  const [inspectStatus, setInspectStatus] = useState('ASSIGNED');
  const [courierPackages, setCourierPackages] = useState([]);
  const [selectedAssignedIds, setSelectedAssignedIds] = useState([]);
  const [reassignCourierId, setReassignCourierId] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadReferenceData() {
    try {
      const [shopsData, couriersData] = await Promise.all([
        getShops({ limit: 100 }),
        getCouriers(true),
      ]);
      setShops(shopsData.shops);
      setCouriers(couriersData.couriers);
    } catch {
      // Action errors appear in main alert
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

  async function loadCourierPackages(courierId = inspectCourierId, status = inspectStatus) {
    if (!courierId) {
      setCourierPackages([]);
      return;
    }
    try {
      setError('');
      const data = await getCourierPackages(courierId, status || undefined);
      setCourierPackages(data.packages);
      setSelectedAssignedIds([]);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadReferenceData();
  }, []);

  useEffect(() => {
    loadUnassigned(page);
  }, [shopFilter, page]);

  useEffect(() => {
    loadCourierPackages(inspectCourierId, inspectStatus);
  }, [inspectCourierId, inspectStatus]);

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
      setMessage(`Assigned ${data.packages.length} package(s) to courier.`);
      await loadUnassigned(page);
      if (inspectCourierId === targetCourierId) {
        await loadCourierPackages(inspectCourierId, inspectStatus);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUnassign() {
    if (selectedAssignedIds.length === 0) return;
    setError('');
    setMessage('');

    try {
      const data = await unassignPackages(selectedAssignedIds);
      setMessage(`Unassigned ${data.packages.length} package(s) back to RECEIVED.`);
      await loadUnassigned(page);
      await loadCourierPackages(inspectCourierId, inspectStatus);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReassign() {
    if (!reassignCourierId || selectedAssignedIds.length === 0) return;
    setError('');
    setMessage('');

    try {
      const data = await reassignPackages(
        Number(reassignCourierId),
        selectedAssignedIds
      );
      setMessage(`Reassigned ${data.packages.length} package(s).`);
      await loadCourierPackages(inspectCourierId, inspectStatus);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AdminLayout
      title="Package Assignments"
      subtitle="Manually assign received packages to active couriers or reassign existing ones."
    >
      {error && <div className="alert-error">{error}</div>}
      {message && <div className="alert-success">{message}</div>}

      <section className="panel">
        <div className="panel-header">
          <h2>Unassigned Packages ({pagination.total})</h2>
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
              <option value="">Select active courier...</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-sm btn-primary"
              disabled={!targetCourierId || selectedIds.length === 0}
              onClick={handleAssign}
            >
              Assign Selected ({selectedIds.length})
            </button>
          </div>
        </div>

        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading unassigned packages...</p>
          ) : unassigned.length === 0 ? (
            <p className="empty-state">No unassigned packages waiting.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th></th>
                  <th>Tracking #</th>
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

      <section className="panel">
        <div className="panel-header">
          <h2>Manage Courier Assignments</h2>
          <div className="filter-bar">
            <select
              value={inspectCourierId}
              onChange={(e) => setInspectCourierId(e.target.value)}
            >
              <option value="">Select courier to inspect...</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={inspectStatus}
              onChange={(e) => setInspectStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="PICKED_UP">PICKED_UP</option>
              <option value="IN_TRANSIT">IN_TRANSIT</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="FAILED">FAILED</option>
            </select>
          </div>
        </div>

        {inspectCourierId && (
          <>
            <div className="panel-toolbar">
              <div className="filter-bar">
                <button
                  type="button"
                  className="btn-sm btn-outline"
                  disabled={selectedAssignedIds.length === 0}
                  onClick={handleUnassign}
                >
                  Unassign Selected ({selectedAssignedIds.length})
                </button>
                <select
                  value={reassignCourierId}
                  onChange={(e) => setReassignCourierId(e.target.value)}
                >
                  <option value="">Reassign to courier...</option>
                  {couriers
                    .filter((c) => String(c.id) !== inspectCourierId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn-sm btn-primary"
                  disabled={!reassignCourierId || selectedAssignedIds.length === 0}
                  onClick={handleReassign}
                >
                  Reassign Selected
                </button>
              </div>
            </div>

            <div className="table-wrap">
              {courierPackages.length === 0 ? (
                <p className="empty-state">No packages for this filter.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th></th>
                      <th>Tracking #</th>
                      <th>Customer</th>
                      <th>City</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {courierPackages.map((pkg) => (
                      <tr key={pkg.id}>
                        <td>
                          <input
                            type="checkbox"
                            className="checkbox"
                            disabled={pkg.status !== 'ASSIGNED'}
                            checked={selectedAssignedIds.includes(pkg.id)}
                            onChange={() =>
                              toggleId(
                                pkg.id,
                                selectedAssignedIds,
                                setSelectedAssignedIds
                              )
                            }
                          />
                        </td>
                        <td className="mono">{pkg.trackingNumber}</td>
                        <td>{pkg.customerName}</td>
                        <td>{pkg.city}</td>
                        <td>
                          <span className="badge badge-neutral">{pkg.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </section>
    </AdminLayout>
  );
}
