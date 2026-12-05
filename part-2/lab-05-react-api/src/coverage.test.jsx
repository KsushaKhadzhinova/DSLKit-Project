// Rare paths: late answers of cancelled requests, double submits, records the interface cannot produce itself.
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import AuthForm from './components/AuthForm';
import DiagramForm from './components/DiagramForm';
import DiagramItem from './components/DiagramItem';
import ErrorBoundary from './components/ErrorBoundary';
import { useDiagrams } from './hooks/useDiagrams';
import limits from './limits.json';
import { validateDiagram } from './utils/validation';

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchDiagrams: vi.fn(),
  addDiagram: vi.fn(),
  updateDiagram: vi.fn(),
  deleteDiagram: vi.fn(),
  login: vi.fn(),
}));

const record = (id) => ({ id, title: `Diagram ${id}`, notation: 'UML', sourceCode: 'a -> b', priority: 'normal', createdAt: '2026-10-16T10:00:00.000Z' });
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const firstPage = { data: [record(1)], headers: { 'x-total-count': String(limits.pageSize + 1) } };

// Renders the hook, waits for the first page and leaves the "load more" request pending.
const startLoadMore = async () => {
  const more = deferred();
  api.fetchDiagrams.mockResolvedValueOnce(firstPage).mockReturnValueOnce(more.promise);
  const view = renderHook(({ search }) => useDiagrams(search), { initialProps: { search: '' } });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  let done;
  act(() => {
    done = view.result.current.loadMore();
  });
  return { ...view, more, done };
};

beforeEach(() => {
  vi.resetAllMocks();
  api.fetchDiagrams.mockResolvedValue({ data: [record(1)] });
});

describe('late answers', () => {
  it('works with an answer without headers: the total is unknown', async () => {
    const { result } = renderHook(() => useDiagrams(''));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.total).toBeNull();
    expect(result.current.hasMore).toBe(false);
  });

  it.each([
    ['answer', (more) => more.resolve({ data: [record(2)], headers: {} })],
    ['failure', (more) => more.reject(new Error('late'))],
  ])('ignores the %s of a next page that belongs to the old search', async (_name, settle) => {
    const { result, rerender, more, done } = await startLoadMore();
    rerender({ search: 'new' });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      settle(more);
      await done;
    });
    expect(result.current.items.map((item) => item.id)).toEqual([1]);
    expect(result.current.notice).toBeNull();
  });

  it.each([
    ['accepted', true],
    ['refused', false],
  ])('keeps the reloaded list intact when an older add is %s', async (_name, ok) => {
    const added = deferred();
    api.addDiagram.mockReturnValue(added.promise);
    const { result, rerender } = renderHook(({ search }) => useDiagrams(search), { initialProps: { search: '' } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    let done;
    act(() => {
      done = result.current.add({ title: 'New', notation: 'UML', sourceCode: 'x', priority: 'normal' });
    });
    rerender({ search: 'new' });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      if (ok) added.resolve({ data: record(9) });
      else added.reject(new Error('refused'));
      expect(await done).toBe(ok);
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((item) => item.id)).toEqual([1]);
  });

  it("keeps the known total when a next page comes without it, and takes string ids from the server", async () => {
    api.fetchDiagrams.mockResolvedValueOnce(firstPage).mockResolvedValueOnce({ data: [record("a1")], headers: {} });
    api.deleteDiagram.mockResolvedValue({});
    const { result } = renderHook(() => useDiagrams(""));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.loadMore());
    expect(result.current.total).toBe(limits.pageSize + 1);
    await act(() => result.current.remove("a1"));
    expect(api.deleteDiagram).toHaveBeenCalledWith("a1");
  });

  it("does not ask for a next page when the size of the list is unknown", async () => {
    const { result } = renderHook(() => useDiagrams(""));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.loadMore());
    expect(api.fetchDiagrams).toHaveBeenCalledTimes(1);
  });

  it("puts a record added in this session back when its delete is refused", async () => {
    api.addDiagram.mockResolvedValue({ data: record(9) });
    api.deleteDiagram.mockRejectedValue(new Error("refused"));
    const { result } = renderHook(() => useDiagrams(""));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.add({ title: "New", notation: "UML", sourceCode: "x", priority: "normal" }));
    await act(() => result.current.remove(9));
    expect(result.current.items.map((item) => item.id)).toEqual([1, 9]);
  });

  it("does not double a record that a reload already returned before the delete failed", async () => {
    const deleted = deferred();
    api.deleteDiagram.mockReturnValue(deleted.promise);
    const { result } = renderHook(() => useDiagrams(""));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let done;
    act(() => {
      done = result.current.remove(1);
    });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    await act(async () => {
      deleted.reject(new Error("refused"));
      await done;
    });
    expect(result.current.items.map((item) => item.id)).toEqual([1]);
  });

  it('skips delete and edit of a record that is not in the list', async () => {
    const { result } = renderHook(() => useDiagrams(''));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.remove(404);
      expect(await result.current.update(404, { title: 'x' })).toBe(false);
    });
    expect(api.deleteDiagram).not.toHaveBeenCalled();
    expect(api.updateDiagram).not.toHaveBeenCalled();
  });

  it('does not start a retry for a request that is already cancelled', async () => {
    const controller = new AbortController();
    controller.abort(new Error('left the page'));
    const request = vi.fn().mockRejectedValue(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    await expect(api.withRetry(request, controller.signal)).rejects.toThrow('Network Error');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('forms and error page', () => {
  it('sends the sign-in once when the form is submitted twice', async () => {
    api.login.mockReturnValue(new Promise(() => {}));
    render(<AuthForm onAuthenticated={() => {}} />);
    fireEvent.change(screen.getByLabelText(/^Электронная почта/), { target: { value: 'kate@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Пароль/), { target: { value: 'correct horse 42' } });
    const form = screen.getByLabelText(/^Пароль/).closest('form');
    await act(async () => {
      fireEvent.submit(form);
    });
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(api.login).toHaveBeenCalledTimes(1);
  });

  it('sends the chosen notation of a new diagram', () => {
    const onAdd = vi.fn();
    render(<DiagramForm onAdd={onAdd} />);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Flow' } });
    fireEvent.change(screen.getByLabelText('Нотация'), { target: { value: 'BPMN' } });
    fireEvent.change(screen.getByLabelText('Исходный код'), { target: { value: 'a -> b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ notation: 'BPMN' }));
  });

  it('refuses to save a stored record with an unknown notation', () => {
    const onUpdate = vi.fn();
    render(<DiagramItem diagram={{ ...record(1), notation: 'XYZ' }} busy={false} onRemove={() => {}} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole('button', { name: /Изменить|Редактировать|Править/ }));
    // The list has no such option, so the select holds the unknown value only in the component state.
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(screen.getByText('Выберите нотацию')).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('names an unknown notation as an input error', () => {
    expect(validateDiagram({ title: 'a', sourceCode: 'b', notation: 'XYZ' }).notation).toBe('Выберите нотацию');
  });

  it.each([
    ['a crash', new Error('boom'), 'Обновить страницу'],
    ['a piece of code that did not download', new Error('Failed to fetch dynamically imported module'), 'Повторить'],
  ])('reloads the page after %s', (_name, error, label) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const Broken = () => {
      throw error;
    };
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(reload).toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
