# Обратная инженерия: SQL и OpenAPI в ERD

`sqlToErd(text, lang, title)` и `openapiToErd(input, lang, title)` из `site/js/utils/reverse-erd.js` превращают готовые описания в код ERD DSLKit. Результат: `{ ok, code, warnings }` или `{ ok: false, reason, warnings }` (`too-large`, `empty`, `syntax`). Код открывается в редакторе и возвращается в SQL через `erdToDdl` (см. [ERD-DDL.md](ERD-DDL.md)).

## SQL (PostgreSQL, SQLite)

- `CREATE TABLE [IF NOT EXISTS]` (также `TEMP`, `UNLOGGED`), имя со схемой (`public.users`, `"s"."t"`), имена в кавычках (`"x"`, `` `x` ``, `[x]`).
- Столбцы: тип (`character varying(50)` это `varchar(50)`, `double precision` это `double`, `timestamp with time zone` это `timestamptz`), `NOT NULL`, `PRIMARY KEY`, `UNIQUE`, `REFERENCES t (c)`.
- Ограничения таблицы: `PRIMARY KEY (...)`, `UNIQUE (...)` (один столбец), `FOREIGN KEY (...) REFERENCES ...` (один столбец); `ALTER TABLE ... ADD [CONSTRAINT n] FOREIGN KEY | PRIMARY KEY | UNIQUE`.
- Внешний ключ становится атрибутом `-> Таблица` и связью `Родитель 1:N Потомок` (`1:1`, если столбец уникален или первичный).
- Остальное (индексы, представления, `CHECK`, данные) пропускается. Комментарии `--` и `/* */` убираются.

## OpenAPI (JSON или YAML)

- `components.schemas` (OpenAPI 3) или `definitions` (Swagger 2); схема со `properties` становится сущностью.
- Типы: `integer` это `int`, `number` это `float`, `boolean` это `bool`, `string` это `string`; форматы `date-time`, `date`, `uuid`, `int64`, `binary` и другие сопоставляются. `required` даёт `notnull`, свойство `id` даёт `pk`.
- Свойство с `$ref` это столбец внешнего ключа и связь; массив `$ref` это связь `1:N`; остальные массивы пропускаются.
- YAML: подмножество, которое используют файлы OpenAPI (словари, списки, скаляры, кавычки, `[a, b]`, блоки `|` и `>`, комментарии). Якоря, теги и несколько документов не поддерживаются: результат `syntax`.

## Безопасность

Регулярных выражений с повторяющимися группами нет: текст читается за один проход по знакам. Вход ограничен 1 МиБ, 200 таблицами и 200 столбцами в таблице (лишнее пропускается с предупреждением), глубина YAML 40. Код не выполняется, сеть не используется. Имена, которые диаграмма не принимает, переписываются (с предупреждением), повторы нумеруются.
