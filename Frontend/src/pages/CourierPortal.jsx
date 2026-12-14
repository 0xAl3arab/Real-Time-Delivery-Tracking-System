import { useEffect, useState } from 'react';
import {
  endTrip,
  getMyHistory,
  getMyPackages,
  getMyTrip,
  sendCourierLocation,
  startTrip,
  updatePackageStatus,
} from '../api/courierApi';
import CourierRouteMap from '../components/CourierRouteMap';
import { useAuth } from '../context/AuthContext';
import { reconnectTrackingSocketWithSession } from '../realtime';

function packageCoordinates(pkg) {
  if (pkg?.latitude === null || pkg?.latitude === undefined || pkg?.latitude === ''
    || pkg?.longitude === null || pkg?.longitude === undefined || pkg?.longitude === '') return null;
  const latitude = Number(pkg.latitude);
  const longitude = Number(pkg.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function mapsDirectionsUrl(pkg, coordinates) {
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
  const [activeTrip, setActiveTrip] = useState(null);
  const [selectedPackageId, setSelectedPackageId] = useState(null);
  const [tripMessage, setTripMessage] = useState('');

  async function loadData() {
    try {
      setError('');
      const [packageData, historyData, tripData] = await Promise.all([
        getMyPackages(),
        getMyHistory(),
        getMyTrip(),
      ]);
      setPackages(packageData.packages);
      setHistory(historyData.attempts);
      setActiveTrip(tripData.trip);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const nextStop = activeTrip?.status === 'ACTIVE'
    ? activeTrip.packages.find((pkg) => pkg.status === 'IN_TRANSIT') || null
    : null;
  const plannedPackages = activeTrip?.packages || [];
  const pickedUpCount = plannedPackages.filter((pkg) => pkg.status === 'PICKED_UP').length;
  const canStartRun = activeTrip?.status === 'PLANNED'
    && plannedPackages.length > 0
    && plannedPackages.every((pkg) => pkg.status === 'PICKED_UP');

  useEffect(() => {
    loadData();
    const interval = window.setInterval(loadData, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    reconnectTrackingSocketWithSession();
  }, []);

  useEffect(() => {
    if (activeTrip?.status !== 'ACTIVE') {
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
  }, [activeTrip?.status]);

  async function changeStatus(pkg, status) {
    if (status === 'FAILED') {
      setFailurePackage(pkg);
      setFailureReason('');
      return;
    }
    try {
      setTripMessage('');
      await updatePackageStatus(pkg.id, status);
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
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleStartTrip() {
    try {
      setError('');
      setTripMessage('');
      await startTrip();
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleEndTrip() {
    try {
      setError('');
      await endTrip();
      setTripMessage('Run completed. Ask the dispatcher to prepare your next run when you are ready.');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  const selectedPackage = packages.find((pkg) => pkg.id === selectedPackageId)
    || (nextStop && packages.find((pkg) => pkg.id === nextStop.id))
    || null;
  const selectedCoordinates = packageCoordinates(selectedPackage);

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
      {tripMessage && <div className="alert-success" role="status">{tripMessage}</div>}

      {loading ? (
        <p className="empty-state">Loading deliveries...</p>
      ) : (
        <>
          <section className="courier-section">
            <div className="courier-section-header">
              <h2>Packages assigned to you ({packages.length})</h2>
              <button type="button" className="btn-sm btn-outline" onClick={loadData}>
                Refresh
              </button>
            </div>

            {packages.length === 0 ? (
              <div className="empty-state-card">No active packages assigned.</div>
            ) : (
              <div className="courier-package-list">
                {packages.map((pkg) => (
                  <article className="courier-package-card" key={pkg.id}>
                    <div className="courier-package-top">
                      <span className={`status-badge ${STATUS_BADGES[pkg.status]}`}>
                        {pkg.status}
                      </span>
                      <span className="mono">{pkg.trackingNumber}</span>
                    </div>
                    <h3>{pkg.customerName}</h3>
                    <p>{pkg.address}, {pkg.city}</p>
                    {pkg.shopName && (
                      <p className="courier-shop">From {pkg.shopName}</p>
                    )}
                    <div className="courier-package-meta">
                      <span>Price: <strong>{Number(pkg.price).toFixed(2)}</strong></span>
                      <a href={`tel:${pkg.customerPhone}`}>
                        {pkg.customerPhone}
                      </a>
                    </div>
                    {pkg.paymentMethod === 'COD' && (
                      <p>COD Payment</p>
                    )}
                    <div className="courier-actions">
                      <button
                        type="button"
                        className="btn-outline"
                        disabled={activeTrip?.status !== 'ACTIVE' || pkg.id !== nextStop?.id}
                        onClick={() => setSelectedPackageId(pkg.id)}
                      >
                        Route
                      </button>
                      {(activeTrip?.status === 'PLANNED'
                        && pkg.tripId === activeTrip.id
                        && pkg.status === 'ASSIGNED'
                        ? [{ status: 'PICKED_UP', label: 'Mark picked up' }]
                        : activeTrip?.status === 'ACTIVE' && pkg.id === nextStop?.id
                          ? [
                            { status: 'DELIVERED', label: 'Mark delivered' },
                            { status: 'FAILED', label: 'Report failure' },
                          ]
                          : []).map((action) => (
                        <button
                          type="button"
                          className={
                            action.status === 'FAILED'
                              ? 'btn-danger'
                              : 'btn-primary'
                          }
                          key={action.status}
                          onClick={() => changeStatus(pkg, action.status)}
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                    {pkg.status === 'ASSIGNED' && pkg.tripId !== activeTrip?.id && (
                      <p className="courier-route-note">Waiting for the dispatcher to add this package to a run.</p>
                    )}
                    {activeTrip?.status === 'PLANNED' && pkg.tripId === activeTrip.id && pkg.status === 'PICKED_UP' && (
                      <p className="courier-route-note">Picked up · waiting for the run to start.</p>
                    )}
                    {activeTrip?.status === 'ACTIVE' && pkg.id !== nextStop?.id && pkg.status === 'IN_TRANSIT' && (
                      <p className="courier-route-note">Stop {pkg.stopOrder} · deliver the next stop first.</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {selectedPackage && (
            <section className="courier-section">
              <div className="courier-section-header">
                <h2>Package route</h2>
                {activeTrip?.status !== 'ACTIVE' && (
                  <button
                    type="button"
                    className="btn-sm btn-outline"
                    onClick={() => setSelectedPackageId(null)}
                  >
                    Back
                  </button>
                )}
              </div>
              <div className="courier-package-top">
                <span className={`status-badge ${STATUS_BADGES[selectedPackage.status] || ''}`}>
                  {selectedPackage.status}
                </span>
                <span className="mono">{selectedPackage.trackingNumber}</span>
              </div>
              <h3>{selectedPackage.customerName}</h3>
              <p>{selectedPackage.address}, {selectedPackage.city}</p>
              <CourierRouteMap
                currentPosition={currentPosition}
                locationSharing={activeTrip?.status === 'ACTIVE'}
                destination={selectedCoordinates && {
                  id: selectedPackage.id,
                  label: selectedPackage.customerName,
                  ...selectedCoordinates,
                }}
                otherDestinations={[]}
                onSelectDestination={setSelectedPackageId}
              />
              <div className="courier-actions courier-route-actions">
                {mapsDirectionsUrl(selectedPackage, selectedCoordinates) ? (
                  <a
                    className="btn-primary"
                    href={mapsDirectionsUrl(selectedPackage, selectedCoordinates)}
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
            </section>
          )}

          <section className="courier-section">
            <h2>Delivery Run</h2>
            {activeTrip ? (
              <div className="courier-trip-info">
                <span>Run #{activeTrip.id}</span>
                <span>Status: {activeTrip.status === 'PLANNED' ? 'Ready for pickup' : 'In progress'}</span>
                {activeTrip.status === 'ACTIVE' && <span>Started: {new Date(activeTrip.startedAt).toLocaleString()}</span>}
                <p>
                  Packages in run: {activeTrip.packages?.length || 0}
                </p>
                {activeTrip.status === 'PLANNED' ? (
                  <>
                    <p>Pick up every package in this run. The stop list is fixed after you start.</p>
                    <p>Picked up: {pickedUpCount} of {plannedPackages.length}</p>
                    <button type="button" className="btn-primary" onClick={handleStartTrip} disabled={!canStartRun}>
                      Start run
                    </button>
                  </>
                ) : (
                  <>
                    <p>{nextStop ? `Next stop: ${nextStop.customerName} · stop ${nextStop.stopOrder}` : 'All stops are resolved.'}</p>
                    <button type="button" className="btn-outline" onClick={handleEndTrip} disabled={Boolean(nextStop)}>
                      Finish run
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="empty-state-card">
                <p>No run has been planned yet. Your dispatcher prepares the package list before you collect and deliver it.</p>
              </div>
            )}
          </section>

          <section className="courier-section">
            <h2>Delivery History</h2>
            {history.length === 0 ? (
              <div className="empty-state-card">No delivery attempts yet.</div>
            ) : (
              <div className="courier-history">
                {history.map((attempt) => (
                  <div className="courier-history-row" key={attempt.id}>
                    <span className={`status-badge ${STATUS_BADGES[attempt.result] || ''}`}>
                      {attempt.result}
                    </span>
                    <div>
                      <strong>{attempt.trackingNumber}</strong>
                      <span>
                        {attempt.customerName} — {attempt.city}
                      </span>
                      {attempt.failureReason && (
                        <span>Reason: {attempt.failureReason}</span>
                      )}
                    </div>
                    <time>
                      {new Date(attempt.attemptedAt).toLocaleString()}
                    </time>
                  </div>
                ))}
              </div>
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
