import { useCallback, useEffect, useState } from 'react';
import { deleteTag, errorMessage, fetchTags, isCanceled, renameTag } from '../api';
import limits from '../limits.json';
import { validateTag } from '../utils/validation';
import Alert from './Alert';
import Progress from './Progress';

function TagRow({ tag, onRename, onRemove }) {
  const [name, setName] = useState(tag.name);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);

  const run = async (action) => {
    setBusy(true);
    await action();
    setBusy(false);
  };
  const submit = (event) => {
    event.preventDefault();
    run(() => onRename(tag, name));
  };

  return (
    <li className="tags__item">
      <form className="actions" onSubmit={submit} noValidate>
        <input className="form__input" aria-label={`Название тега ${tag.name}`} value={name} maxLength={limits.tag.maxLength} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="button button--quiet" aria-label={`Переименовать тег ${tag.name}`} disabled={busy || name.trim() === tag.name}>
          Переименовать
        </button>
        {asked ? (
          <button type="button" className="button button--quiet confirm__danger" disabled={busy} onClick={() => run(() => onRemove(tag))}>
            Да, удалить тег {tag.name}
          </button>
        ) : (
          <button type="button" className="button button--quiet" aria-label={`Удалить тег ${tag.name}`} onClick={() => setAsked(true)}>
            Удалить
          </button>
        )}
      </form>
    </li>
  );
}

// Administration of tags: rename and delete on every diagram at once. The server checks the role on every request.
export default function AdminTags() {
  const [tags, setTags] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(null);
    fetchTags(controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setTags(Array.isArray(data) ? data : []);
      })
      .catch((failure) => {
        if (!isCanceled(failure) && !controller.signal.aborted) setLoadError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [attempt]);

  const rename = useCallback(async (tag, name) => {
    const problem = validateTag(name);
    setNotice(problem);
    if (problem) return;
    try {
      const { data } = await renameTag(tag.id, name.trim());
      setTags((now) => now.map((item) => (item.id === tag.id ? { ...item, name: data.name } : item)));
    } catch (failure) {
      setNotice(`Не удалось переименовать тег. ${errorMessage(failure)}`);
    }
  }, []);

  const remove = useCallback(async (tag) => {
    setNotice(null);
    try {
      await deleteTag(tag.id);
    } catch (failure) {
      // 404: the tag is already gone, the list is corrected below.
      if (failure.response?.status !== 404) {
        setNotice(`Не удалось удалить тег. ${errorMessage(failure)}`);
        return;
      }
    }
    setTags((now) => now.filter((item) => item.id !== tag.id));
  }, []);

  return (
    <section className="tags" aria-labelledby="admin-tags-title">
      <h2 id="admin-tags-title">Теги</h2>
      {notice && <Alert text={notice} actionLabel="Закрыть" onAction={() => setNotice(null)} quiet />}
      {loadError && <Alert text={loadError} actionLabel="Повторить загрузку тегов" onAction={() => setAttempt((n) => n + 1)} />}
      {!tags && !loadError && <Progress>Загрузка тегов…</Progress>}
      {tags?.length === 0 && (
        <p className="note">
          <span className="note__text">Тегов пока нет.</span>
        </p>
      )}
      {tags?.length > 0 && (
        <ul className="tags__list">
          {tags.map((tag) => (
            <TagRow key={`${tag.id}-${tag.name}`} tag={tag} onRename={rename} onRemove={remove} />
          ))}
        </ul>
      )}
    </section>
  );
}
