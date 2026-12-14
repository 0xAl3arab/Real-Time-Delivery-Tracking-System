import { useEffect, useState } from 'react';
import {
  createPackage,
  deletePackage,
  getPackageHistory,
  getPackages,
  updatePackageCoordinates,
  updatePackage,
} from '../api/packagesApi';
import { getShops } from '../api/shopsApi';
import AdminLayout from '../components/AdminLayout';
import PackageHistoryPanel from '../components/PackageHistoryPanel';
import Pagination from '../components/Pagination';

const EMPTY_FORM = {
  shopId: '',
  customerName: '',
  customerPhone: '',
  address: '',
  city: '',
  latitude: '',
  longitude: '',
  description: '',
  weightKg: '',
  productPrice: '0',
  amountToCollect: '',
};

function buildTrackingWhatsAppUrl(pkg) {
  let phone = String(pkg.customerPhone || '').replace(/\D/g, '');
  if (phone.startsWith('00')) phone = phone.slice(2);
  if (phone.startsWith('0')) phone = `212${phone.slice(1)}`;
  if (!phone || phone.length < 10) return null;

  const publicTrackingUrl = import.meta.env.VITE_PUBLIC_TRACKING_URL || window.location.origin;
  const trackingUrl = new URL('/track', publicTrackingUrl);
  trackingUrl.searchParams.set('trackingNumber', pkg.trackingNumber);
  const message = `Bonjour ${pkg.customerName}, votre colis est enregistré. Numéro de suivi : ${pkg.trackingNumber}. Suivez-le ici : ${trackingUrl}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export default function PackagesPage() {
  const [packages, setPackages] = useState([]);
  const [shops, setShops] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  const [statusFilter, setStatusFilter] = useState('');
  const [shopFilter, setShopFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [selectedPkg, setSelectedPkg] = useState(null);
  const [editingPkg, setEditingPkg] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [history, setHistory] = useState(null);
  const [coordinateForm, setCoordinateForm] = useState({ latitude: '', longitude: '' });
  const [savingCoordinates, setSavingCoordinates] = useState(false);
  const [createdPackage, setCreatedPackage] = useState(null);
  const [sendTrackingOnWhatsApp, setSendTrackingOnWhatsApp] = useState(true);

  async function loadActiveShops() {
    try {
      const data = await getShops({ isActive: true, limit: 100 });
      setShops(data.shops);
    } catch {
      // Errors on package actions will surface in main alert
    }
  }

  async function loadPackages(targetPage = page) {
    try {
      setLoading(true);
      setError('');
      const data = await getPackages({
        status: statusFilter || undefined,
        shopId: shopFilter || undefined,
        city: cityFilter.trim() || undefined,
        search: search.trim() || undefined,
        page: targetPage,
        limit: 10,
      });
      setPackages(data.packages);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadActiveShops();
  }, []);

  useEffect(() => {
    loadPackages(page);
  }, [statusFilter, shopFilter, page]);

  function handleFilterSubmit(e) {
    e.preventDefault();
    setPage(1);
    loadPackages(1);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);

    try {
      const payload = {
        shopId: Number(form.shopId),
        customerName: form.customerName,
        customerPhone: form.customerPhone,
        address: form.address,
        city: form.city,
        weightKg: Number(form.weightKg),
        productPrice: Number(form.productPrice || 0),
        paymentMethod: 'COD',
        amountToCollect: Number(form.amountToCollect),
        description: form.description || undefined,
        latitude: form.latitude === '' ? undefined : Number(form.latitude),
        longitude: form.longitude === '' ? undefined : Number(form.longitude),
      };

      const data = await createPackage(payload);
      setForm(EMPTY_FORM);
      setCreatedPackage(data.package);
      setSendTrackingOnWhatsApp(true);
      setCoordinateForm({ latitude: '', longitude: '' });
      setMessage(
        `Package registered with tracking number ${data.package.trackingNumber}.`
      );
      await loadPackages(1);
      setPage(1);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(pkg) {
    setEditingPkg(pkg);
    setSelectedPkg(null);
    setEditForm({
      customerName: pkg.customerName,
      customerPhone: pkg.customerPhone,
      address: pkg.address,
      city: pkg.city,
      latitude: pkg.latitude ?? '',
      longitude: pkg.longitude ?? '',
      description: pkg.description || '',
      weightKg: String(pkg.weightKg),
      productPrice: String(pkg.productPrice),
      amountToCollect: String(pkg.amountToCollect),
    });
    setError('');
    setMessage('');
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    setError('');
    setMessage('');

    try {
      const payload = {
        customerName: editForm.customerName,
        customerPhone: editForm.customerPhone,
        address: editForm.address,
        city: editForm.city,
        latitude: editForm.latitude === '' ? null : Number(editForm.latitude),
        longitude: editForm.longitude === '' ? null : Number(editForm.longitude),
        description: editForm.description,
        weightKg: Number(editForm.weightKg),
        productPrice: Number(editForm.productPrice),
        amountToCollect: Number(editForm.amountToCollect),
      };

      const data = await updatePackage(editingPkg.id, payload);
      setPackages((prev) =>
        prev.map((item) => (item.id === editingPkg.id ? data.package : item))
      );
      setEditingPkg(null);
      setMessage(`Updated package ${data.package.trackingNumber}.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(pkg) {
    if (!window.confirm(`Delete package ${pkg.trackingNumber}?`)) {
      return;
    }

    setError('');
    setMessage('');

    try {
      await deletePackage(pkg.id);
      if (selectedPkg?.id === pkg.id) setSelectedPkg(null);
      setMessage(`Deleted package ${pkg.trackingNumber}.`);
      await loadPackages(page);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleViewHistory(pkg) {
    setError('');
    try {
      const data = await getPackageHistory(pkg.id);
      setHistory(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveCoordinates(e) {
    e.preventDefault();
    if (!selectedPkg) return;
    setError('');
    setMessage('');
    setSavingCoordinates(true);
    try {
      const data = await updatePackageCoordinates(selectedPkg.id, {
        latitude: Number(coordinateForm.latitude),
        longitude: Number(coordinateForm.longitude),
      });
      setSelectedPkg((current) => ({ ...current, ...data.package }));
      await loadPackages(page);
      setMessage(`Destination coordinates updated for ${data.package.trackingNumber}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingCoordinates(false);
    }
  }

  function sendTrackingMessage(pkg) {
    const whatsappUrl = buildTrackingWhatsAppUrl(pkg);
    if (!whatsappUrl) {
      setError('Numéro de téléphone invalide. Vérifiez le numéro client (format international, ex. +2126XXXXXXXX).');
      return;
    }
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <AdminLayout
      title="Packages"
      subtitle="Register incoming shop packages and manage warehouse inventory."
    >
      {error && <div className="alert-error">{error}</div>}
      {message && <div className="alert-success">{message}</div>}
      {createdPackage && sendTrackingOnWhatsApp && (
        <div className="form-actions">
          <strong>Tracking code: <span className="mono">{createdPackage.trackingNumber}</span></strong>
        <button type="button" className="btn-sm btn-outline" onClick={() => sendTrackingMessage(createdPackage)}>
          Ouvrir WhatsApp pour envoyer le suivi
        </button>
        <button type="button" className="btn-sm btn-outline" onClick={() => setSendTrackingOnWhatsApp(false)}>
          Dismiss
        </button>
        </div>
      )}

      <PackageHistoryPanel history={history} onClose={() => setHistory(null)} />

      <section className="panel">
        <div className="panel-header">
          <h2>Register Package</h2>
          <span className="badge badge-neutral">COD Only</span>
        </div>
        <div className="panel-body">
          <form onSubmit={handleCreate} className="form-grid">
            <div className="field">
              <label>Shop</label>
              <select
                value={form.shopId}
                onChange={(e) => setForm({ ...form, shopId: e.target.value })}
                required
              >
                <option value="">Select active shop...</option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Customer name</label>
              <input
                type="text"
                value={form.customerName}
                onChange={(e) =>
                  setForm({ ...form, customerName: e.target.value })
                }
                placeholder="Sara Mansouri"
                required
              />
            </div>
            <div className="field">
              <label>Customer phone</label>
              <input
                type="text"
                value={form.customerPhone}
                onChange={(e) =>
                  setForm({ ...form, customerPhone: e.target.value })
                }
                placeholder="+212 611 223 344"
                required
              />
            </div>
            <div className="field">
              <label>City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Casablanca"
                required
              />
            </div>
            <div className="field field-wide">
              <label>Delivery address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="45 Rue Abdelmoumen, Apt 4"
                required
              />
            </div>
            <div className="field">
              <label>Weight (kg)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={form.weightKg}
                onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                placeholder="1.5"
                required
              />
            </div>
            <div className="field">
              <label>Product price</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.productPrice}
                onChange={(e) =>
                  setForm({ ...form, productPrice: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label>Amount to collect (COD)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.amountToCollect}
                onChange={(e) =>
                  setForm({ ...form, amountToCollect: e.target.value })
                }
                placeholder="250.00"
                required
              />
            </div>
            <div className="field">
              <label>Latitude (optional)</label>
              <input
                type="number"
                step="any"
                min="-90"
                max="90"
                value={form.latitude}
                onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                placeholder="33.5731"
              />
            </div>
            <div className="field">
              <label>Longitude (optional)</label>
              <input
                type="number"
                step="any"
                min="-180"
                max="180"
                value={form.longitude}
                onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                placeholder="-7.5898"
              />
            </div>
            <div className="field field-wide">
              <label>Description (optional)</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Fragile electronics box"
              />
            </div>
            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? 'Registering...' : 'Register Package'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {selectedPkg && (
        <section className="panel">
          <div className="panel-header">
            <h2>
              Package <span className="mono">{selectedPkg.trackingNumber}</span>
            </h2>
            <button
              type="button"
              className="btn-sm btn-outline"
              onClick={() => setSelectedPkg(null)}
            >
              Close
            </button>
          </div>
          <dl className="details-list">
            <div className="details-row">
              <dt>Shop</dt>
              <dd>{selectedPkg.shop?.name}</dd>
            </div>
            <div className="details-row">
              <dt>Customer</dt>
              <dd>
                {selectedPkg.customerName} ({selectedPkg.customerPhone})
              </dd>
            </div>
            <div className="details-row">
              <dt>Address</dt>
              <dd>
                {selectedPkg.address}, {selectedPkg.city}
              </dd>
            </div>
            <div className="details-row">
              <dt>Coordinates</dt>
              <dd>
                {selectedPkg.latitude !== null && selectedPkg.longitude !== null
                  ? `${selectedPkg.latitude}, ${selectedPkg.longitude}`
                  : 'Not provided'}
              </dd>
            </div>
            <div className="details-row">
              <dt>Weight & COD</dt>
              <dd>
                {selectedPkg.weightKg} kg — Collect {selectedPkg.amountToCollect}{' '}
                ({selectedPkg.paymentMethod})
              </dd>
            </div>
            <div className="details-row">
              <dt>Description</dt>
              <dd>{selectedPkg.description || '—'}</dd>
            </div>
          </dl>
          {selectedPkg.latitude == null || selectedPkg.longitude == null ? (
            <form className="form-grid" onSubmit={handleSaveCoordinates}>
              <div className="field">
                <label htmlFor="package-latitude">Destination latitude</label>
                <input
                  id="package-latitude"
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  value={coordinateForm.latitude}
                  onChange={(e) => setCoordinateForm({ ...coordinateForm, latitude: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="package-longitude">Destination longitude</label>
                <input
                  id="package-longitude"
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  value={coordinateForm.longitude}
                  onChange={(e) => setCoordinateForm({ ...coordinateForm, longitude: e.target.value })}
                  required
                />
              </div>
              <div className="form-actions">
                <button type="submit" className="btn-primary" disabled={savingCoordinates}>
                  {savingCoordinates ? 'Saving...' : 'Save destination coordinates'}
                </button>
              </div>
            </form>
          ) : null}
        </section>
      )}

      {editingPkg && (
        <section className="panel">
          <div className="panel-header">
            <h2>
              Edit <span className="mono">{editingPkg.trackingNumber}</span>
            </h2>
            <button
              type="button"
              className="btn-sm btn-outline"
              onClick={() => setEditingPkg(null)}
            >
              Cancel
            </button>
          </div>
          <div className="panel-body">
            <form onSubmit={handleSaveEdit} className="form-grid">
              <div className="field">
                <label>Customer name</label>
                <input
                  type="text"
                  value={editForm.customerName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, customerName: e.target.value })
                  }
                  required
                />
              </div>
              <div className="field">
                <label>Customer phone</label>
                <input
                  type="text"
                  value={editForm.customerPhone}
                  onChange={(e) =>
                    setEditForm({ ...editForm, customerPhone: e.target.value })
                  }
                  required
                />
              </div>
              <div className="field">
                <label>City</label>
                <input
                  type="text"
                  value={editForm.city}
                  onChange={(e) =>
                    setEditForm({ ...editForm, city: e.target.value })
                  }
                  required
                />
              </div>
              <div className="field field-wide">
                <label>Address</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) =>
                    setEditForm({ ...editForm, address: e.target.value })
                  }
                  required
                />
              </div>
              <div className="field">
                <label>Weight (kg)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={editForm.weightKg}
                  onChange={(e) =>
                    setEditForm({ ...editForm, weightKg: e.target.value })
                  }
                  required
                />
              </div>
              <div className="field">
                <label>Amount to collect</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editForm.amountToCollect}
                  onChange={(e) =>
                    setEditForm({ ...editForm, amountToCollect: e.target.value })
                  }
                  required
                />
              </div>
              <div className="form-actions">
                <button type="submit" className="btn-primary">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2>Packages ({pagination.total})</h2>
          <form onSubmit={handleFilterSubmit} className="filter-bar">
            <input
              type="text"
              placeholder="Search tracking # or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <input
              type="text"
              placeholder="City..."
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
            />
            <select
              value={shopFilter}
              onChange={(e) => {
                setShopFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All shops</option>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="RECEIVED">RECEIVED</option>
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="PICKED_UP">PICKED_UP</option>
              <option value="IN_TRANSIT">IN_TRANSIT</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="FAILED">FAILED</option>
              <option value="RETURNED">RETURNED</option>
            </select>
            <button type="submit" className="btn-sm btn-outline">
              Apply
            </button>
          </form>
        </div>

        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading packages...</p>
          ) : packages.length === 0 ? (
            <p className="empty-state">No packages found.</p>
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
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {packages.map((pkg) => {
                  const isReceived = pkg.status === 'RECEIVED';
                  return (
                    <tr key={pkg.id}>
                      <td className="mono">{pkg.trackingNumber}</td>
                      <td>{pkg.shop?.name || '—'}</td>
                      <td>{pkg.customerName}</td>
                      <td>{pkg.city}</td>
                      <td>{pkg.amountToCollect}</td>
                      <td>
                        <span className="badge badge-neutral">{pkg.status}</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => {
                              setSelectedPkg(pkg);
                              setCoordinateForm({
                                latitude: pkg.latitude ?? '',
                                longitude: pkg.longitude ?? '',
                              });
                              setEditingPkg(null);
                            }}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => handleViewHistory(pkg)}
                          >
                            History
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => sendTrackingMessage(pkg)}
                          >
                            WhatsApp
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            disabled={!isReceived}
                            onClick={() => startEdit(pkg)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-danger-outline"
                            disabled={!isReceived}
                            onClick={() => handleDelete(pkg)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          onPageChange={setPage}
        />
      </section>
    </AdminLayout>
  );
}
