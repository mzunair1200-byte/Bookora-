import { apiClient } from './client';

// The cart endpoints all return the same shape: { items, item_count, total_price }
export const getCart = async () => {
  const response = await apiClient.get('/orders/cart');
  return response.data;
};

export const addToCart = async (bookId, quantity = 1) => {
  const response = await apiClient.post('/orders/cart', {
    book_id: bookId,
    quantity,
  });
  return response.data;
};

export const updateCartItem = async (bookId, quantity) => {
  const response = await apiClient.patch(`/orders/cart/${bookId}`, { quantity });
  return response.data;
};

export const removeCartItem = async (bookId) => {
  const response = await apiClient.delete(`/orders/cart/${bookId}`);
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
