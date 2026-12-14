import { useEffect, useState } from 'react';
import {
  createCourier,
  getCourierActivePackages,
  getCourierMonitoring,
  resetCourierPassword,
  updateCourier,
  updateCourierStatus,
} from '../api/couriersApi';
import AdminLayout from '../components/AdminLayout';
import CourierMapPanel from '../components/CourierMapPanel';

const EMPTY_FORM = { name: '', email: '', phone: '', password: '' };

export default function CouriersPage() {
  const [couriers, setCouriers] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '' });

  const [resetId, setResetId] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const [activePackagesCourier, setActivePackagesCourier] = useState(null);
  const [activePackages, setActivePackages] = useState([]);
  const [mapCourier, setMapCourier] = useState(null);

  async function loadCouriers() {
    try {
      setLoading(true);
      setError('');
      const data = await getCourierMonitoring();
      setCouriers(data.couriers);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCouriers();
  }, []);

  const filteredCouriers = couriers.filter((c) => {
    if (filter === 'active') return c.isActive;
    if (filter === 'inactive') return !c.isActive;
    return true;
  });

  const availableLocationCouriers = couriers.filter(
    (c) => c.locationStatus === 'AVAILABLE' || c.locationStatus === 'STALE'
  );

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);

    try {
      const data = await createCourier(form);
      setForm(EMPTY_FORM);
      setMessage(`Courier "${data.courier.name}" created.`);
      await loadCouriers();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(courier) {
    setEditingId(courier.id);
    setEditForm({ name: courier.name, phone: courier.phone || '' });
    setResetId(null);
    setError('');
    setMessage('');
  }

  async function handleSaveEdit(id) {
    setError('');
    setMessage('');

    try {
      const data = await updateCourier(id, editForm);
      setCouriers((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, ...data.courier } : item
        )
      );
      setEditingId(null);
      setMessage(`Updated "${data.courier.name}".`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleStatus(courier) {
    setError('');
    setMessage('');

    try {
      const data = await updateCourierStatus(courier.id, !courier.isActive);
      setMessage(
        `${data.courier.name} is now ${
          data.courier.isActive ? 'active' : 'inactive'
        }.`
      );
      await loadCouriers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleResetPassword(id) {
    setError('');
    setMessage('');

    try {
      await resetCourierPassword(id, newPassword);
      setResetId(null);
      setNewPassword('');
      setMessage('Courier password updated.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleViewActivePackages(courier) {
    setError('');
    try {
      const data = await getCourierActivePackages(courier.id);
      setActivePackagesCourier(courier);
      setActivePackages(data.packages);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AdminLayout
      title="Couriers & Monitoring"
      subtitle="Manage delivery personnel, monitor active loads, and check location status."
    >
      {error && <div className="alert-error">{error}</div>}
      {message && <div className="alert-success">{message}</div>}

      <CourierMapPanel
        courier={mapCourier}
        availableCouriers={availableLocationCouriers}
        onSelectCourier={setMapCourier}
        onClose={() => setMapCourier(null)}
      />

      <section className="panel">
        <div className="panel-header">
          <h2>Add Courier</h2>
        </div>
        <div className="panel-body">
          <form onSubmit={handleCreate} className="form-grid">
            <div className="field">
              <label>Full name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Karim Benali"
                required
              />
            </div>
            <div className="field">
              <label>Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="karim@company.com"
                required
              />
            </div>
            <div className="field">
              <label>Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+212 600 000 000"
              />
            </div>
            <div className="field">
              <label>Password (min 8 chars)</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                minLength={8}
                required
              />
            </div>
            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? 'Creating...' : 'Create Courier'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {activePackagesCourier && (
        <section className="panel">
          <div className="panel-header">
            <h2>Active Packages — {activePackagesCourier.name}</h2>
            <button
              type="button"
              className="btn-sm btn-outline"
              onClick={() => setActivePackagesCourier(null)}
            >
              Close
            </button>
          </div>
          <div className="table-wrap">
            {activePackages.length === 0 ? (
              <p className="empty-state">No active packages for this courier.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Tracking #</th>
                    <th>Shop</th>
                    <th>Customer</th>
                    <th>City</th>
                    <th>COD</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {activePackages.map((pkg) => (
                    <tr key={pkg.id}>
                      <td className="mono">{pkg.trackingNumber}</td>
                      <td>{pkg.shop?.name || '—'}</td>
                      <td>{pkg.customerName}</td>
                      <td>{pkg.city}</td>
                      <td>{pkg.amountToCollect}</td>
                      <td>
                        <span className="badge badge-neutral">{pkg.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2>Courier Monitoring ({filteredCouriers.length})</h2>
          <div className="filter-bar">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter couriers by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading couriers...</p>
          ) : filteredCouriers.length === 0 ? (
            <p className="empty-state">No couriers found.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Location</th>
                  <th>Active Load</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCouriers.map((courier) => (
                  <tr key={courier.id}>
                    <td>
                      {editingId === courier.id ? (
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(e) =>
                            setEditForm({ ...editForm, name: e.target.value })
                          }
                        />
                      ) : (
                        <div>
                          <div>{courier.name}</div>
                          <div className="sub-text">{courier.email}</div>
                        </div>
                      )}
                    </td>
                    <td>
                      {editingId === courier.id ? (
                        <input
                          type="text"
                          value={editForm.phone}
                          onChange={(e) =>
                            setEditForm({ ...editForm, phone: e.target.value })
                          }
                        />
                      ) : (
                        courier.phone || '—'
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          courier.locationStatus === 'AVAILABLE'
                            ? 'badge-green'
                            : 'badge-neutral'
                        }`}
                      >
                        {courier.locationStatus}
                      </span>
                    </td>
                    <td>
                      <strong>{courier.activePackagesCount}</strong>
                      {Object.keys(courier.statusCounts || {}).length > 0 && (
                        <div className="sub-text">
                          {Object.entries(courier.statusCounts)
                            .map(([st, cnt]) => `${st}: ${cnt}`)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          courier.isActive ? 'badge-green' : 'badge-red'
                        }`}
                      >
                        {courier.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      {editingId === courier.id ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-sm btn-primary"
                            onClick={() => handleSaveEdit(courier.id)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : resetId === courier.id ? (
                        <div className="row-actions">
                          <input
                            type="password"
                            placeholder="New password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="input-inline"
                          />
                          <button
                            type="button"
                            className="btn-sm btn-primary"
                            onClick={() => handleResetPassword(courier.id)}
                          >
                            Set
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => {
                              setResetId(null);
                              setNewPassword('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => setMapCourier(courier)}
                          >
                            Map
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => handleViewActivePackages(courier)}
                          >
                            Active
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => startEdit(courier)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => {
                              setResetId(courier.id);
                              setEditingId(null);
                              setNewPassword('');
                            }}
                          >
                            Reset Password
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => handleToggleStatus(courier)}
                          >
                            {courier.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </AdminLayout>
  );
}
