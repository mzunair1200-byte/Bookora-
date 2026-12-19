import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Small cross-platform key/value store: SecureStore on devices, localStorage on web.
// (SecureStore keys may only contain letters, numbers, ".", "-" and "_".)
export const getItem = async (key) =>
  Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItemAsync(key);

export const setItem = async (key, value) =>
  Platform.OS === 'web' ? localStorage.setItem(key, value) : SecureStore.setItemAsync(key, value);

export const removeItem = async (key) =>
  Platform.OS === 'web' ? localStorage.removeItem(key) : SecureStore.deleteItemAsync(key);
