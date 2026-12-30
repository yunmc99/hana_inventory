import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { ApiError, createApi } from './client';
import { newId } from './id';
import { keep } from './keep';

const TOKEN = 'token';
let token = keep.get(TOKEN);
const listeners = new Set<() => void>();
function setToken(next: string | null) {
  token = next;
  if (next) keep.set(TOKEN, next);
  else keep.drop(TOKEN);
  for (const tell of listeners) tell();
}

export const queries = new QueryClient({
  defaultOptions: {
    queries: { refetchInterval: 15_000, networkMode: 'always', retry: (n, error) => n < 2 && (error as ApiError).code === 'offline', retryDelay: 1500 },
    mutations: { networkMode: 'always' },
  },
});

export const signIn = (next: string) => setToken(next);
/** Forgets this phone's login. Nothing of the shop stays behind on the phone. */
export function signOut() {
  setToken(null);
  queries.clear();
}

export const useSignedIn = () =>
  useSyncExternalStore(
    (tell) => (listeners.add(tell), () => listeners.delete(tell)),
    () => token !== null,
  );

/** On the web the page and the server share an address. On a phone in development the server runs on the computer that sent the app. */
function serverUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (Platform.OS === 'web') return '';
  return `http://${Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'}:8080`;
}

export const api = createApi({ baseUrl: serverUrl(), getToken: () => token, onSignedOut: signOut, newId });

if (Platform.OS !== 'web') {
  // The shop's wifi may reach our server without reaching the internet, so only the connection itself counts.
  onlineManager.setEventListener((set) => NetInfo.addEventListener((state) => set(state.isConnected !== false)));
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}

export const useOnline = () =>
  useSyncExternalStore(
    (tell) => onlineManager.subscribe(tell),
    () => onlineManager.isOnline(),
  );
