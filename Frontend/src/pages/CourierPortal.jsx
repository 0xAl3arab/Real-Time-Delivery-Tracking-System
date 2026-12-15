import { useEffect, useMemo, useState } from 'react';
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

function getPackageActions(pkg, activeTrip) {
  if (
    activeTrip?.status === 'PLANNED'
    && pkg.tripId === activeTrip.id
    && pkg.status === 'ASSIGNED'
  ) {
    return [{ status: 'PICKED_UP', label: 'Mark picked up' }];
  }

  if (
    activeTrip?.status === 'ACTIVE'
    && pkg.tripId === activeTrip.id
    && pkg.status === 'IN_TRANSIT'
  ) {
    return [
      { status: 'DELIVERED', label: 'Mark delivered' },
      { status: 'FAILED', label: 'Report failure' },
    ];
  }

  return [];
}

function CourierPackageCard({ pkg, activeTrip, selectedPackageId, onSelectPackage, onChangeStatus }) {
  const isInRun = pkg.tripId === activeTrip?.id;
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
        <span>Price: <strong>{Number(pkg.price).toFixed(2)}</strong></span>
        <a href={`tel:${pkg.customerPhone}`}>{pkg.customerPhone}</a>
      </div>
      {pkg.paymentMethod === 'COD' && <p>COD Payment</p>}
      <div className="courier-actions">
        <button
          type="button"
          className={isSelected ? 'btn-primary' : 'btn-outline'}
          disabled={activeTrip?.status !== 'ACTIVE' || !isInRun || pkg.status !== 'IN_TRANSIT'}
          aria-pressed={isSelected}
          onClick={() => onSelectPackage(pkg.id)}
        >
          {isSelected ? 'Viewing route' : 'Route'}
        </button>
        {getPackageActions(pkg, activeTrip).map((action) => (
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
      {activeTrip?.status === 'PLANNED' && isInRun && pkg.status === 'PICKED_UP' && (
        <p className="courier-route-note">Picked up · waiting for the run to start.</p>
      )}
      {activeTrip?.status === 'ACTIVE' && isInRun && pkg.status === 'IN_TRANSIT' && (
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

  const plannedPackages = activeTrip?.packages || [];
  const remainingPackages = plannedPackages.filter((pkg) => pkg.status === 'IN_TRANSIT');
  const pickedUpCount = plannedPackages.filter((pkg) => pkg.status === 'PICKED_UP').length;
  const runPackages = plannedPackages.map((runPackage) => {
    const assignedPackage = packages.find((pkg) => pkg.id === runPackage.id);
    return { ...assignedPackage, ...runPackage, tripId: activeTrip.id };
  });
  const otherPackages = packages.filter((pkg) => pkg.tripId !== activeTrip?.id);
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
      setSelectedPackageId(null);
      setTripMessage('Run completed. Ask the dispatcher to prepare your next run when you are ready.');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  const selectedPackage = activeTrip?.status === 'ACTIVE'
    ? remainingPackages.find((pkg) => pkg.id === selectedPackageId) || null
    : null;
  const selectedCoordinates = packageCoordinates(selectedPackage);
  const directionsUrl = mapsDirectionsUrl(selectedPackage, selectedCoordinates);
  const mapDestinations = useMemo(
    () => {
      const destinations = [];
      for (const pkg of plannedPackages) {
        if (pkg.status !== 'IN_TRANSIT' || pkg.id === selectedPackageId) continue;

        const coordinates = packageCoordinates(pkg);
        if (!coordinates) continue;

        destinations.push({ id: pkg.id, label: pkg.customerName, ...coordinates });
      }
      return destinations;
    },
    [plannedPackages, selectedPackageId]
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
      {tripMessage && <div className="alert-success" role="status">{tripMessage}</div>}

      {loading ? (
        <p className="empty-state">Loading deliveries...</p>
      ) : (
        <>
          {activeTrip ? (
            <>
              <section className="courier-section">
                <div className="courier-section-header">
                  <div>
                    <h2>Current delivery run · #{activeTrip.id}</h2>
                    <p className="page-subtitle">
                      {activeTrip.status === 'PLANNED'
                        ? 'These packages are grouped for your next delivery session.'
                        : 'Deliver any package in this group, in the order you choose.'}
                    </p>
                  </div>
                  <button type="button" className="btn-sm btn-outline" onClick={loadData}>
                    Refresh
                  </button>
                </div>
                <div className="courier-trip-info">
                  <strong>{activeTrip.status === 'PLANNED' ? 'Ready for pickup' : 'Deliveries in progress'}</strong>
                  <span>{plannedPackages.length} packages in this run</span>
                  {activeTrip.status === 'PLANNED' ? (
                    <>
                      <p>Pick up every package below. Starting the run begins live location sharing.</p>
                      <p>Picked up: {pickedUpCount} of {plannedPackages.length}</p>
                      <button type="button" className="btn-primary" onClick={handleStartTrip} disabled={!canStartRun}>
                        Start deliveries
                      </button>
                    </>
                  ) : (
                    <>
                      <p>{remainingPackages.length} of {plannedPackages.length} packages left to deliver.</p>
                      <p>Started: {new Date(activeTrip.startedAt).toLocaleString()}</p>
                      {remainingPackages.length > 0 && (
                        <p>Finish the run after every package is delivered or marked failed.</p>
                      )}
                      <button type="button" className="btn-outline" onClick={handleEndTrip} disabled={remainingPackages.length > 0}>
                        Finish delivery run
                      </button>
                    </>
                  )}
                </div>
              </section>

              <section className="courier-section">
                <div className="courier-section-header">
                  <h2>Packages in this run ({runPackages.length})</h2>
                </div>
                {runPackages.length > 0 ? (
                  <div className="courier-package-list">
                    {runPackages.map((pkg) => (
                      <CourierPackageCard
                        key={pkg.id}
                        pkg={pkg}
                        activeTrip={activeTrip}
                        selectedPackageId={selectedPackageId}
                        onSelectPackage={setSelectedPackageId}
                        onChangeStatus={changeStatus}
                      />
                    ))}
                  </div>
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
                    activeTrip={activeTrip}
                    selectedPackageId={selectedPackageId}
                    onSelectPackage={setSelectedPackageId}
                    onChangeStatus={changeStatus}
                  />
                ))}
              </div>
            </section>
          )}

          {activeTrip?.status === 'ACTIVE' && (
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
