import React, { createContext, useState, useEffect } from 'react';
import { getItem, setItem, removeItem } from '../api/storage';
import { loginUser, getMe, updateMe } from '../api/auth';

export const AuthContext = createContext();

// Token storage (SecureStore on devices, localStorage on web)
const setToken = (token) => setItem('token', token);
const getToken = () => getItem('token');
const removeToken = () => removeItem('token');

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadUser();
  }, []);

  const loadUser = async () => {
    try {
      const token = await getToken();
      if (token) {
        const userData = await getMe();
        setUser(userData);
      }
    } catch (e) {
      console.error('Session expired or error loading user:', e);
      await removeToken();
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    const data = await loginUser(email, password);
    await setToken(data.access_token);
    await loadUser();
  };

  const updateProfile = async (changes) => {
    const saved = await updateMe(changes);
    setUser(saved);
    return saved;
  };

  const logout = async () => {
    await removeToken();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
};
