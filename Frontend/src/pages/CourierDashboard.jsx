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

export default function CourierDashboard() {
  const { user, logout } = useAuth();
  const [packages, setPackages] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [locationMessage, setLocationMessage] = useState('');
  const [failurePackage, setFailurePackage] = useState(null);
  const [failureReason, setFailureReason] = useState('');

  async function loadData() {
    try {
      setError('');
      const [packageData, historyData] = await Promise.all([getMyPackages(), getMyHistory()]);
      setPackages(packageData.packages);
      setHistory(historyData.attempts);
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

    const watcher = navigator.geolocation.watchPosition(shareLocation, reportLocationError, {
      enableHighAccuracy: true,
      maximumAge: 30000,
      timeout: 15000,
    });

    return () => navigator.geolocation.clearWatch(watcher);
  }, []);

  async function changeStatus(pkg, status) {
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
      await updatePackageStatus(failurePackage.id, 'FAILED', failureReason);
      setFailurePackage(null);
      setFailureReason('');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="courier-shell">
      <header className="courier-header">
        <div>
          <span className="brand-name">Delivery Ops</span>
          <h1>My deliveries</h1>
        </div>
        <div className="courier-user">
          <div>
            <strong>{user?.name}</strong>
            <span>{locationMessage || 'Sharing location...'}</span>
          </div>
          <button type="button" className="btn-outline" onClick={logout}>Sign out</button>
        </div>
      </header>

      {error && <div className="alert-error" role="alert">{error}</div>}

      {loading ? (
        <p className="empty-state">Loading deliveries...</p>
      ) : (
        <>
          <section className="courier-section">
            <div className="courier-section-header">
              <h2>Active packages ({packages.length})</h2>
              <button type="button" className="btn-sm btn-outline" onClick={loadData}>Refresh</button>
            </div>

            {packages.length === 0 ? (
              <div className="empty-state-card">No active packages assigned.</div>
            ) : (
              <div className="courier-package-list">
                {packages.map((pkg) => (
                  <article className="courier-package-card" key={pkg.id}>
                    <div className="courier-package-top">
                      <span className={`status-badge status-${pkg.status.toLowerCase()}`}>{pkg.status}</span>
                      <span className="mono">{pkg.trackingNumber}</span>
                    </div>
                    <h3>{pkg.customerName}</h3>
                    <p>{pkg.address}, {pkg.city}</p>
                    <div className="courier-package-meta">
                      <span>COD: <strong>{Number(pkg.price ?? pkg.amountToCollect ?? 0).toFixed(2)}</strong></span>
                      <a href={`tel:${pkg.customerPhone}`}>{pkg.customerPhone}</a>
                    </div>
                    {pkg.shopName && <p className="courier-shop">From {pkg.shopName}</p>}
                    <div className="courier-actions">
                      {(NEXT_ACTIONS[pkg.status] || []).map((action) => (
                        <button
                          type="button"
                          className={action.status === 'FAILED' ? 'btn-danger' : 'btn-primary'}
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

          <section className="courier-section">
            <h2>Recent attempts</h2>
            {history.length === 0 ? (
              <div className="empty-state-card">No delivery attempts yet.</div>
            ) : (
              <div className="courier-history">
                {history.map((attempt) => (
                  <div className="courier-history-row" key={attempt.id}>
                    <span className={`status-badge status-${attempt.result.toLowerCase()}`}>{attempt.result}</span>
                    <div>
                      <strong>{attempt.trackingNumber}</strong>
                      <span>{attempt.customerName} — {attempt.city}</span>
                      {attempt.failureReason && <span>Reason: {attempt.failureReason}</span>}
                    </div>
                    <time>{new Date(attempt.attemptedAt).toLocaleString()}</time>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {failurePackage && (
        <div className="modal-backdrop" role="presentation">
          <form className="modal-card" onSubmit={submitFailure}>
            <h2>Delivery failure</h2>
            <p>{failurePackage.trackingNumber}</p>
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
              <button type="button" className="btn-outline" onClick={() => setFailurePackage(null)}>Cancel</button>
              <button type="submit" className="btn-danger">Confirm failure</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
