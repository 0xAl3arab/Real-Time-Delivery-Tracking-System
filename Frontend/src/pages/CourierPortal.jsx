import { useEffect, useMemo, useState } from 'react';
import {
  endRun,
  getMyHistory,
  getMyPackages,
  getMyRun,
  sendCourierLocation,
  startRun,
  updatePackageStatus,
} from '../api/courierApi';
import CourierRouteMap from '../components/CourierRouteMap';
import Pagination from '../components/Pagination';
import { useAuth } from '../context/AuthContext';
import { reconnectTrackingSocketWithSession } from '../realtime';

function packageCoordinates(pkg) {
  if (!pkg) return null;

  const hasLatitude = pkg.latitude !== null && pkg.latitude !== undefined && pkg.latitude !== '';
  const hasLongitude = pkg.longitude !== null && pkg.longitude !== undefined && pkg.longitude !== '';
  if (!hasLatitude || !hasLongitude) return null;

  const latitude = Number(pkg.latitude);
  const longitude = Number(pkg.longitude);
  const validLatitude = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90;
  const validLongitude = Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
  if (!validLatitude || !validLongitude) return null;

  return { latitude, longitude };
}

function mapsDirectionsUrl(pkg, coordinates) {
  if (!pkg) return '';

  const destination = coordinates
    ? `${coordinates.latitude},${coordinates.longitude}`
    : [pkg.customerName, pkg.address, pkg.city].filter(Boolean).join(', ');
  if (!destination) return '';
  const query = new URLSearchParams({ api: '1', destination, travelmode: 'driving' });
  return `https://www.google.com/maps/dir/?${query.toString()}`;
}

const STATUS_BADGES = {
  ASSIGNED: 'status-assigned',
  PICKED_UP: 'status-picked-up',
  IN_TRANSIT: 'status-in-transit',
  DELIVERED: 'status-delivered',
  FAILED: 'status-failed',
};

function getPackageActions(pkg, currentRun) {
  if (
    currentRun?.status === 'PLANNED'
    && pkg.tripId === currentRun.id
    && pkg.status === 'ASSIGNED'
  ) {
    return [{ status: 'PICKED_UP', label: 'Mark picked up' }];
  }

  if (
    currentRun?.status === 'ACTIVE'
    && pkg.tripId === currentRun.id
    && pkg.status === 'IN_TRANSIT'
  ) {
    return [
      { status: 'DELIVERED', label: 'Mark delivered' },
      { status: 'FAILED', label: 'Report failure' },
    ];
  }

  return [];
}

function CourierPackageCard({ pkg, currentRun, selectedPackageId, onSelectPackage, onChangeStatus }) {
  const isInRun = pkg.tripId === currentRun?.id;
  const isSelected = selectedPackageId === pkg.id;

  return (
    <article className="courier-package-card" key={pkg.id}>
      <div className="courier-package-top">
        <span className={`status-badge ${STATUS_BADGES[pkg.status] || ''}`}>
          {pkg.status}
        </span>
        <span className="mono">{pkg.trackingNumber}</span>
      </div>
      <h3>{pkg.customerName}</h3>
      <p>{pkg.address}, {pkg.city}</p>
      {pkg.shopName && <p className="courier-shop">From {pkg.shopName}</p>}
      <div className="courier-package-meta">
        <span>Amount to collect: <strong>{Number(pkg.price).toFixed(2)}</strong></span>
        <a href={`tel:${pkg.customerPhone}`}>{pkg.customerPhone}</a>
      </div>
      {pkg.paymentMethod === 'COD' && <p>Cash on delivery</p>}
      <div className="courier-actions">
        <button
          type="button"
          className={isSelected ? 'btn-primary' : 'btn-outline'}
          disabled={currentRun?.status !== 'ACTIVE' || !isInRun || pkg.status !== 'IN_TRANSIT'}
          aria-pressed={isSelected}
          onClick={() => onSelectPackage(pkg.id)}
        >
          {isSelected ? 'Viewing route' : 'Route'}
        </button>
        {getPackageActions(pkg, currentRun).map((action) => (
          <button
            type="button"
            className={action.status === 'FAILED' ? 'btn-danger' : 'btn-primary'}
            key={action.status}
            onClick={() => onChangeStatus(pkg, action.status)}
          >
            {action.label}
          </button>
        ))}
      </div>
      {pkg.status === 'ASSIGNED' && !isInRun && (
        <p className="courier-route-note">Waiting for the dispatcher to add this package to a run.</p>
      )}
      {currentRun?.status === 'PLANNED' && isInRun && pkg.status === 'PICKED_UP' && (
        <p className="courier-route-note">Picked up · waiting for the run to start.</p>
      )}
      {currentRun?.status === 'ACTIVE' && isInRun && pkg.status === 'IN_TRANSIT' && (
        <p className="courier-route-note">In this run · choose Route when you are ready to deliver it.</p>
      )}
    </article>
  );
}

