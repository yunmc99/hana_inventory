import { focusManager, onlineManager, QueryCache, QueryClient } from '@tanstack/react-query';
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
const listen = (tell: () => void) => (listeners.add(tell), () => void listeners.delete(tell));
const tellAll = () => listeners.forEach((tell) => tell());
function setToken(next: string | null) {
  token = next;
  if (next) keep.set(TOKEN, next);
  else keep.drop(TOKEN);
  tellAll();
}

const unanswered = (error: Error) => (error as ApiError).code === 'offline';

export const queries = new QueryClient({
  queryCache: new QueryCache({ onError: (error) => void (unanswered(error) && lose()) }),
  defaultOptions: {
    queries: { refetchInterval: 15_000, networkMode: 'always', retry: (n, error) => n < 1 && !lost && unanswered(error), retryDelay: 1500 },
    mutations: { networkMode: 'always' },
  },
});

export const signIn = (next: string) => setToken(next);
/** Forgets this phone's login. Nothing of the shop stays behind on the phone. */
export function signOut() {
  setToken(null);
  queries.clear();
  api.forget();
}

export const useSignedIn = () => useSyncExternalStore(listen, () => token !== null);

/** On the web the page and the server share an address. On a phone in development the server runs on the computer that sent the app. */
function serverUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (Platform.OS === 'web') return '';
  return `http://${Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'}:8080`;
}

export const api = createApi({ baseUrl: serverUrl(), getToken: () => token, onSignedOut: signOut, onSilent: () => void lose(), newId });

if (Platform.OS !== 'web') {
  // The shop's wifi may reach our server without reaching the internet, so only the connection itself counts.
  onlineManager.setEventListener((set) => NetInfo.addEventListener((state) => set(state.isConnected !== false)));
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}

/** How often the server did not answer since the screen was last known to be true. */
let lost = 0;
let hurry = () => {};
onlineManager.subscribe((online) => (online ? hurry() : void lose()));

/**
 * The phone, the wifi or the server stopped answering. Nothing can be changed until everything on the
 * screen has been read again: a change whose answer got lost may be in there, and so may another phone's.
 */
async function lose() {
  if (lost++) return;
  tellAll();
  for (let n = 1, before = 0; lost !== before; n++) {
    await Promise.race([new Promise((done) => setTimeout(done, Math.min(n, 3) * 1000)), new Promise<void>((done) => (hurry = done))]);
    const now = lost;
    if (await readAgain()) before = now;
  }
  lost = 0;
  tellAll();
}

async function readAgain(): Promise<boolean> {
  try {
    await api.get('/health');
    await queries.refetchQueries({ type: 'active' }, { throwOnError: true });
    return true;
  } catch (error) {
    // A refusal is an answer too, for example for a product that is gone.
    const { status } = error as ApiError;
    return status >= 400 && status < 500;
  }
}

/** False from the moment an answer is missing until the numbers on the screen are fresh again. */
export const useOnline = () => useSyncExternalStore(listen, () => !lost);
