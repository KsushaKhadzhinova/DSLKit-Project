# Neon backup / Резервная копия Neon

[Русский](#русский) · [English](#english)

## Русский

Workflow `.github/workflows/neon-backup.yml` каждый день в 03:17 UTC (и вручную) делает `pg_dump` базы Neon, шифрует дамп публичным ключом `age` и хранит его 14 дней как artifact `neon-backup`. В репозитории лежит только публичный ключ, поэтому утёкший artifact без приватного ключа бесполезен. Обычный дамп на диск не попадает, секреты в лог не выводятся.

### Что делает владелец (автоматически ничего не создаётся)

1. Установить age (`winget install FiloSottile.age`) и создать пару ключей: `age-keygen -o backup-key.txt`. Приватный ключ хранить в менеджере паролей, не в репозитории.
2. Переменная репозитория (Settings, Secrets and variables, Actions, Variables): `BACKUP_AGE_PUBLIC_KEY` = строка `age1...` из вывода age-keygen.
3. Секрет репозитория (там же, Secrets): `NEON_DATABASE_URL` = строка подключения Neon (достаточно роли только для чтения, прямой хост, не pooled).
4. Один раз запустить workflow вручную (Actions, Neon backup, Run workflow) и проверить, что artifact появился.

Пока секрета или переменной нет, задача завершается ошибкой (красная) с пояснением в аннотации: бэкап молча не пропускается.

Как проверить, что бэкап включён: во вкладке Actions последний запуск Neon backup зелёный, в нём есть artifact `neon-backup` (хранится 14 дней), а файл `neon-ГГГГММДД.dump.age` расшифровывается приватным ключом (`age -d -i backup-key.txt`).

### Восстановление

1. Скачать artifact `neon-backup` и распаковать.
2. Расшифровать: `age -d -i backup-key.txt neon-YYYYMMDD.dump.age > neon.dump`.
3. Развернуть в новую пустую базу: `pg_restore --no-owner -d "<url новой базы>" neon.dump`.

### Проверка восстановления

Скрипт `ci/restore-check.sh` расшифровывает дамп, поднимает временную базу `postgres:17` в Docker, восстанавливает дамп и печатает число таблиц и строк. Нужны Docker и age:

```sh
ci/restore-check.sh backup-key.txt neon-YYYYMMDD.dump.age
```

Код выхода 0 означает, что дамп восстанавливается и в нём есть таблицы. Проверять стоит раз в месяц.

## English

The workflow `.github/workflows/neon-backup.yml` runs a `pg_dump` of the Neon database every day at 03:17 UTC (and on demand), encrypts it with an `age` public key and keeps it for 14 days as the artifact `neon-backup`. The repository holds only the public key, so a leaked artifact is useless without the private key. The plain dump never reaches the disk and no secret is printed to the log.

### Owner steps (nothing is created automatically)

1. Install age (`winget install FiloSottile.age`) and make a key pair: `age-keygen -o backup-key.txt`. Keep the private key in a password manager, never in the repository.
2. Repository variable (Settings, Secrets and variables, Actions, Variables): `BACKUP_AGE_PUBLIC_KEY` = the `age1...` line printed by age-keygen.
3. Repository secret (same page, Secrets): `NEON_DATABASE_URL` = the Neon connection string (a read-only role is enough; use the direct host, not the pooled one).
4. Run the workflow once by hand (Actions, Neon backup, Run workflow) and check that the artifact appears.

Until the secret and the variable both exist the job fails (red) with an error annotation, so a missing backup is never silent.

How to check that the backup is on: in the Actions tab the latest Neon backup run is green and has an artifact `neon-backup` (kept 14 days), and the file `neon-YYYYMMDD.dump.age` decrypts with the private key (`age -d -i backup-key.txt`).

### Restore

1. Download and unzip the `neon-backup` artifact.
2. Decrypt: `age -d -i backup-key.txt neon-YYYYMMDD.dump.age > neon.dump`.
3. Restore into a new empty database: `pg_restore --no-owner -d "<new database url>" neon.dump`.

### Restore check

`ci/restore-check.sh` decrypts a dump, starts a throwaway `postgres:17` in Docker, restores the dump and prints the table and row counts. Needs Docker and age:

```sh
ci/restore-check.sh backup-key.txt neon-YYYYMMDD.dump.age
```

Exit code 0 means the dump restores and contains tables. Run it monthly.
