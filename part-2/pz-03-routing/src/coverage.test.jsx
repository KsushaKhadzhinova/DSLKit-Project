// Small paths that the page scenarios do not reach: empty states, the theme sources and events from another tab.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AUTH_KEY, AuthProvider, useAuth, USER_KEY } from './auth';
import { SORTS } from './pages/Catalog';
import { DashboardProjects } from './pages/Dashboard';
import ErrorBoundary from './shell/ErrorBoundary';
import SiteHeader from './shell/SiteHeader';
import { readTheme, THEME_KEY, ThemeProvider } from './shell/theme';
import ThemeToggle from './shell/ThemeToggle';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('follows the sign-in of another tab and ignores unrelated keys', () => {
  const Name = () => <p>{useAuth().userName ?? 'guest'}</p>;
  render(
    <AuthProvider>
      <Name />
    </AuthProvider>,
  );
  localStorage.setItem(AUTH_KEY, 'true');
  localStorage.setItem(USER_KEY, 'Kate');
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'other' })));
  expect(screen.getByText('guest')).toBeInTheDocument();
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: USER_KEY })));
  expect(screen.getByText('Kate')).toBeInTheDocument();
});

it('sorts equal notations by number', () => {
  expect(SORTS.notation.compare({ notation: 'UML', id: 1 }, { notation: 'UML', id: 2 })).toBeLessThan(0);
});

it('says that there are no projects yet', () => {
  render(
    <MemoryRouter>
      <DashboardProjects projects={[]} />
    </MemoryRouter>,
  );
  expect(screen.getByText('Пока нет ни одного проекта.')).toBeInTheDocument();
});

it('reloads from the 500 page and falls back to the site root', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  const Broken = () => {
    throw new Error('boom');
  };
  const { container } = render(
    <ErrorBoundary env={{ BASE_URL: '' }}>
      <Broken />
    </ErrorBoundary>,
  );
  expect(container.querySelector('.header__logo')).toHaveAttribute('href', '/');
  fireEvent.click(screen.getByRole('button', { name: 'Обновить страницу' }));
  expect(reload).toHaveBeenCalled();
});

it('opens the phone menu with the burger switch', () => {
  render(
    <ThemeProvider>
      <SiteHeader logo={<span>DSLKit</span>} nav={<li>item</li>} />
    </ThemeProvider>,
  );
  const burger = screen.getByRole('checkbox', { name: 'Меню' });
  fireEvent.click(burger);
  expect(burger).toBeChecked();
});

it('takes the system theme, then the saved one, and switches both ways', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  expect(readTheme()).toBe('dark');
  vi.stubGlobal('matchMedia', undefined);
  expect(readTheme()).toBe('light');
  localStorage.setItem(THEME_KEY, 'dark');
  expect(readTheme()).toBe('dark');
  render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
  const toggle = screen.getByRole('checkbox', { name: 'Тёмная тема' });
  fireEvent.click(toggle);
  expect(localStorage.getItem(THEME_KEY)).toBe('light');
  fireEvent.click(toggle);
  expect(localStorage.getItem(THEME_KEY)).toBe('dark');
});
