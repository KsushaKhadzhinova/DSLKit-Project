import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App, { STORAGE_KEY } from './App';
import DiagramFilters from './components/DiagramFilters';
import { INITIAL_DIAGRAMS, NOTATIONS } from './data/initialDiagrams';
import limits from './limits.json';
import ErrorBoundary from './shell/ErrorBoundary';
import { ErrorDetails } from './shell/ErrorPage';
import { ERRORS } from './shell/errorCatalog';
import { ThemeProvider } from './shell/theme';
import ThemeToggle from './shell/ThemeToggle';
import { canAddMore, isDiagramList, repairDiagramList, validateTitle } from './utils/validation';

// createRoot is wrapped only to remember the root of main.jsx, so that the test can unmount it before jsdom is torn down.
const mainRoots = vi.hoisted(() => []);
vi.mock('react-dom/client', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createRoot: (container, options) => {
      const root = actual.createRoot(container, options);
      if (container.id === 'root') mainRoots.push(root);
      return root;
    },
  };
});

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
const record = (n) => ({ ...INITIAL_DIAGRAMS[0], id: `r${n}`, title: `Запись ${n}` });

describe('entry point', () => {
  it('mounts the application into #root', async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    await act(async () => {
      await import('./main.jsx');
    });
    expect(root.querySelector('h1')).toHaveTextContent('Мои диаграммы');
    // The pending timer and redraw finish here and the root is unmounted, so no React work is left for after the window is gone.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    await act(async () => {
      for (const mounted of mainRoots) mounted.unmount();
    });
    root.remove();
  });
});

describe('limits file', () => {
  it('holds positive whole numbers in a sane order', () => {
    for (const value of [limits.title.minLength, limits.title.maxLength, limits.diagrams.maxCount]) {
      expect(Number.isInteger(value) && value > 0).toBe(true);
    }
    expect(limits.title.minLength).toBeLessThanOrEqual(limits.title.maxLength);
  });
});

describe('cap of the list', () => {
  it('two submits before a redraw cannot pass the cap', () => {
    const max = limits.diagrams.maxCount;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from({ length: max - 1 }, (_, i) => record(i))));
    render(<App />);
    const input = screen.getByLabelText('Название диаграммы');
    fireEvent.change(input, { target: { value: 'Последняя' } });
    const form = input.closest('form');
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(stored()).toHaveLength(max);
    expect(canAddMore(stored().length)).toBe(false);
  });
});

describe('form and filters', () => {
  it('adds a diagram with the chosen notation', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Нотация'), { target: { value: NOTATIONS[2] } });
    fireEvent.change(screen.getByLabelText('Название диаграммы'), { target: { value: 'Склад' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    expect(stored().find((d) => d.title === 'Склад').notation).toBe(NOTATIONS[2]);
  });

  it('filters work without the optional notation properties', () => {
    const noop = () => {};
    render(<DiagramFilters query="" status="all" sortBy="date" onQuery={noop} onStatus={noop} onSort={noop} />);
    const select = screen.getByLabelText('Фильтр по нотации');
    expect(select).toHaveValue('all');
    expect(() => fireEvent.change(select, { target: { value: NOTATIONS[0] } })).not.toThrow();
  });
});

describe('theme switch', () => {
  it('switches to dark and back, with custom labels', () => {
    render(
      <ThemeProvider>
        <ThemeToggle labels={{ dark: 'Ночь', light: 'День' }} />
      </ThemeProvider>,
    );
    const box = screen.getByRole('checkbox', { name: 'Ночь' });
    const before = box.checked;
    fireEvent.click(box);
    expect(document.documentElement.dataset.theme).toBe(before ? 'light' : 'dark');
    fireEvent.click(box);
    expect(document.documentElement.dataset.theme).toBe(before ? 'dark' : 'light');
  });
});

describe('error pages', () => {
  it('the button of the 500 page reloads the page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    const Broken = () => {
      throw new Error('boom');
    };
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Обновить страницу' }));
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('the folded details carry the three parts of an error', () => {
    render(<ErrorDetails kind="401" summary="Что случилось" />);
    expect(screen.getByText('Что случилось')).toBeInTheDocument();
    expect(screen.getByText(ERRORS[401].what)).toBeInTheDocument();
    expect(screen.getByText(ERRORS[401].why[0])).toBeInTheDocument();
    expect(screen.getByText(ERRORS[401].fix[0])).toBeInTheDocument();
  });
});

describe('random stored data', () => {
  // A fixed seed: a failure repeats exactly.
  let seed = 26;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const junk = [null, 0, -1, 1e308, '', '   ', 'x'.repeat(10000), true, [], {}, 'UML', '2026-01-01', '<img>'];
  const pick = () => junk[random(junk.length)];

  it('repair never throws and only ever returns a valid list or null', () => {
    for (let round = 0; round < 300; round += 1) {
      const list = Array.from({ length: random(8) }, (_, i) => {
        if (random(3) === 0) return pick();
        const keys = Object.keys(record(i));
        return { ...record(random(5)), [keys[random(keys.length)]]: pick() };
      });
      const result = repairDiagramList(list);
      if (result !== null) expect(isDiagramList(result)).toBe(true);
      expect(() => validateTitle(pick())).not.toThrow();
    }
  });

  it('one damaged record is removed alone, the others stay on the page', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([record(1), { id: 'bad' }, record(2)]));
    render(<App />);
    expect(screen.getByText('Запись 1')).toBeInTheDocument();
    expect(screen.getByText('Запись 2')).toBeInTheDocument();
    expect(stored().map((d) => d.id)).toEqual(['r1', 'r2']);
  });
});
