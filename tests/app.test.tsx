// The whole app, started the way a browser would, on the built-in made-up data.
// If a change breaks loading, sign-in gating, or a main section, these fail.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider } from '../src/AuthContext';
import App from '../src/App';
import { LoginPage } from '../src/LoginPage';

describe('signed-in app (sample data)', () => {
  it('loads and shows to-dos, routines, and goals without crashing', async () => {
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a) => { errors.push(a); });
    const { container } = render(<AuthProvider><App /></AuthProvider>);
    await waitFor(() => expect(container.textContent).toMatch(/Renew passport/), { timeout: 15000 });
    expect(container.textContent).toMatch(/Morning run/);       // a routine
    expect(container.textContent).toMatch(/Run a half marathon/); // a goal
    spy.mockRestore();
    expect(errors.filter(e => /Maximum update depth|Cannot read prop|is not a function/.test(String(e)))).toEqual([]);
  });
});

describe('signed-out pages', () => {
  it('landing page offers Google and email sign-in, and Google calls sign-in', () => {
    const onSignIn = vi.fn(async () => {});
    render(<LoginPage onSignIn={onSignIn} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Email address')).toBeTruthy();
  });
  it('shows the live demo and labels unbuilt features as coming soon', () => {
    const { container } = render(<LoginPage onSignIn={async () => {}} />);
    expect(container.querySelector('iframe[src="/?sample"]')).toBeTruthy();
    expect(container.textContent).toMatch(/Coming soon/);
    expect(container.textContent).toMatch(/Not built yet/);
  });
  it('feedback button points signed-out visitors to GitHub', () => {
    render(<LoginPage onSignIn={async () => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    expect(screen.getByRole('link', { name: /Open an issue on GitHub/ })).toBeTruthy();
  });
  it('about, privacy, and terms each open from their link', async () => {
    render(<LoginPage onSignIn={async () => {}} />);
    for (const [hash, heading] of [['#about', 'About Homebase'], ['#privacy', 'Privacy'], ['#terms', 'Terms']] as const) {
      window.location.hash = hash;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(heading));
    }
    window.location.hash = '';
  });
  it('privacy page keeps its promises in writing', async () => {
    window.location.hash = '#privacy';
    const { container } = render(<LoginPage onSignIn={async () => {}} />);
    expect(container.textContent).toMatch(/never sell your data/);
    expect(container.textContent).toMatch(/encrypted in transit/);
    window.location.hash = '';
  });
});
