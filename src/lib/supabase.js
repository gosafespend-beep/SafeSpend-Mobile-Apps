import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import aesjs from 'aes-js';
import { createClient } from '@supabase/supabase-js';
import { guardedFetch } from './session';
import { appUserAgent } from './deviceName';

// Public anon/publishable values — safe to embed (identical to the web app's
// src/integrations/supabase/client.ts). RLS enforces all access control.
const SUPABASE_URL = 'https://qeogqvjqvafbzufanwki.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFlb2dxdmpxdmFmYnp1ZmFud2tpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk2MTAwNDksImV4cCI6MjA4NTE4NjA0OX0.H84dCTVcdwBcmliqWDhfRK9cHMfAWSae1EfNj-oAyF8';

/**
 * LargeSecureStore: encrypts the (large) Supabase session with a per-key AES-256
 * key kept in the device keystore/keychain (expo-secure-store), storing only the
 * ciphertext in AsyncStorage. Avoids SecureStore's ~2KB value cap while keeping
 * auth tokens encrypted at rest. Pattern from the Supabase Expo docs.
 */
class LargeSecureStore {
  async _encrypt(key, value) {
    const encryptionKey = Crypto.getRandomBytes(32);
    const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
    const encryptedBytes = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
    await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(encryptionKey));
    return aesjs.utils.hex.fromBytes(encryptedBytes);
  }

  async _decrypt(key, value) {
    const encryptionKeyHex = await SecureStore.getItemAsync(key);
    if (!encryptionKeyHex) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(encryptionKeyHex), new aesjs.Counter(1));
    const decryptedBytes = cipher.decrypt(aesjs.utils.hex.toBytes(value));
    return aesjs.utils.utf8.fromBytes(decryptedBytes);
  }

  // supabase-js reads the sign-in before every single request. Unlocking it each
  // time went through the phone's key store and a decryption in JavaScript, and
  // a screen that makes ten requests waited seconds for it. Read once, keep it.
  _open = {};

  async getItem(key) {
    if (!(key in this._open)) {
      const read = this._read(key);
      this._open[key] = read;
      // Nothing there may only mean the key store was not ready; look again.
      read.then((v) => { if (v == null && this._open[key] === read) delete this._open[key]; });
    }
    return this._open[key];
  }

  async _read(key) {
    try {
      const encrypted = await AsyncStorage.getItem(key);
      return encrypted ? await this._decrypt(key, encrypted) : null;
    } catch {
      return null;
    }
  }

  async setItem(key, value) {
    this._open[key] = Promise.resolve(value);
    await AsyncStorage.setItem(key, await this._encrypt(key, value));
  }

  async removeItem(key) {
    delete this._open[key];
    await SecureStore.deleteItemAsync(key);
    await AsyncStorage.removeItem(key);
  }
}

const storage = new LargeSecureStore();
let signedIn = false;
/** Told by AuthContext. While true, a request without a sign-in counts as offline. */
export const setSignedIn = (v) => { signedIn = !!v; };

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  // So that "Where you’re signed in" can name this phone.
  global: { headers: { 'User-Agent': appUserAgent() }, fetch: guardedFetch({ fetch: (...a) => fetch(...a), publicKey: SUPABASE_ANON_KEY, isSignedIn: () => signedIn }) },
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/** Drop the sign-in from this phone without asking the server. */
export const forgetSession = () => storage.removeItem(supabase.auth.storageKey);

/** The sign-in kept on this phone, even if it has expired. No network. */
export async function savedSession() {
  try {
    const s = JSON.parse(await storage.getItem(supabase.auth.storageKey));
    return s?.access_token && s?.refresh_token && s?.user ? s : null;
  } catch { return null; }
}
