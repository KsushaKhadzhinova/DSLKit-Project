# DSLKit в Docker

> **Статус: только локальная сборка.** Образы не публикуются в Docker Hub и другие реестры, публикация не планируется до решения владельца. English version: [README.en.md](README.en.md).

Из корня репозитория собираются два образа:

| Файл                       | Образ                  | Состав                                                                                              |
| -------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------- |
| `docker/Dockerfile.cli`    | CLI                    | команда `dslkit` (`check`, `render`, `notations`), без зависимостей                                 |
| `docker/Dockerfile.server` | самостоятельный сервер | учётные записи и хранение проектов (`server/`) и статический сайт; миграции выполняются при запуске |

## CLI

```powershell
docker build -f docker/Dockerfile.cli -t dslkit-cli .
docker run --rm -v "${PWD}:/work" dslkit-cli check diagram.dsl
docker run --rm -v "${PWD}:/work" dslkit-cli render diagram.dsl --format svg -o diagram.svg
```

Рабочий каталог в контейнере: `/work`, туда подключается папка с файлами. Коды возврата те же, что в [cli/README.md](../../cli/README.md).

## Сервер с PostgreSQL

Файл `.env` рядом с `docker-compose.yml` (git его игнорирует):

```text
POSTGRES_PASSWORD=<длинный случайный пароль>
JWT_SECRET=<32 и более случайных символов>
# необязательно: первый администратор (пароль от 10 символов)
ADMIN_EMAIL=
ADMIN_PASSWORD=
# необязательно: публичный адрес сайта, по умолчанию http://localhost:4100
SITE_URL=
```

Запуск:

```powershell
docker compose up --build
```

Сайт и API: `http://localhost:4100`, проверка состояния: `/api/health`. Порт привязан только к `127.0.0.1`. Данные лежат в томе `dbdata`; `docker compose down -v` удаляет их.

CLI запускается из того же файла: `docker compose run --rm cli check diagram.dsl` (профиль `tools`).

Почта (`RESEND_API_KEY`), оплата и остальные переменные описаны в [server/README.md](../../server/README.md); их передают в блоке `environment` сервиса `server`. Для публичного развёртывания перед сервером ставят обратный прокси с HTTPS и задают `TRUST_PROXY`, `SITE_URL` и `CORS_ORIGINS`.
