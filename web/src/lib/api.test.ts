import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshSession } from './api';

describe('API client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deduplicates concurrent refresh requests', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, accessToken: 'access-token' }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      refreshSession('session-1'),
      refreshSession('session-1'),
    ]);

    expect(first.accessToken).toBe('access-token');
    expect(second.accessToken).toBe('access-token');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
