import { useState } from 'react';
import { trackPackage } from '../api/courierApi';
import BrandMark from '../components/BrandMark';

const STEPS = ['RECEIVED', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'];

export default function TrackingPage() {
  const [trackingNumber, setTrackingNumber] = useState('');
  const [packageInfo, setPackageInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setPackageInfo(null);
    try {
      const data = await trackPackage(trackingNumber);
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
              <span className={`status-badge status-${packageInfo.status.toLowerCase()}`}>
                {packageInfo.status}
              </span>
            </div>

            {STEPS.includes(packageInfo.status) && (
              <div className="tracking-progress">
                {STEPS.map((step, index) => {
                  const currentIndex = STEPS.indexOf(packageInfo.status);
                  return (
                    <div className={index <= currentIndex ? 'tracking-step active' : 'tracking-step'} key={step}>
                      <span>{index + 1}</span>
                      <small>{step.replaceAll('_', ' ')}</small>
                    </div>
                  );
                })}
              </div>
            )}

            <dl className="tracking-details">
              <div><dt>Shop</dt><dd>{packageInfo.shopName}</dd></div>
              <div><dt>City</dt><dd>{packageInfo.city}</dd></div>
              <div><dt>Last update</dt><dd>{new Date(packageInfo.updatedAt).toLocaleString()}</dd></div>
            </dl>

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
