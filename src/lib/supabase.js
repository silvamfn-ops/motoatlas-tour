import { createClient } from '@supabase/supabase-js';

const URL_STORAGE_KEY = 'ma_tour_supabase_url';
const KEY_STORAGE_KEY = 'ma_tour_supabase_anon_key';

let cachedClient = null;
let cachedSignature = '';

export function applyMagicLinkIfPresent() {
  try {
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    const rawParams = hash.includes('?')
      ? hash.split('?')[1]
      : hash.startsWith('#')
      ? hash.slice(1)
      : search.startsWith('?')
      ? search.slice(1)
      : '';

    if (!rawParams) return false;
    const params = new URLSearchParams(rawParams);
    const sbUrl = (params.get('sb_url') || params.get('url') || '').trim();
    const sbKey = (params.get('sb_key') || params.get('key') || params.get('anon') || '').trim();

    if (sbUrl && sbKey) {
      saveSupabaseConfig(sbUrl, sbKey);
      const cleanUrl = window.location.origin + window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
      return true;
    }
  } catch (e) {
    console.warn('Erro ao ler Link Mágico:', e);
  }
  return false;
}

export function getSupabaseConfig() {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (envUrl && envKey) {
    return { url: envUrl, key: envKey, isFromEnv: true };
  }
  const url = (localStorage.getItem(URL_STORAGE_KEY) || '').trim().replace(/\/+$/, '');
  const key = (localStorage.getItem(KEY_STORAGE_KEY) || '').trim();
  return { url, key, isFromEnv: false };
}

export function saveSupabaseConfig(url, key) {
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '');
  const cleanKey = String(key || '').trim().replace(/\s+/g, '');
  localStorage.setItem(URL_STORAGE_KEY, cleanUrl);
  localStorage.setItem(KEY_STORAGE_KEY, cleanKey);
  cachedClient = null;
  cachedSignature = '';
}

export function clearSupabaseConfig() {
  localStorage.removeItem(URL_STORAGE_KEY);
  localStorage.removeItem(KEY_STORAGE_KEY);
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseClient() {
  const { url, key } = getSupabaseConfig();
  if (!url || !key) return null;
  const sig = `${url}::${key}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }
  cachedClient = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  cachedSignature = sig;
  return cachedClient;
}
