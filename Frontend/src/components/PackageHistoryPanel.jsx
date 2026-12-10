export default function PackageHistoryPanel({ history, onClose }) {
  if (!history) return null;

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>
          Attempt History —{' '}
          <span className="mono">{history.package.trackingNumber}</span> (
          {history.package.status})
        </h2>
        <button
          type="button"
          className="btn-sm btn-outline"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div className="table-wrap">
        {history.attempts.length === 0 ? (
          <p className="empty-state">No delivery attempts recorded yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Courier</th>
                <th>Result</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {history.attempts.map((attempt) => (
                <tr key={attempt.id}>
                  <td>{new Date(attempt.attemptedAt).toLocaleString()}</td>
                  <td>{attempt.courier?.name || '—'}</td>
                  <td>
                    <span
                      className={`badge ${
                        attempt.result === 'DELIVERED'
                          ? 'badge-green'
                          : 'badge-red'
                      }`}
                    >
                      {attempt.result}
                    </span>
                  </td>
                  <td>{attempt.failureReason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
