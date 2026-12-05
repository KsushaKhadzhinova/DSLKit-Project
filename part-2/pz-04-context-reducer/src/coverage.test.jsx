// Paths the page scenarios do not reach: junk input of the reducers, storage events of another tab, the system theme.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FAVORITES_KEY, favoritesReducer, FavoritesProvider, sanitizeFavorites, useFavorites, withHistory } from './context/FavoritesContext';
import PropDrilling from './components/PropDrilling';
import { DICTIONARY, LanguageProvider, useLanguage } from './context/LanguageContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import ErrorBoundary from './shell/ErrorBoundary';
import { ThemeProvider as ShellThemeProvider } from './shell/theme';
import ThemeToggle from './shell/ThemeToggle';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('ignores unknown ids and an empty clear, and reads the versioned form', () => {
  const empty = [];
  expect(favoritesReducer(empty, { type: 'TOGGLE', id: 'no such template' })).toBe(empty);
  expect(favoritesReducer(empty, { type: 'CLEAR' })).toBe(empty);
  expect(sanitizeFavorites({ v: 1, items: [1] })).toEqual([{ id: 1, qty: 1 }]);
});

it('builds a history from a bare value and keeps no steps without a positive limit', () => {
  const reducer = withHistory(favoritesReducer, 0);
  const added = reducer(undefined, { type: 'ADD', id: 1 });
  expect(added.past).toEqual([]);
  expect(reducer({ present: [] }, { type: 'ADD', id: 1 }).present).toEqual([{ id: 1, qty: 1 }]);
  expect(reducer(added, { type: 'HYDRATE', items: [{ id: 1, qty: 1 }] })).toBe(added);
  expect(reducer(added, { type: 'HYDRATE', items: [] }).present).toEqual([]);
});

it('takes over the favorites of another tab and survives junk', () => {
  const Count = () => <p>count {useFavorites().length}</p>;
  render(
    <FavoritesProvider>
      <Count />
    </FavoritesProvider>,
  );
  const send = (init) => act(() => window.dispatchEvent(new StorageEvent('storage', init)));
  send({ key: 'other', newValue: '[1]' });
  send({ key: FAVORITES_KEY, newValue: '{broken' });
  expect(screen.getByText('count 0')).toBeInTheDocument();
  localStorage.setItem(FAVORITES_KEY, '[{"id":1,"qty":1}]');
  send({ key: FAVORITES_KEY, newValue: '[{"id":1,"qty":1}]' });
  expect(screen.getByText('count 1')).toBeInTheDocument();
  localStorage.removeItem(FAVORITES_KEY);
  send({ key: null });
  expect(screen.getByText('count 0')).toBeInTheDocument();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  send({ key: null });
  expect(screen.getByText('count 0')).toBeInTheDocument();
});

it('falls back to the key for an unknown text', () => {
  const Text = () => <p>{useLanguage().t('no.such.key')}</p>;
  render(
    <LanguageProvider>
      <Text />
    </LanguageProvider>,
  );
  expect(screen.getByText('no.such.key')).toBeInTheDocument();
});

it("falls back to Russian for a text that has no English version", () => {
  const saved = DICTIONARY.en.docTitle;
  delete DICTIONARY.en.docTitle;
  localStorage.setItem("dslkit.language", "en");
  const Text = () => <p>{useLanguage().t("docTitle")}</p>;
  render(
    <LanguageProvider>
      <Text />
    </LanguageProvider>,
  );
  expect(screen.getByText(DICTIONARY.ru.docTitle)).toBeInTheDocument();
  DICTIONARY.en.docTitle = saved;
});

it('follows the system theme until the user chooses', () => {
  let listener;
  const removeEventListener = vi.fn();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: (_type, fn) => (listener = fn), removeEventListener }));
  const Theme = () => <p>{useTheme().theme}</p>;
  const { unmount } = render(
    <ThemeProvider>
      <Theme />
    </ThemeProvider>,
  );
  act(() => listener({ matches: true }));
  expect(screen.getByText('dark')).toBeInTheDocument();
  act(() => listener({ matches: false }));
  expect(screen.getByText('light')).toBeInTheDocument();
  unmount();
  expect(removeEventListener).toHaveBeenCalled();
});

it('switches the header theme both ways', () => {
  render(
    <ShellThemeProvider>
      <ThemeToggle />
    </ShellThemeProvider>,
  );
  const toggle = screen.getByRole('checkbox');
  const before = toggle.checked;
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  expect(toggle.checked).toBe(before);
});

it('reloads from the 500 page', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  const Broken = () => {
    throw new Error('boom');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Обновить страницу' }));
  expect(reload).toHaveBeenCalled();
});

it.each([undefined, 7, '   '])('shows a question mark instead of the initial of the name %j', (userName) => {
  const { container } = render(
    <LanguageProvider>
      <PropDrilling userName={userName} />
    </LanguageProvider>,
  );
  expect(container.querySelector('.badge')).toHaveTextContent('?');
});
