import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { trackPackage } from '../api/courierApi';
import BrandMark from '../components/BrandMark';
import TrackingRouteMap from '../components/TrackingRouteMap';
import { trackingSocket } from '../realtime';

const STEPS = ['RECEIVED', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'];

export default function TrackingPage() {
  const [searchParams] = useSearchParams();
  const [trackingNumber, setTrackingNumber] = useState('');
  const [packageInfo, setPackageInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [liveLocation, setLiveLocation] = useState(null);
  const [socketConnected, setSocketConnected] = useState(trackingSocket.connected);

  useEffect(() => {
    const sharedTrackingNumber = searchParams.get('trackingNumber');
    if (!sharedTrackingNumber) return;
    setTrackingNumber(sharedTrackingNumber);
    trackPackage(sharedTrackingNumber)
      .then((data) => {
        setLiveLocation(data.package.courierLocation
          || (data.package.lastCourierLocation
            ? { ...data.package.lastCourierLocation, isLive: false }
            : null));
        setPackageInfo(data.package);
      })
      .catch((err) => setError(err.message));
  }, [searchParams]);

  useEffect(() => {
    function onConnect() {
      setSocketConnected(true);
    }
    function onDisconnect() {
      setSocketConnected(false);
    }
    trackingSocket.on('connect', onConnect);
    trackingSocket.on('disconnect', onDisconnect);
    return () => {
      trackingSocket.off('connect', onConnect);
      trackingSocket.off('disconnect', onDisconnect);
    };
  }, []);

  useEffect(() => {
    if (!packageInfo?.trackingNumber) return undefined;

    setLiveLocation(packageInfo.courierLocation || null);

    function onStatus(update) {
      setPackageInfo((current) => current?.trackingNumber === update.trackingNumber
        ? { ...current, status: update.status, updatedAt: update.updatedAt }
        : current);
      if (update.status !== 'IN_TRANSIT') setLiveLocation(null);
    }

    function onLocation(update) {
      setLiveLocation({
        latitude: update.latitude,
        longitude: update.longitude,
        lastLocationAt: update.lastLocationAt,
        isLive: true,
      });
    }

    trackingSocket.emit(
      'tracking:subscribe',
      { trackingNumber: packageInfo.trackingNumber },
      (response) => {
        if (response?.ok) {
          setLiveLocation(response.location
            || (response.lastLocation ? { ...response.lastLocation, isLive: false } : null));
        }
        if (response && !response.ok) setError(response.error);
      }
    );
    trackingSocket.on('tracking:status', onStatus);
    trackingSocket.on('tracking:location', onLocation);

    return () => {
      trackingSocket.emit('tracking:unsubscribe', {
        trackingNumber: packageInfo.trackingNumber,
      });
      trackingSocket.off('tracking:status', onStatus);
      trackingSocket.off('tracking:location', onLocation);
    };
  }, [packageInfo?.trackingNumber]);

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setPackageInfo(null);
    try {
      const data = await trackPackage(trackingNumber);
      setLiveLocation(data.package.courierLocation
        || (data.package.lastCourierLocation
          ? { ...data.package.lastCourierLocation, isLive: false }
          : null));
      setPackageInfo(data.package);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="tracking-shell">
      <div className="tracking-card">
        <div className="tracking-brand">
          <BrandMark size={34} />
          <span className="brand-name">Delivery Ops</span>
        </div>
        <h1>Track your package</h1>
        <p>Enter the tracking number printed on your delivery receipt.</p>

        <form onSubmit={handleSubmit} className="tracking-form">
          <input
            value={trackingNumber}
            onChange={(e) => setTrackingNumber(e.target.value)}
            placeholder="DLV-XXXXXXXX"
            aria-label="Tracking number"
            required
          />
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Searching...' : 'Track'}
          </button>
        </form>

        {error && <div className="alert-error" role="alert">{error}</div>}

        {packageInfo && (
          <section className="tracking-result">
            <div className="tracking-result-header">
              <div>
                <span>Tracking number</span>
                <strong className="mono">{packageInfo.trackingNumber}</strong>
              </div>
              <div className="tracking-status-group">
                <span className={`status-badge status-${packageInfo.status.toLowerCase()}`}>
                  {packageInfo.status}
                </span>
                <span className={socketConnected ? 'realtime-live' : 'realtime-offline'}>
                  {socketConnected ? '● Live' : '○ Reconnecting'}
                </span>
              </div>
            </div>

            {STEPS.includes(packageInfo.status) && (
              <div className="tracking-progress">
                {STEPS.map((step, index) => {
                  const currentIndex = STEPS.indexOf(packageInfo.status);
                  const isReached = index <= currentIndex;
                  const isCurrent = index === currentIndex;
                  return (
                    <div
                      className={`tracking-step ${isReached ? 'reached' : 'future'} ${isCurrent ? 'current' : ''}`}
                      key={step}
                    >
                      <span>{index + 1}</span>
                      <small>{step.replaceAll('_', ' ')}</small>
                    </div>
                  );
                })}
              </div>
            )}

            {(['FAILED', 'RETURNED'].includes(packageInfo.status)) && (
              <div className="tracking-exception">
                <strong>{packageInfo.status}</strong>
                <span>
                  {packageInfo.status === 'FAILED'
                    ? 'The courier was unable to complete this attempt.'
                    : 'The package has been returned to the depot.'}
                </span>
              </div>
            )}

            <dl className="tracking-details">
              <div><dt>Shop</dt><dd>{packageInfo.shopName}</dd></div>
              <div><dt>City</dt><dd>{packageInfo.city}</dd></div>
              <div><dt>Last update</dt><dd>{new Date(packageInfo.updatedAt).toLocaleString()}</dd></div>
            </dl>

            <section className="tracking-live-map">
              <div className="tracking-map-header">
                <h2>Live delivery location</h2>
                {liveLocation?.lastLocationAt && (
                  <span>Updated {new Date(liveLocation.lastLocationAt).toLocaleTimeString()}</span>
                )}
              </div>
              {packageInfo.destination || liveLocation ? (
                <>
                  <TrackingRouteMap
                    destination={packageInfo.destination}
                    courierLocation={liveLocation}
                  />
                  {!packageInfo.destination && (
                    <p className="tracking-map-coordinates">
                      Destination coordinates are missing; showing the courier’s last known position only.
                    </p>
                  )}
                  {liveLocation ? (
                    <p className="tracking-map-coordinates">
                      Courier position: {Number(liveLocation.latitude).toFixed(5)}, {Number(liveLocation.longitude).toFixed(5)}
                      {liveLocation.isLive === false || packageInfo.status !== 'IN_TRANSIT'
                        ? ' · Last known location'
                        : ' · Live'}
                    </p>
                  ) : (
                    <p className="tracking-map-coordinates">
                      Showing the destination area until the courier shares GPS data.
                    </p>
                  )}
                </>
              ) : (
                <div className="empty-state-card">
                  Map coordinates are not available for this package yet.
                </div>
              )}
            </section>

            {packageInfo.attempts.length > 0 && (
              <div className="tracking-attempts">
                <h2>Delivery activity</h2>
                {packageInfo.attempts.map((attempt, index) => (
                  <div className="tracking-attempt" key={`${attempt.attemptedAt}-${index}`}>
                    <strong>{attempt.result}</strong>
                    {attempt.failureReason && <span>{attempt.failureReason}</span>}
                    <time>{new Date(attempt.attemptedAt).toLocaleString()}</time>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
