# DSLKit

Веб-IDE для диаграмм как кода: пишите текст на DSL и сразу получайте диаграмму. Проект курса «Интернет-технологии и веб-программирование», тематика связана с дипломным проектом БГУИР.

## Для продолжения работы

Состояние проекта, правила работы, карта веток и план собраны в [`docs/PROJECT-STATE.md`](docs/PROJECT-STATE.md) (английская версия `docs/PROJECT-STATE.en.md`). Разборы работ для защиты лежат в [`docs/study/`](docs/study/README.md). Установленные навыки для ИИ-агентов (Accelerator) описаны в `docs/ACCELERATOR.md` (английская версия `docs/ACCELERATOR.en.md`).

## Участие и сообщество

- Как вносить изменения: [`CONTRIBUTING.md`](CONTRIBUTING.md) (English: [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md))
- Кодекс поведения: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) (English: [`CODE_OF_CONDUCT.en.md`](CODE_OF_CONDUCT.en.md))
- Вопросы и поддержка: [`SUPPORT.md`](SUPPORT.md) (English: [`SUPPORT.en.md`](SUPPORT.en.md))
- Уязвимости: [`SECURITY.ru.md`](SECURITY.ru.md) (English: [`SECURITY.md`](SECURITY.md))
- Лицензия: клиент, документация и шаблоны под MIT, файл [`LICENSE`](LICENSE); серверная часть `server/` под AGPL-3.0, файл [`server/LICENSE`](server/LICENSE); подробности: [docs/LICENSES.md](docs/LICENSES.md)

## Технологии

- HTML5, CSS3 (БЭМ, CSS-переменные, Flexbox, Grid), JavaScript ES2022
- Node.js 22 или новее, npm, nodemon, Prettier
- Тесты: встроенный раннер Node.js, jsdom, html-validate, stylelint, Playwright
- Макеты: Figma

## Ссылки

- Репозиторий: https://github.com/KsushaKhadzhinova/DSLKit-Project
- Макет Figma: https://www.figma.com/design/HYmcqqGdcszOt7dGnKrvZg/bsuir-diploma

## Запуск

Нужны Node.js 22 или новее (в CI 24, `.nvmrc`) с npm и Git. Репозиторий большой (около 700 МБ после клонирования), первый `git clone` идёт несколько минут.

```bash
git clone https://github.com/KsushaKhadzhinova/DSLKit-Project.git
cd DSLKit-Project
npm install
npm run dev
npm test
npm run check:env
```

Сайт открывается на http://localhost:5173, при изменении файлов в `site/` сервер перезапускает nodemon. `npm run check:env` дополнительно требует настроенных `git config --global user.name` и `user.email`.

`npm run sbom` собирает сводный SBOM (CycloneDX 1.5) из `package-lock.json` и `server/package-lock.json` в `sbom.cdx.json`; файл не коммитится.

Сервер редактора и React-приложение ставятся отдельно, корневой `npm install` их зависимости не устанавливает.

```bash
cd server
npm install
cp .env.example .env
npm start
```

Перед `npm start` впишите в `server/.env` значение `JWT_SECRET` (не меньше 32 символов), иначе запуск завершится ошибкой. Подробности в [`server/README.md`](server/README.md). Тесты сервера: `npm test` в той же папке.

```bash
cd react-app
npm install
npm test
npm run dev
```

Команды начинаются из корня репозитория.

## Структура

- `server/` сервер редактора: аккаунты, роли, проекты
- `react-app/` React-приложение (ЛР7 и ЛР8)
- `site/` сайт (`index.html`, `css/`, `js/`, `assets/`, `images/`, `design/`)
- `labs/` лабораторные работы с отчётами на русском и английском языках
- `tools/` статический сервер, сборка и проверка отчётов

## Project

DSLKit is a web IDE for diagrams as code. You need Node.js 22 or newer (CI uses 24, see `.nvmrc`) with npm and Git. The repository is large (about 700 MB after cloning).

1. Site: `npm install`, then `npm run dev` (http://localhost:5173) and `npm test`. `npm run check:env` also expects `git config --global user.name` and `user.email`.
2. Editor server (separate dependencies): `cd server`, `npm install`, copy `.env.example` to `.env`, set `JWT_SECRET` (at least 32 characters), `npm start`. See [`server/README.en.md`](server/README.en.md).
3. React app (separate dependencies): `cd react-app`, `npm install`, `npm test`, `npm run dev`.

## Community

- Contributing: [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md) (Russian: [`CONTRIBUTING.md`](CONTRIBUTING.md))
- Code of Conduct: [`CODE_OF_CONDUCT.en.md`](CODE_OF_CONDUCT.en.md) (Russian: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md))
- Questions and support: [`SUPPORT.en.md`](SUPPORT.en.md) (Russian: [`SUPPORT.md`](SUPPORT.md))
- Security: [`SECURITY.md`](SECURITY.md) (Russian: [`SECURITY.ru.md`](SECURITY.ru.md))
- License: the client, documentation and templates are MIT, see [`LICENSE`](LICENSE); the server in `server/` is AGPL-3.0, see [`server/LICENSE`](server/LICENSE); details: [docs/LICENSES.en.md](docs/LICENSES.en.md)
