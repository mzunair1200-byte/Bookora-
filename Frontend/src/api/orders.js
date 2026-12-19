import { apiClient } from './client';

export const addToCart = async (bookId, quantity = 1) => {
  const response = await apiClient.post('/orders/cart', {
    book_id: bookId,
    quantity,
  });
  return response.data;
};

export const checkoutCart = async () => {
  const response = await apiClient.post('/orders/checkout');
  return response.data;
};

export const getOrderHistory = async () => {
  const response = await apiClient.get('/orders/history');
  return response.data;
};
