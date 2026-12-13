import { useEffect, useState } from 'react';
import {
  getMyPackages,
  getMyHistory,
  updateCourierLocation,
  updatePackageStatus,
} from '../api/courierApi';
import { useAuth } from '../context/AuthContext';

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
  const [failurePackage, setFailurePackage] = useState(null);
  const [failureReason, setFailureReason] = useState('');
  const [activeTrip, setActiveTrip] = useState(null);

  async function loadData() {
    try {
      setError('');
      const [packageData, historyData] = await Promise.all([
        getMyPackages(),
        getMyHistory(),
      ]);
      setPackages(packageData.packages);
      setHistory(historyData.attempts);
      setActiveTrip(historyData.trip || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    const interval = window.setInterval(loadData, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationMessage('GPS is not supported by this browser.');
      return undefined;
    }

    function shareLocation(position) {
      updateCourierLocation(position.coords.latitude, position.coords.longitude)
        .then(() => setLocationMessage('GPS location shared'))
        .catch((err) => setLocationMessage(err.message));
    }

    function reportLocationError(errorEvent) {
      setLocationMessage(errorEvent.message || 'Unable to access GPS location');
    }

    const watcher = navigator.geolocation.watchPosition(
      shareLocation,
      reportLocationError,
      {
        enableHighAccuracy: true,
        maximumAge: 30000,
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
    // This would call the start trip endpoint, but we'll just load data
    // and let the UI show the trip status
    await loadData();
  }

  async function handleEndTrip() {
    await loadData();
  }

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
                    {pkg.payment_method === 'COD' && (
                      <p>COD Payment</p>
                    )}
                    <div className="courier-actions">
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
                      {pkg.status === 'IN_TRANSIT' && (
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={handleEndTrip}
                        >
                          End trip
                        </button>
                      )}
                      {activeTrip && activeTrip.status === 'ACTIVE' && (
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={handleStartTrip}
                        >
                          Finish trip
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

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
              </div>
            ) : (
              <div className="empty-state-card">
                No active trip. Start a trip from your packages.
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
                    <span className={`status-badge ${STATUS_BADGES[attempt.result
                      .toLowerCase()]}}`}>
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
