import { useEffect, useState } from 'react';
import { getPublicTrackingInfo } from '../api/courierApi';
import BrandMark from '../components/BrandMark';
import TrackingRouteMap from '../components/TrackingRouteMap';
import { trackingSocket } from '../realtime';


//define the normal package journey and a helper that styles each step in the progress bar
const STEPS = ['RECEIVED', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'];

function getStepClassName(isReached, isCurrent) {
  let className = 'tracking-step';
  className += isReached ? ' reached' : ' future';
  if (isCurrent) className += ' current';
  return className;
}

export default function TrackingPage() {
  const [trackingNumber, setTrackingNumber] = useState('');
  const [packageInfo, setPackageInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [liveLocation, setLiveLocation] = useState(null);
  const [socketConnected, setSocketConnected] = useState(trackingSocket.connected);
 // work out which progress step is active (-1 for FAILED/RETURNED or no package
  const currentStepIndex = packageInfo ? STEPS.indexOf(packageInfo.status) : -1;

  useEffect(() => {
    function onConnect() {
      setSocketConnected(true);
    }
    function onDisconnect() {
      setSocketConnected(false);
    }
    //.on('connect', ...): Listen for the connect event.
    trackingSocket.on('connect', onConnect);
    trackingSocket.on('disconnect', onDisconnect);
    return () => {
      //to prevent old listeners 
      trackingSocket.off('connect', onConnect);
      trackingSocket.off('disconnect', onDisconnect);
    };
  }, []);


  useEffect(() => {
    //?. optionalchaining no errors if undefined or null
    if (!packageInfo?.trackingNumber) return undefined;
    
    //The current value of packageInfo

    function onStatus(update) {
      setPackageInfo((current) => {
        if (!current || current.trackingNumber !== update.trackingNumber) {
          return current;
        }
        return { ...current, status: update.status, updatedAt: update.updatedAt };
      });
      if (update.status !== 'IN_TRANSIT') setLiveLocation(null);
    }

    function onLocation(update) {
      setLiveLocation({
        latitude: update.latitude,
        longitude: update.longitude,
        lastLocationAt: update.lastLocationAt,//time of last loc
      });
    }
    //socker cleint instance Sends an event to the server.
    trackingSocket.emit(
      'tracking:subscribe',
      { trackingNumber: packageInfo.trackingNumber },
      //callback function to handle the server response
      (response) => {
        if (response?.ok && response.location) setLiveLocation(response.location);
        if (response && !response.ok) setError(response.error);
      }
    );
    //registers listeners that wait for server events
    trackingSocket.on('tracking:status', onStatus);
    trackingSocket.on('tracking:location', onLocation);
    //clearn up funct
    return () => {
      //unssub and stop tracking after changing the num 
      //send to backend
      trackingSocket.emit('tracking:unsubscribe', {
        trackingNumber: packageInfo.trackingNumber,
      });
      //we only want to remove the listener registered by this effect, not every listener for that event.
      trackingSocket.off('tracking:status', onStatus);
      trackingSocket.off('tracking:location', onLocation);
    };
  }, [packageInfo?.trackingNumber]);





  //Because we need to send a request to the backend and wait for its response. This operation takes time.
  async function handleSubmit(e) {
    //no refresh
    e.preventDefault();
    setLoading(true);
    setError('');
    setPackageInfo(null);
    try {
      const data = await getPublicTrackingInfo(trackingNumber);
      
      setLiveLocation(data.package.courierLocation || null);
      //courrier location initialisation optional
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
                  const isReached = index <= currentStepIndex;
                  const isCurrent = index === currentStepIndex;
                  return (
                    <div
                      className={getStepClassName(isReached, isCurrent)}
                      key={step}
                    >
                      <span>{index + 1}</span>
                      <small>{step.replaceAll('_', ' ')}</small>
                    </div>
                  );
                })}
              </div>
            )}

            {['FAILED', 'RETURNED'].includes(packageInfo.status) && (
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
              {packageInfo.courierAssigned && (
                <>
                  <div><dt>Delivery courier</dt><dd>{packageInfo.courierName || 'Name not available'}</dd></div>
                  <div>
                    <dt>Courier phone</dt>
                    <dd>
                      {packageInfo.courierPhone ? (
                        <a href={`tel:${packageInfo.courierPhone}`}>{packageInfo.courierPhone}</a>
                      ) : 'Not available'}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            {packageInfo.courierAssigned ? (
              <section className="tracking-live-map">
                <div className="tracking-map-header">
                  <h2>Live delivery location</h2>
                  {liveLocation?.lastLocationAt && (
                    <span>Updated {new Date(liveLocation.lastLocationAt).toLocaleTimeString()}</span>
                  )}
                </div>
                {packageInfo.destination ? (
                  <>
                    <TrackingRouteMap
                      destination={packageInfo.destination}
                      courierLocation={liveLocation}
                    />
                    {liveLocation ? (
                      <p className="tracking-map-coordinates">
                        Courier position: {liveLocation.latitude.toFixed(5)}, {liveLocation.longitude.toFixed(5)}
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
            ) : (
              <div className="empty-state-card">
                Courier details and the map will appear after a courier is assigned.
              </div>
            )}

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
