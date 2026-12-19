import { apiClient } from './client';

export const getBooks = async (params = {}) => {
  const response = await apiClient.get('/books/', { params });
  return response.data;
};

export const getBookDetail = async (id) => {
  const response = await apiClient.get(`/books/${id}`);
  return response.data;
};

export const createBook = async (book) => (await apiClient.post('/books/', book)).data;

export const uploadCover = async (id, blob) => {
  const form = new FormData();
  form.append('file', blob, 'cover.jpg');
  return (await apiClient.post(`/books/${id}/cover`, form, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
};
