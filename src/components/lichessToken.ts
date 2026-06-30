// Helper to get the active Lichess token (PAT or OAuth).
// The user stores their Personal Access Token in the app's Settings,
// which writes to localStorage as `lichess_personal_token`.
// OAuth (if we ever add it) writes to `lichess_access_token`.
export function getToken(): string | null {
  return localStorage.getItem('lichess_personal_token') || localStorage.getItem('lichess_access_token');
}
