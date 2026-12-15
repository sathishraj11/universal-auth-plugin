import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('AuthDemo', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('completes registration, login, profile refresh, and logout', async () => {
    window.history.replaceState({}, '', '/demo');
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/auth/register')) {
        return jsonResponse({ success: true, userId: 'user-1' }, 201);
      }
      if (url.endsWith('/api/auth/login')) {
        return jsonResponse({ success: true, accessToken: 'access-1', sessionId: 'session-1' });
      }
      if (url.endsWith('/api/protected/profile')) {
        return jsonResponse({ success: true, user: { userId: 'user-1', email: 'person@example.com' } });
      }
      if (url.endsWith('/api/auth/refresh')) {
        return jsonResponse({ success: true, accessToken: 'access-2' });
      }
      if (url.endsWith('/api/auth/logout')) {
        return jsonResponse({ success: true });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Create an account' }));
    await user.type(screen.getByLabelText('Email address'), 'person@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery staple');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByText(/Account created/);

    await user.type(screen.getByLabelText('Password'), 'correct horse battery staple');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Welcome back' });

    await user.click(screen.getByRole('button', { name: 'Refresh profile' }));
    await screen.findByText('Your profile is up to date.');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { name: 'Sign in to your account' });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/logout',
        expect.objectContaining({ method: 'POST', credentials: 'include' })
      );
    });
  });
});
