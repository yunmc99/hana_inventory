import * as SecureStore from 'expo-secure-store';

/** Small values kept on this phone. The login token goes into the phone's keychain. */
export const keep = {
  get: (key: string): string | null => SecureStore.getItem(key),
  set: (key: string, value: string) => SecureStore.setItem(key, value),
  drop: (key: string) => void SecureStore.deleteItemAsync(key),
};
