import { useEffect, useMemo, useState } from 'react';
import { getCourierRuns } from '../api/assignmentsApi';
import AdminLayout from '../components/AdminLayout';
import Pagination from '../components/Pagination';

const PAGE_SIZE = 10;

function runStatusLabel(status) {
  if (status === 'PLANNED') return 'Planned';
  if (status === 'ACTIVE') return 'In progress';
  if (status === 'ENDED') return 'Finished';
  return status;
}

function getPage(items, page) {
  const start = (page - 1) * PAGE_SIZE;
  return items.slice(start, start + PAGE_SIZE);
}

function getPageCount(items) {
  return Math.max(1, Math.ceil(items.length / PAGE_SIZE));
}

export default function DeliveryRunsPage() {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [runStatusFilter, setRunStatusFilter] = useState('');
  const [runCourierFilter, setRunCourierFilter] = useState('');
  const [runSearch, setRunSearch] = useState('');
  const [runPage, setRunPage] = useState(1);
  const [packageRunFilter, setPackageRunFilter] = useState('');
  const [packageCourierFilter, setPackageCourierFilter] = useState('');
  const [packageStatusFilter, setPackageStatusFilter] = useState('');
  const [packageSearch, setPackageSearch] = useState('');
  const [packagePage, setPackagePage] = useState(1);

  async function loadRuns() {
    try {
      setError('');
      const data = await getCourierRuns();
      setRuns(data.runs);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRuns();
  }, []);

  const couriers = useMemo(() => {
    const names = new Map();
    runs.forEach((run) => names.set(String(run.courierId), run.courierName));
    return [...names.entries()];
  }, [runs]);

  const packages = useMemo(
    () => runs.flatMap((run) => run.packages.map((pkg) => ({
      ...pkg,
      runId: run.id,
      courierId: run.courierId,
      courierName: run.courierName,
      runStatus: run.status,
    }))),
    [runs]
  );

  const filteredRuns = runs.filter((run) => {
    if (runStatusFilter && run.status !== runStatusFilter) return false;
    if (runCourierFilter && String(run.courierId) !== runCourierFilter) return false;
    const search = runSearch.trim().toLowerCase();
    if (search && !String(run.id).includes(search) && !run.courierName.toLowerCase().includes(search)) return false;
    return true;
  });

  const filteredPackages = packages.filter((pkg) => {
    if (packageRunFilter && String(pkg.runId) !== packageRunFilter) return false;
    if (packageCourierFilter && String(pkg.courierId) !== packageCourierFilter) return false;
    if (packageStatusFilter && pkg.status !== packageStatusFilter) return false;
    const search = packageSearch.trim().toLowerCase();
    if (search && !pkg.trackingNumber.toLowerCase().includes(search)
      && !pkg.customerName.toLowerCase().includes(search)
      && !pkg.city.toLowerCase().includes(search)) return false;
    return true;
  });

  const visibleRuns = getPage(filteredRuns, runPage);
  const visiblePackages = getPage(filteredPackages, packagePage);

  function showRunPackages(runId) {
    setPackageRunFilter(String(runId));
    setPackagePage(1);
    document.getElementById('delivery-run-packages')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <AdminLayout
      title="Delivery Runs"
      subtitle="Each run is a batch assigned to one courier. Filter runs or review every package and its run below."
    >
      {error && <div className="alert-error" role="alert">{error}</div>}

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Runs ({filteredRuns.length})</h2>
            <p className="helper-text">A run is created automatically when a package batch is assigned to a courier.</p>
          </div>
          <button type="button" className="btn-sm btn-outline" onClick={loadRuns}>Refresh</button>
        </div>
        <div className="panel-toolbar">
          <div className="filter-bar">
            <input
              type="search"
              placeholder="Search run or courier..."
              value={runSearch}
              onChange={(event) => { setRunSearch(event.target.value); setRunPage(1); }}
            />
            <select value={runStatusFilter} onChange={(event) => { setRunStatusFilter(event.target.value); setRunPage(1); }}>
              <option value="">All run statuses</option>
              <option value="PLANNED">Planned</option>
              <option value="ACTIVE">In progress</option>
              <option value="ENDED">Finished</option>
            </select>
            <select value={runCourierFilter} onChange={(event) => { setRunCourierFilter(event.target.value); setRunPage(1); }}>
              <option value="">All couriers</option>
              {couriers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
        </div>
        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading runs...</p>
          ) : filteredRuns.length === 0 ? (
            <p className="empty-state">No matching runs found.</p>
          ) : (
            <table className="delivery-runs-table">
              <thead>
                <tr><th>Run</th><th>Courier</th><th>Status</th><th>Deliveries</th><th>Packages</th></tr>
              </thead>
              <tbody>
                {visibleRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="mono">Run #{run.id}</td>
                    <td>{run.courierName}</td>
                    <td>{runStatusLabel(run.status)}</td>
                    <td>{run.packages.length}</td>
                    <td>
                      <button type="button" className="btn-sm btn-outline" onClick={() => showRunPackages(run.id)}>
                        View packages
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {!loading && filteredRuns.length > 0 && (
          <Pagination page={runPage} totalPages={getPageCount(filteredRuns)} onPageChange={setRunPage} />
        )}
      </section>

      <section className="panel" id="delivery-run-packages">
        <div className="panel-header">
          <div>
            <h2>Packages in Runs ({filteredPackages.length})</h2>
            <p className="helper-text">Each row shows the run and courier responsible for that package.</p>
          </div>
        </div>
        <div className="panel-toolbar">
          <div className="filter-bar">
            <input
              type="search"
              placeholder="Search tracking, customer, or city..."
              value={packageSearch}
              onChange={(event) => { setPackageSearch(event.target.value); setPackagePage(1); }}
            />
            <select value={packageRunFilter} onChange={(event) => { setPackageRunFilter(event.target.value); setPackagePage(1); }}>
              <option value="">All runs</option>
              {runs.map((run) => <option key={run.id} value={run.id}>Run #{run.id}</option>)}
            </select>
            <select value={packageCourierFilter} onChange={(event) => { setPackageCourierFilter(event.target.value); setPackagePage(1); }}>
              <option value="">All couriers</option>
              {couriers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <select value={packageStatusFilter} onChange={(event) => { setPackageStatusFilter(event.target.value); setPackagePage(1); }}>
              <option value="">All package statuses</option>
              {[...new Set(packages.map((pkg) => pkg.status))].sort().map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
            {packageRunFilter && (
              <button type="button" className="btn-sm btn-outline" onClick={() => { setPackageRunFilter(''); setPackagePage(1); }}>
                Clear run filter
              </button>
            )}
          </div>
        </div>
        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading packages...</p>
          ) : visiblePackages.length === 0 ? (
            <p className="empty-state">No packages match these filters.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Tracking #</th><th>Customer</th><th>City</th><th>Run</th><th>Courier</th><th>Package status</th></tr>
              </thead>
              <tbody>
                {visiblePackages.map((pkg) => (
                  <tr key={`${pkg.runId}-${pkg.id}`}>
                    <td className="mono">{pkg.trackingNumber}</td>
                    <td>{pkg.customerName}</td>
                    <td>{pkg.city}</td>
                    <td className="mono">Run #{pkg.runId}</td>
                    <td>{pkg.courierName}</td>
                    <td>{pkg.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {!loading && filteredPackages.length > 0 && (
          <Pagination page={packagePage} totalPages={getPageCount(filteredPackages)} onPageChange={setPackagePage} />
        )}
      </section>
    </AdminLayout>
  );
}
