import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomId } from './random-id';

describe('randomId', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the native UUID API when available', () => {
    const uuid = '12345678-1234-4123-8123-123456789abc';
    vi.stubGlobal('crypto', { randomUUID: () => uuid });
    expect(randomId()).toBe(uuid);
  });

  it('generates distinct UUID v4 values without the secure-context UUID API', () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto);
    vi.stubGlobal('crypto', { getRandomValues });
    const ids = Array.from({ length: 20 }, () => randomId());
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the session token stable over local HTTP', async () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto);
    vi.stubGlobal('crypto', { getRandomValues });
    sessionStorage.clear();
    const { clientToken } = await import('./client-token');
    const token = clientToken();
    expect(clientToken()).toBe(token);
    expect(sessionStorage.getItem('ball-client-token')).toBe(token);
  });
});
