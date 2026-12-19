import axios from 'axios';
import { Platform } from 'react-native';
import { getItem } from './storage';

// API base URL. Set EXPO_PUBLIC_API_URL in Frontend/.env (see .env.example), e.g. your
// PC's LAN IP when testing on a real phone. Expo inlines EXPO_PUBLIC_* vars at build
// time, so restart `expo start` after changing it.
// Without it we fall back to sensible local-dev defaults per platform.
const getApiUrl = () => {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, ''); // drop trailing slash
  if (Platform.OS === 'android') return 'http://10.0.2.2:8000'; // Android emulator -> host machine
  return 'http://127.0.0.1:8000'; // web / iOS simulator on the same machine
};

export const API_URL = getApiUrl();

export const getWsUrl = () => API_URL.replace(/^http:\/\//, 'ws://').replace(/^https:\/\//, 'wss://');

export const getToken = () => getItem('token');

export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(async (config) => {
  try {
    const token = await getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (error) {
    console.warn('Failed to get token for request', error);
  }
  return config;
});
