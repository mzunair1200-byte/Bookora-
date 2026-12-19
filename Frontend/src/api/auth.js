import { apiClient } from './client';

export const loginUser = async (email, password) => {
  const formData = new FormData();
  formData.append('username', email);
  formData.append('password', password);

  const response = await apiClient.post('/auth/login', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
};

export const registerUser = async (email, password, fullName, adminSecret) => {
  const response = await apiClient.post('/auth/register', {
    email,
    password,
    full_name: fullName,
    admin_secret: adminSecret || null,
  });
  return response.data;
};

export const getMe = async () => {
  const response = await apiClient.get('/auth/me');
  return response.data;
};

export const updateMe = async (changes) => {
  const response = await apiClient.put('/auth/me', changes);
  return response.data;
};
