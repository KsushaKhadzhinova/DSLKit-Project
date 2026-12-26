# Ветка с учебными работами (снимок)

Эта ветка `edu/labs-pz-course` создана 26.12.2026 от `main` как снимок, чтобы перенести учебные работы в отдельный репозиторий. Содержимое дерева не менялось: удалять лишнее нужно уже в новом репозитории, потому что тесты лабораторных 5 и 6 пока импортируют код продукта из `site/js` и `tools`.

## Что относится к учебным работам

| Папка | Что это |
|---|---|
| `labs/` | лабораторные работы 1-8 |
| `part-2/` | практические занятия (ПЗ) |
| `course-project/` | курсовой проект (клиент, сервер, Dockerfile, `render.yaml`) |
| `testing-course/` | курс по тестированию (e2e, отчёты, снимки экрана) |
| `react-app/` | приложение лабораторной 7 |
| `materials/` | методички |
| `docs/testing-kulikov/` и учебные отчёты в `docs/` | отчёты и материалы к работам |

## Что относится к продукту (в новый репозиторий не нужно)

`site/`, `server/`, `tools/`, `ci/`, `security/`, `specs/`, `render-app.yaml`, продуктовая часть `docs/`.

## Как перенести с историей

Нужен `git filter-repo` (отдельная утилита). Работать в свежем клоне, не в рабочем репозитории.

```sh
git clone --branch edu/labs-pz-course <адрес репозитория> dslkit-edu
cd dslkit-edu
git filter-repo \
  --path labs --path part-2 --path course-project --path testing-course \
  --path react-app --path materials --path docs/testing-kulikov \
  --path package.json --path package-lock.json --path .gitignore --path .editorconfig \
  --path .prettierrc --path LICENSE
git remote add origin <адрес нового репозитория>
git push -u origin edu/labs-pz-course:main
```

После этого в новом репозитории нужно:

1. Заменить импорты кода продукта в тестах лабораторных 5 и 6 (`../../site/js/...`) на зависимость от продукта по тегу или на копию нужных файлов.
2. Убрать из `package.json` скрипты и зависимости продукта.
3. Перенести в `.github/workflows/` только проверки учебных работ.
4. Пересобрать отчёты командами `lab*:report`, когда пути поправлены.

Ветку не удалять, пока новый репозиторий не проверен.
