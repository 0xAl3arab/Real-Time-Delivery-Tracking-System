import { useEffect, useState } from 'react';
import {
  assignPackages,
  cancelCourierRun,
  createCourierRun,
  getCourierPackages,
  getCourierOpenRun,
  getUnassignedPackages,
  reassignPackages,
  replaceCourierRunPackages,
  unassignPackages,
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

  const [inspectCourierId, setInspectCourierId] = useState('');
  const [inspectStatus, setInspectStatus] = useState('');
  const [courierPackages, setCourierPackages] = useState([]);
  const [openRun, setOpenRun] = useState(null);
  const [runPackageIds, setRunPackageIds] = useState([]);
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
      const [data, runData] = await Promise.all([
        getCourierPackages(courierId, status || undefined),
        getCourierOpenRun(courierId),
      ]);
      setCourierPackages(data.packages);
      setOpenRun(runData.run);
      setRunPackageIds(runData.run?.status === 'PLANNED'
        ? runData.run.packages.map((pkg) => pkg.id)
        : []);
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

  function toggleRunPackage(id) {
    setRunPackageIds((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
  }

  async function handleSaveRun() {
    if (!inspectCourierId || runPackageIds.length === 0) return;
    setError('');
    setMessage('');
    try {
      const data = openRun?.status === 'PLANNED'
        ? await replaceCourierRunPackages(openRun.id, runPackageIds)
        : await createCourierRun(Number(inspectCourierId), runPackageIds);
      setOpenRun(data.run);
      setRunPackageIds(data.run.packages.map((pkg) => pkg.id));
      setMessage(openRun?.status === 'PLANNED'
        ? 'Planned run updated.'
        : `Run #${data.run.id} planned with ${data.run.packages.length} package(s).`);
      await loadCourierPackages(inspectCourierId, inspectStatus);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancelRun() {
    if (!openRun || openRun.status !== 'PLANNED') return;
    if (!window.confirm(`Cancel planned run #${openRun.id}? Its packages will remain assigned to the courier.`)) return;
    setError('');
    setMessage('');
    try {
      await cancelCourierRun(openRun.id);
      setMessage(`Planned run #${openRun.id} cancelled. Its packages remain assigned to the courier.`);
      await loadCourierPackages(inspectCourierId, inspectStatus);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AdminLayout
      title="Package Assignments"
      subtitle="Assign new or depot-returned packages to couriers, then prepare one locked delivery run at a time for each courier."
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
              <option value="RETURNED">RETURNED</option>
            </select>
          </div>
        </div>

        {inspectCourierId && (
          <>
            <div className="panel-toolbar">
              <div>
                <strong>
                  {openRun
                    ? `Run #${openRun.id} · ${openRun.status}`
                    : 'No planned or active run for this courier'}
                </strong>
                <p className="helper-text">
                  Select assigned packages below to prepare the courier’s next run. The list locks when the courier starts it.
                  {' '}Each package needs destination coordinates; stops are ordered from the courier’s latest GPS position when the run starts.
                  {openRun?.status === 'PLANNED' && ` Current run has ${openRun.packages.length} package(s).`}
                  {openRun?.status === 'ACTIVE' && ` Started ${new Date(openRun.startedAt).toLocaleString()}.`}
                </p>
              </div>
              <button
                type="button"
                className="btn-sm btn-outline"
                onClick={() => loadCourierPackages(inspectCourierId, inspectStatus)}
              >
                Refresh Run
              </button>
              <button
                type="button"
                className="btn-sm btn-primary"
                disabled={runPackageIds.length === 0 || openRun?.status === 'ACTIVE'}
                onClick={handleSaveRun}
              >
                {openRun?.status === 'PLANNED' ? 'Save Run Packages' : `Plan Run (${runPackageIds.length})`}
              </button>
              {openRun?.status === 'PLANNED' && (
                <button type="button" className="btn-sm btn-outline" onClick={handleCancelRun}>
                  Cancel Planned Run
                </button>
              )}
            </div>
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
                      <th>Run</th>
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
                            disabled={pkg.status !== 'ASSIGNED' || Boolean(pkg.tripId)}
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
                        <td>
                          {['ASSIGNED', 'PICKED_UP'].includes(pkg.status)
                          && (!pkg.tripId || pkg.tripId === openRun?.id)
                          && openRun?.status !== 'ACTIVE' ? (
                            <input
                              type="checkbox"
                              className="checkbox"
                              checked={runPackageIds.includes(pkg.id)}
                              onChange={() => toggleRunPackage(pkg.id)}
                              aria-label={`Include ${pkg.trackingNumber} in run`}
                            />
                          ) : pkg.tripId === openRun?.id ? (
                            <span>{pkg.stopOrder ? `Stop ${pkg.stopOrder}` : 'In run'}</span>
                          ) : (
                            <span>—</span>
                          )}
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
