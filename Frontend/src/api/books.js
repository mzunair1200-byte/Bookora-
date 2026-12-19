import { apiClient } from './client';

export const getBooks = async (params = {}) => {
  const response = await apiClient.get('/books/', { params });
  return response.data;
};

export const getBookDetail = async (id) => {
  const response = await apiClient.get(`/books/${id}`);
  return response.data;
};
