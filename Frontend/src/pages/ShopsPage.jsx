import { useEffect, useState } from 'react';
import {
  createShop,
  deleteShop,
  getShops,
  updateShop,
  updateShopStatus,
} from '../api/shopsApi';
import AdminLayout from '../components/AdminLayout';

const EMPTY_FORM = { name: '', phone: '', address: '' };

export default function ShopsPage() {
  const [shops, setShops] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);

  async function loadShops(targetPage = page) {
    try {
      setLoading(true);
      setError('');
      const isActive = filter === 'all' ? undefined : filter === 'active';
      const data = await getShops({
        isActive,
        search: search.trim() || undefined,
        page: targetPage,
        limit: 10,
      });
      setShops(data.shops);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadShops(page);
  }, [filter, page]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    loadShops(1);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);

    try {
      const data = await createShop(form);
      setForm(EMPTY_FORM);
      setMessage(`Shop "${data.shop.name}" created.`);
      await loadShops(1);
      setPage(1);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(shop) {
    setEditingId(shop.id);
    setEditForm({
      name: shop.name,
      phone: shop.phone,
      address: shop.address,
    });
    setError('');
    setMessage('');
  }

  async function handleSaveEdit(id) {
    setError('');
    setMessage('');

    try {
      const data = await updateShop(id, editForm);
      setShops((prev) =>
        prev.map((item) => (item.id === id ? data.shop : item))
      );
      setEditingId(null);
      setMessage(`Updated "${data.shop.name}".`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleStatus(shop) {
    setError('');
    setMessage('');

    try {
      const data = await updateShopStatus(shop.id, !shop.isActive);
      setMessage(
        `${data.shop.name} is now ${data.shop.isActive ? 'active' : 'inactive'}.`
      );
      await loadShops(page);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(shop) {
    if (!window.confirm(`Delete shop "${shop.name}"?`)) {
      return;
    }

    setError('');
    setMessage('');

    try {
      await deleteShop(shop.id);
      setMessage(`Deleted "${shop.name}".`);
      await loadShops(page);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AdminLayout
      title="Shops"
      subtitle="Manage partner shops that send packages through the company."
    >
      {error && <div className="alert-error">{error}</div>}
      {message && <div className="alert-success">{message}</div>}

      <section className="panel">
        <div className="panel-header">
          <h2>Add Shop</h2>
        </div>
        <div className="panel-body">
          <form onSubmit={handleCreate} className="form-grid">
            <div className="field">
              <label>Shop name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Atlas Electronics"
                required
              />
            </div>
            <div className="field">
              <label>Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+212 522 000 000"
                required
              />
            </div>
            <div className="field field-wide">
              <label>Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="123 Avenue Mohammed V, Casablanca"
                required
              />
            </div>
            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? 'Creating...' : 'Create Shop'}
              </button>
            </div>
          </form>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2>Shop Directory ({pagination.total})</h2>
          <div className="filter-bar">
            <form onSubmit={handleSearchSubmit} className="search-inline">
              <input
                type="text"
                placeholder="Search by shop name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="submit" className="btn-sm btn-outline">
                Search
              </button>
            </form>
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter shops by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          {loading ? (
            <p className="empty-state">Loading shops...</p>
          ) : shops.length === 0 ? (
            <p className="empty-state">No shops found.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Address</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {shops.map((shop) => (
                  <tr key={shop.id}>
                    <td>
                      {editingId === shop.id ? (
                        <input
                          type="text"
                          value={editForm.name}
                          onChange={(e) =>
                            setEditForm({ ...editForm, name: e.target.value })
                          }
                        />
                      ) : (
                        shop.name
                      )}
                    </td>
                    <td>
                      {editingId === shop.id ? (
                        <input
                          type="text"
                          value={editForm.phone}
                          onChange={(e) =>
                            setEditForm({ ...editForm, phone: e.target.value })
                          }
                        />
                      ) : (
                        shop.phone
                      )}
                    </td>
                    <td>
                      {editingId === shop.id ? (
                        <input
                          type="text"
                          value={editForm.address}
                          onChange={(e) =>
                            setEditForm({ ...editForm, address: e.target.value })
                          }
                        />
                      ) : (
                        shop.address
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          shop.isActive ? 'badge-green' : 'badge-red'
                        }`}
                      >
                        {shop.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      {editingId === shop.id ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-sm btn-primary"
                            onClick={() => handleSaveEdit(shop.id)}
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
                      ) : (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => startEdit(shop)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-outline"
                            onClick={() => handleToggleStatus(shop)}
                          >
                            {shop.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-danger-outline"
                            onClick={() => handleDelete(shop)}
                          >
                            Delete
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

        <div className="pagination-bar">
          <span className="pagination-info">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="row-actions">
            <button
              type="button"
              className="btn-sm btn-outline"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn-sm btn-outline"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </AdminLayout>
  );
}