export default function CourierPortal() {
  const { user, logout } = useAuth();
  const [packages, setPackages] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [locationMessage, setLocationMessage] = useState('');
  const [currentPosition, setCurrentPosition] = useState(null);
  const [failurePackage, setFailurePackage] = useState(null);
  const [failureReason, setFailureReason] = useState('');
  const [currentRun, setCurrentRun] = useState(null);
  const [selectedPackageId, setSelectedPackageId] = useState(null);
  const [runMessage, setRunMessage] = useState('');
  const [currentRunPackagePage, setCurrentRunPackagePage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);

  async function loadData() {
    try {
      setError('');
      const [packageData, historyData, runData] = await Promise.all([
        getMyPackages(),
        getMyHistory(),
        getMyRun(),
      ]);
      setPackages(packageData.packages);
      setHistory(historyData.attempts);
      setCurrentRun(runData.run);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const currentRunPackages = currentRun?.packages || [];
  const remainingPackages = currentRunPackages.filter((pkg) => pkg.status === 'IN_TRANSIT');
  const failedPackages = currentRunPackages.filter((pkg) => pkg.status === 'FAILED');
  const unresolvedPackages = currentRunPackages.filter((pkg) =>
    ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'FAILED'].includes(pkg.status)
  );
  const pickedUpCount = currentRunPackages.filter((pkg) => pkg.status === 'PICKED_UP').length;
  const packagesInCurrentRun = currentRunPackages.map((runPackage) => {
    const assignedPackage = packages.find((pkg) => pkg.id === runPackage.id);
    return { ...assignedPackage, ...runPackage, tripId: currentRun.id };
  });
  const otherPackages = packages.filter((pkg) => pkg.tripId !== currentRun?.id);
  const canStartRun = currentRun?.status === 'PLANNED'
    && currentRunPackages.length > 0
    && currentRunPackages.every((pkg) => pkg.status === 'PICKED_UP');
  const pageSize = 10;
  const visibleCurrentRunPackages = packagesInCurrentRun.slice((currentRunPackagePage - 1) * pageSize, currentRunPackagePage * pageSize);
  const visibleHistory = history.slice((historyPage - 1) * pageSize, historyPage * pageSize);

  useEffect(() => {
    loadData();
    const interval = window.setInterval(loadData, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    reconnectTrackingSocketWithSession();
  }, []);

  useEffect(() => {
    if (currentRun?.status !== 'ACTIVE') {
      setCurrentPosition(null);
      setLocationMessage('Live location data unavailable · location sharing starts when a run starts.');
      return undefined;
    }

    if (!navigator.geolocation) {
      setLocationMessage('GPS is not supported by this browser.');
      return undefined;
    }

    let watching = true;
    function shareLocation(position) {
      if (!watching) return;
      const { latitude, longitude, heading, accuracy, speed } = position.coords;
      setCurrentPosition({ latitude, longitude, heading, accuracy, speed, timestamp: position.timestamp });
      sendCourierLocation(latitude, longitude).then(({ error, transport }) => {
        if (!watching) return;
        if (error) setLocationMessage(error.message);
        else setLocationMessage(transport === 'socket' ? 'Live GPS location shared.' : 'GPS shared (socket reconnecting).');
      });
    }

    function reportLocationError(errorEvent) {
      if (!watching) return;
      setLocationMessage(errorEvent.message || 'Unable to access GPS location');
    }

    const watcher = navigator.geolocation.watchPosition(
      shareLocation,
      reportLocationError,
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      }
    );

    return () => {
      watching = false;
      navigator.geolocation.clearWatch(watcher);
    };
  }, [currentRun?.status]);

  async function changeStatus(pkg, status) {
    if (status === 'FAILED') {
      setFailurePackage(pkg);
      setFailureReason('');
      return;
    }
    try {
      setRunMessage('');
      await updatePackageStatus(pkg.id, status);
      setSelectedPackageId(null);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitFailure(e) {
    e.preventDefault();
    try {
      await updatePackageStatus(
        failurePackage.id,
        'FAILED',
        failureReason
      );
      setFailurePackage(null);
      setFailureReason('');
      setSelectedPackageId(null);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleStartRun() {
    try {
      setError('');
      setRunMessage('');
      await startRun();
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleEndRun() {
    try {
      setError('');
      await endRun();
      setSelectedPackageId(null);
      setRunMessage('Run completed. Ask the dispatcher to prepare your next run when you are ready.');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  const selectedPackage = currentRun?.status === 'ACTIVE'
    ? remainingPackages.find((pkg) => pkg.id === selectedPackageId) || null
    : null;
  const selectedCoordinates = packageCoordinates(selectedPackage);
  const directionsUrl = mapsDirectionsUrl(selectedPackage, selectedCoordinates);
  const mapDestinations = useMemo(
    () => {
      const destinations = [];
      for (const pkg of currentRunPackages) {
        if (pkg.status !== 'IN_TRANSIT' || pkg.id === selectedPackageId) continue;

        const coordinates = packageCoordinates(pkg);
        if (!coordinates) continue;

        destinations.push({ id: pkg.id, label: pkg.customerName, ...coordinates });
      }
      return destinations;
    },
    [currentRunPackages, selectedPackageId]
  );

  return (
    <main className="courier-shell">
      <header className="courier-header">
        <div>
          <span className="brand-name">Delivery Ops</span>
          <h1>Courier Portal</h1>
        </div>
        <div className="courier-user">
          <div>
            <strong>{user?.name}</strong>
            <span>{locationMessage || 'Sharing location...'}</span>
          </div>
          <button type="button" className="btn-outline" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      {error && (
        <div className="alert-error" role="alert">{error}</div>
      )}
      {runMessage && <div className="alert-success" role="status">{runMessage}</div>}

      {loading ? (
        <p className="empty-state">Loading deliveries...</p>
      ) : (
        <>
          {currentRun ? (
            <>
              <section className="courier-section">
                <div className="courier-section-header">
                  <div>
                    <h2>Current delivery run · #{currentRun.id}</h2>
                    <p className="page-subtitle">
                      {currentRun.status === 'PLANNED'
                        ? 'These packages are grouped for your next delivery session.'
                        : 'Deliver any package in this group, in the order you choose.'}
                    </p>
                  </div>
                  <button type="button" className="btn-sm btn-outline" onClick={loadData}>
                    Refresh
                  </button>
                </div>
                <div className="courier-run-info">
                  <div className="courier-run-summary">
                    <span className={`status-badge ${currentRun.status === 'PLANNED' ? 'status-assigned' : 'status-in-transit'}`}>
                      {currentRun.status === 'PLANNED' ? 'Ready' : 'In progress'}
                    </span>
                    <span>{currentRunPackages.length} deliveries</span>
                    {currentRun.status === 'PLANNED' && <span>{pickedUpCount}/{currentRunPackages.length} picked up</span>}
                    {currentRun.status === 'ACTIVE' && <span>{remainingPackages.length} remaining</span>}
                  </div>
                  {currentRun.status === 'PLANNED' ? (
                    <button type="button" className="btn-primary" onClick={handleStartRun} disabled={!canStartRun}>
                      Start deliveries
                    </button>
                  ) : (
                    <button type="button" className="btn-outline" onClick={handleEndRun} disabled={unresolvedPackages.length > 0}>
                      Finish run
                    </button>
                  )}
                </div>
                {failedPackages.length > 0 && (
                  <p className="courier-route-note">
                    A failed package needs a retry or return decision before this run can finish.
                  </p>
                )}
              </section>

              <section className="courier-section">
                <div className="courier-section-header">
                  <h2>Packages in this run ({packagesInCurrentRun.length})</h2>
                </div>
                {packagesInCurrentRun.length > 0 ? (
                  <>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr><th>Tracking #</th><th>Customer</th><th>City</th><th>Status</th><th>Actions</th></tr>
                        </thead>
                        <tbody>
                          {visibleCurrentRunPackages.map((pkg) => (
                            <tr key={pkg.id}>
                              <td className="mono">{pkg.trackingNumber}</td>
                              <td>{pkg.customerName}</td>
                              <td>{pkg.city}</td>
                              <td><span className={`status-badge ${STATUS_BADGES[pkg.status] || ''}`}>{pkg.status}</span></td>
                              <td>
                                <div className="row-actions">
                                  {currentRun.status === 'ACTIVE' && pkg.status === 'IN_TRANSIT' && (
                                    <button type="button" className="btn-sm btn-outline" onClick={() => setSelectedPackageId(pkg.id)}>
                                      {selectedPackageId === pkg.id ? 'Route selected' : 'Route'}
                                    </button>
                                  )}
                                  {getPackageActions(pkg, currentRun).map((action) => (
                                    <button
                                      type="button"
                                      className={action.status === 'FAILED' ? 'btn-sm btn-danger-outline' : 'btn-sm btn-primary'}
                                      key={action.status}
                                      onClick={() => changeStatus(pkg, action.status)}
                                    >
                                      {action.label}
                                    </button>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <Pagination
                      page={currentRunPackagePage}
                      totalPages={Math.max(1, Math.ceil(packagesInCurrentRun.length / pageSize))}
                      onPageChange={setCurrentRunPackagePage}
                    />
                  </>
                ) : (
                  <div className="empty-state-card">No active packages are assigned to this run.</div>
                )}
              </section>
            </>
          ) : (
            <section className="courier-section">
              <div className="courier-section-header">
                <h2>Current delivery run</h2>
                <button type="button" className="btn-sm btn-outline" onClick={loadData}>
                  Refresh
                </button>
              </div>
              <div className="empty-state-card">
                No run is ready yet. Your dispatcher will group packages into a run before delivery starts.
              </div>
            </section>
          )}

          {otherPackages.length > 0 && (
            <section className="courier-section">
              <div className="courier-section-header">
                <h2>Other assigned packages ({otherPackages.length})</h2>
              </div>
              <p className="page-subtitle">These packages are not part of your current run yet.</p>
              <div className="courier-package-list">
                {otherPackages.map((pkg) => (
                  <CourierPackageCard
                    key={pkg.id}
                    pkg={pkg}
                    currentRun={currentRun}
                    selectedPackageId={selectedPackageId}
                    onSelectPackage={setSelectedPackageId}
                    onChangeStatus={changeStatus}
                  />
                ))}
              </div>
            </section>
          )}

          {currentRun?.status === 'ACTIVE' && (
            <section className="courier-section">
              <div className="courier-section-header">
                <h2>{selectedPackage ? 'Package route' : 'Run map'}</h2>
              </div>
              {selectedPackage ? (
                <>
                  <div className="courier-package-top">
                    <span className={`status-badge ${STATUS_BADGES[selectedPackage.status] || ''}`}>
                      {selectedPackage.status}
                    </span>
                    <span className="mono">{selectedPackage.trackingNumber}</span>
                  </div>
                  <h3>{selectedPackage.customerName}</h3>
                  <p>{selectedPackage.address}, {selectedPackage.city}</p>
                </>
              ) : (
                <p>Choose any package in your run to see its route. Your live location and remaining destinations are shown on the map.</p>
              )}
              <CourierRouteMap
                currentPosition={currentPosition}
                locationSharing
                destination={selectedPackage && selectedCoordinates ? {
                  id: selectedPackage.id,
                  label: selectedPackage.customerName,
                  ...selectedCoordinates,
                } : null}
                otherDestinations={mapDestinations}
                onSelectDestination={setSelectedPackageId}
              />
              {selectedPackage && (
                <div className="courier-actions courier-route-actions">
                  {directionsUrl ? (
                    <a
                      className="btn-primary"
                      href={directionsUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Navigate
                    </a>
                  ) : (
                    <button type="button" className="btn-primary" disabled>
                      Address unavailable
                    </button>
                  )}
                  <a className="btn-outline" href={`tel:${selectedPackage.customerPhone}`}>
                    Call customer
                  </a>
                </div>
              )}
            </section>
          )}

          <section className="courier-section">
            <div className="courier-section-header">
              <div>
                <h2>Delivery History ({history.length})</h2>
                <p className="page-subtitle">Older attempts may predate delivery runs.</p>
              </div>
            </div>
            {history.length === 0 ? (
              <div className="empty-state-card">No delivery attempts yet.</div>
            ) : (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Date</th><th>Tracking #</th><th>Customer</th><th>Run</th><th>Result</th><th>Failure reason</th></tr>
                    </thead>
                    <tbody>
                      {visibleHistory.map((attempt) => (
                        <tr key={attempt.id}>
                          <td>{new Date(attempt.attemptedAt).toLocaleString()}</td>
                          <td className="mono">{attempt.trackingNumber}</td>
                          <td>{attempt.customerName} · {attempt.city}</td>
                          <td>
                            {attempt.runId
                              ? `Run #${attempt.runId}`
                              : attempt.beforeRunTracking
                                ? 'Before run tracking'
                                : 'Run not linked'}
                          </td>
                          <td><span className={`status-badge ${STATUS_BADGES[attempt.result] || ''}`}>{attempt.result}</span></td>
                          <td>{attempt.failureReason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={historyPage}
                  totalPages={Math.max(1, Math.ceil(history.length / pageSize))}
                  onPageChange={setHistoryPage}
                />
              </>
            )}
          </section>

          {/* Failure Report Modal */}
          {failurePackage && (
            <div className="modal-backdrop" role="presentation">
              <form className="modal-card" onSubmit={submitFailure}>
                <h2>Delivery failure</h2>
                <p>
                  Package: {failurePackage.trackingNumber}
                </p>
                <div className="field">
                  <label htmlFor="failureReason">Failure reason</label>
                  <textarea
                    id="failureReason"
                    value={failureReason}
                    onChange={(e) => setFailureReason(e.target.value)}
                    placeholder="Example: Customer unavailable"
                    required
                  />
                </div>
                <div className="courier-actions">
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setFailurePackage(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-danger">
                    Confirm failure
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </main>
  );
}
