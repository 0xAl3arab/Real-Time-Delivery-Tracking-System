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

const NEXT_ACTIONS = {
  ASSIGNED: [{ status: 'PICKED_UP', label: 'Mark picked up' }],
  PICKED_UP: [{ status: 'IN_TRANSIT', label: 'Start delivery' }],
  IN_TRANSIT: [
    { status: 'DELIVERED', label: 'Mark delivered' },
    { status: 'FAILED', label: 'Report failure' },
  ],
};

const ALLOWED_FAILURE_REASONS = [
  'CUSTOMER_NOT_ANSWERING',
  'CUSTOMER_NOT_AT_ADDRESS',
  'WRONG_ADDRESS',
  'CUSTOMER_REFUSED',
  'CUSTOMER_POSTPONED',
  'OTHER',
];

function packageCoordinates(pkg) {
  if (pkg?.latitude === null || pkg?.latitude === undefined || pkg?.latitude === ''
    || pkg?.longitude === null || pkg?.longitude === undefined || pkg?.longitude === '') return null;
  const latitude = Number(pkg.latitude);
  const longitude = Number(pkg.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function mapsDirectionsUrl(latitude, longitude) {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;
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

  useEffect(() => {
    if (!selectedPackageId || loading) return;
    if (!packages.some((pkg) => pkg.id === selectedPackageId)) {
      setSelectedPackageId(null);
    }
  }, [packages, selectedPackageId, loading]);

  useEffect(() => {
    loadData();
    const interval = window.setInterval(loadData, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    reconnectTrackingSocketWithSession();
    if (!navigator.geolocation) {
      setLocationMessage('GPS is not supported by this browser.');
      return undefined;
    }

    function shareLocation(position) {
      const { latitude, longitude, heading, accuracy, speed } = position.coords;
      setCurrentPosition({ latitude, longitude, heading, accuracy, speed, timestamp: position.timestamp });
      sendCourierLocation(latitude, longitude).then(({ error, transport }) => {
        if (error) setLocationMessage(error.message);
        else setLocationMessage(transport === 'socket' ? 'Live GPS location shared.' : 'GPS shared (socket reconnecting).');
      });
    }

    function reportLocationError(errorEvent) {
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

    return () => navigator.geolocation.clearWatch(watcher);
  }, []);

  async function changeStatus(pkg, status, reason) {
    if (status === 'FAILED') {
      setFailurePackage(pkg);
      setFailureReason('');
      return;
    }
    try {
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
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  const selectedPackage = packages.find((pkg) => pkg.id === selectedPackageId) || null;
  const selectedCoordinates = packageCoordinates(selectedPackage);
  const tripDestinations = activeTrip
    ? packages
      .filter((pkg) => pkg.id !== selectedPackage?.id && packageCoordinates(pkg))
      .map((pkg) => ({
        id: pkg.id,
        label: pkg.customerName,
        ...packageCoordinates(pkg),
      }))
    : [];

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

      {loading ? (
        <p className="empty-state">Loading deliveries...</p>
      ) : (
        <>
          <section className="courier-section">
            <div className="courier-section-header">
              <h2>Active packages ({packages.length})</h2>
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
                        onClick={() => setSelectedPackageId(pkg.id)}
                      >
                        Route
                      </button>
                      {(NEXT_ACTIONS[pkg.status] || []).map((action) => (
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
                  </article>
                ))}
              </div>
            )}
          </section>

          {selectedPackage && (
            <section className="courier-section">
              <div className="courier-section-header">
                <h2>Package route</h2>
                <button
                  type="button"
                  className="btn-sm btn-outline"
                  onClick={() => setSelectedPackageId(null)}
                >
                  Back
                </button>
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
                destination={selectedCoordinates && {
                  id: selectedPackage.id,
                  label: selectedPackage.customerName,
                  ...selectedCoordinates,
                }}
                otherDestinations={tripDestinations}
                onSelectDestination={setSelectedPackageId}
              />
              <div className="courier-actions courier-route-actions">
                {selectedCoordinates ? (
                  <a
                    className="btn-primary"
                    href={mapsDirectionsUrl(selectedCoordinates.latitude, selectedCoordinates.longitude)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Navigate
                  </a>
                ) : (
                  <button type="button" className="btn-primary" disabled>
                    Navigate
                  </button>
                )}
                <a className="btn-outline" href={`tel:${selectedPackage.customerPhone}`}>
                  Call customer
                </a>
              </div>
            </section>
          )}

          <section className="courier-section">
            <h2>Active Trip</h2>
            {activeTrip ? (
              <div className="courier-trip-info">
                <span>Trip ID: {activeTrip.id}</span>
                <span>Status: {activeTrip.status}</span>
                <span>Started: {new Date(activeTrip.startedAt).toLocaleString()}</span>
                {activeTrip.endedAt && (
                  <span>Ended: {new Date(activeTrip.endedAt).toLocaleString()}</span>
                )}
                <p>
                  Packages in trip: {activeTrip.packages?.length || 0}
                </p>
                <button type="button" className="btn-outline" onClick={handleEndTrip}>
                  End trip
                </button>
              </div>
            ) : (
              <div className="empty-state-card">
                <p>No active trip. Pick up packages, then start a trip to put them in transit.</p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleStartTrip}
                  disabled={!packages.some((pkg) => pkg.status === 'PICKED_UP')}
                >
                  Start trip
                </button>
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
