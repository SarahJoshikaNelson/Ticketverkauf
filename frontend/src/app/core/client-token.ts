import { randomId } from './random-id';

const KEY = 'ball-client-token';
let fallback: string | null = null;

/**
 * Random id of this browser session (sessionStorage: per tab, gone with the tab). Seat holds
 * (`POST seats/hold`) belong to it; the server leaves the session's own holds out of the
 * occupied seats and lets its order take them.
 */
export function clientToken(): string {
  try {
    let token = sessionStorage.getItem(KEY);
    if (!token) {
      token = randomId();
      sessionStorage.setItem(KEY, token);
    }
    return token;
  } catch {
    return (fallback ??= randomId());
  }
}
