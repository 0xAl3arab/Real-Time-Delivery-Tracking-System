export default function CourierMapPanel({ courier, availableCouriers, onSelectCourier, onClose }) {
  const hasSelected = Boolean(courier);
  const hasLocation =
    courier &&
    ['AVAILABLE', 'STALE'].includes(courier.locationStatus) &&
    courier.latitude !== null &&
    courier.longitude !== null;

  function buildOsmEmbedUrl(lat, lng) {
    const delta = 0.015;
    const bbox = `${lng - delta},${lat - delta},${lng + delta},${lat + delta}`;
    return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
      bbox
    )}&layer=mapnik&marker=${lat},${lng}`;
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>
          Courier Location Map
          {hasSelected ? ` — ${courier.name}` : ''}
        </h2>
        <div className="filter-bar">
          {availableCouriers.length > 0 && (
            <select
              value={courier ? String(courier.id) : ''}
              onChange={(e) => {
                const selected = availableCouriers.find(
                  (c) => String(c.id) === e.target.value
                );
                if (selected) onSelectCourier(selected);
              }}
              aria-label="Select courier with available location"
            >
              <option value="">Select courier on map...</option>
              {availableCouriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {hasSelected && (
            <button
              type="button"
              className="btn-sm btn-outline"
              onClick={onClose}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="panel-body">
        {!hasSelected ? (
          availableCouriers.length === 0 ? (
            <div className="map-unavailable">
              <strong>Location not available</strong>
              <p>
                No couriers have shared their GPS coordinates yet. Once a
                courier sends a location update, it will appear here.
              </p>
            </div>
          ) : (
            <div className="map-unavailable">
              <strong>Select a courier to view on the map</strong>
              <p>
                {availableCouriers.length} courier(s) have saved GPS
                coordinates. Their timestamps show whether the position is still
                recent. Click &ldquo;Map&rdquo; on any courier row below.
              </p>
            </div>
          )
        ) : !hasLocation ? (
          <div className="map-unavailable">
            <span className="badge badge-neutral">UNAVAILABLE</span>
            <strong>Location not available for {courier.name}</strong>
            <p>
              This courier has not shared their GPS coordinates yet.
            </p>
          </div>
        ) : (
          <div className="map-container">
            <div className="map-meta">
              <span>
                <strong>Coordinates:</strong>{' '}
                <span className="mono">
                  {courier.latitude.toFixed(5)}, {courier.longitude.toFixed(5)}
                </span>
              </span>
              <span>
                <strong>{courier.locationStatus === 'STALE' ? 'Last known location:' : 'Last updated:'}</strong>{' '}
                {courier.lastLocationAt
                  ? new Date(courier.lastLocationAt).toLocaleString()
                  : '—'}
              </span>
            </div>
            <iframe
              title={`Map for ${courier.name}`}
              src={buildOsmEmbedUrl(courier.latitude, courier.longitude)}
              className="map-frame"
            />
            {courier.locationStatus === 'STALE' && (
              <p className="sub-text">This GPS position is older than 2 minutes; it is not a live location.</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
