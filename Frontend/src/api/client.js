import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Dynamically set API URL based on platform
const getApiUrl = () => {
  if (Platform.OS === 'web') {
    return 'http://127.0.0.1:8000'; // Safest for Web testing on the same PC
  }
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8000'; // Default for Android Emulator
  }
  // This is your computer's IP address on the Windows Mobile Hotspot.
  return 'http://192.168.137.1:8000';
};

export const getWsUrl = () => {
  const url = getApiUrl();
  return url.replace('http://', 'ws://').replace('https://', 'wss://');
};

export const apiClient = axios.create({
  baseURL: getApiUrl(),
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(async (config) => {
  try {
    let token = null;
    if (Platform.OS === 'web') {
      token = localStorage.getItem('token');
    } else {
      token = await SecureStore.getItemAsync('token');
    }
    
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (error) {
    console.warn("Failed to get token for request", error);
  }
  return config;
});
