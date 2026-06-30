const CLIENT_ID = 'chess-web-app';
const REDIRECT_URI = `${location.origin}/auth/callback`;
const LIchess_AUTH_URL = 'https://lichess.org/oauth';
const LIchess_TOKEN_URL = 'https://lichess.org/api/token';

function base64UrlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function generateCodeVerifier(): Promise<string> {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return base64UrlEncode(array.buffer);
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(digest);
}

const STORAGE_VERIFIER = 'lichess_code_verifier';
const STORAGE_STATE = 'lichess_oauth_state';
const STORAGE_TOKEN = 'lichess_access_token';
const STORAGE_USER = 'lichess_user';
const STORAGE_PERSONAL_TOKEN = 'lichess_personal_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(STORAGE_PERSONAL_TOKEN) || localStorage.getItem(STORAGE_TOKEN);
}

export function getPersonalToken(): string | null {
  return localStorage.getItem(STORAGE_PERSONAL_TOKEN);
}

export function setPersonalToken(token: string): void {
  localStorage.setItem(STORAGE_PERSONAL_TOKEN, token);
}

export function clearPersonalToken(): void {
  localStorage.removeItem(STORAGE_PERSONAL_TOKEN);
}

export function getStoredUser(): string | null {
  return localStorage.getItem(STORAGE_USER);
}

export function clearAuth(): void {
  localStorage.removeItem(STORAGE_TOKEN);
  localStorage.removeItem(STORAGE_USER);
  localStorage.removeItem(STORAGE_PERSONAL_TOKEN);
}

export function hasPersonalToken(): boolean {
  return !!localStorage.getItem(STORAGE_PERSONAL_TOKEN);
}

export async function loginWithLichess(): Promise<void> {
  const verifier = await generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  const state = Math.random().toString(36).substring(2);

  localStorage.setItem(STORAGE_VERIFIER, verifier);
  localStorage.setItem(STORAGE_STATE, state);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: 'board:play challenge:write',
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });

  window.location.href = `${LIchess_AUTH_URL}?${params}`;
}

export async function handleAuthCallback(): Promise<string | null> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  const storedState = localStorage.getItem(STORAGE_STATE);
  const verifier = localStorage.getItem(STORAGE_VERIFIER);

  localStorage.removeItem(STORAGE_STATE);
  localStorage.removeItem(STORAGE_VERIFIER);

  if (!code || state !== storedState || !verifier) {
    return null;
  }

  try {
    const res = await fetch(LIchess_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const token = data.access_token;
    if (token) {
      localStorage.setItem(STORAGE_TOKEN, token);
    }
    return token;
  } catch {
    return null;
  }
}

export async function fetchLichessProfile(token: string): Promise<{ id: string; username: string } | null> {
  try {
    const res = await fetch('https://lichess.org/api/account', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    localStorage.setItem(STORAGE_USER, JSON.stringify({ id: data.id, username: data.username }));
    return { id: data.id, username: data.username };
  } catch {
    return null;
  }
}
