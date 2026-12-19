import { apiClient } from './client';

// Admin-only calls. The backend checks is_admin on every one of these.
export const getStats = async () => (await apiClient.get('/admin/stats')).data;
export const getAllOrders = async (limit = 50) => (await apiClient.get('/admin/orders', { params: { limit } })).data;
export const getUsers = async () => (await apiClient.get('/admin/users')).data;
export const setAdmin = async (userId, isAdmin) =>
  (await apiClient.patch(`/admin/users/${userId}`, { is_admin: isAdmin })).data;

export const getAllBooks = async () => (await apiClient.get('/books/', { params: { limit: 200 } })).data;
export const createBook = async (book) => (await apiClient.post('/books/', book)).data;
export const updateBook = async (id, changes) => (await apiClient.patch(`/books/${id}`, changes)).data;
export const deleteBook = async (id) => apiClient.delete(`/books/${id}`);
export const backfillCovers = async () => (await apiClient.post('/books/covers/backfill')).data;

/** Turn an API error into one readable sentence (FastAPI sends a list for validation errors). */
export function errorText(e, fallback) {
  const d = e?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0]) {
    const field = d[0].loc?.[d[0].loc.length - 1];
    return field ? `${String(field).replace('_', ' ')}: ${d[0].msg}` : d[0].msg;
  }
  return fallback;
}
