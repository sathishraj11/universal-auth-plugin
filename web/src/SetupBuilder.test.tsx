import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import SetupBuilder from './SetupBuilder';

describe('SetupBuilder', () => {
  it('generates only the selected authentication integrations', async () => {
    const user = userEvent.setup();
    render(<SetupBuilder />);

    await user.click(screen.getByRole('checkbox', { name: /Google sign-in/ }));
    await user.click(screen.getByRole('checkbox', { name: /Organization roles/ }));
    await user.click(screen.getByRole('tab', { name: 'Server' }));

    const serverCode = screen.getByRole('tabpanel');
    expect(serverCode).toHaveTextContent('GoogleOAuthStrategy');
    expect(serverCode).toHaveTextContent("requireTenantRole(crypto, storage, 'ADMIN')");
    expect(serverCode).not.toHaveTextContent('GitHubOAuthStrategy');
  });

  it('shows the selected token durations in generated environment settings', async () => {
    const user = userEvent.setup();
    render(<SetupBuilder />);

    await user.selectOptions(screen.getByLabelText('Access token lifetime'), '1h');
    await user.selectOptions(screen.getByLabelText('Refresh session'), '30d');
    await user.click(screen.getByRole('tab', { name: '.env' }));

    expect(screen.getByRole('tabpanel')).toHaveTextContent('ACCESS_TOKEN_TTL=1h');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('REFRESH_TOKEN_TTL=30d');
  });
});
