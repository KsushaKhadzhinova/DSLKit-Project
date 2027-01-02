# Обратная инженерия: OpenAPI в диаграммы классов и последовательности UML

`openapiToClass(input, lang, title)` и `openapiToSequence(input, path, method, lang, title)` из `site/js/utils/reverse-openapi-uml.js` дополняют импорт в ERD (см. [REVERSE-ERD.md](REVERSE-ERD.md)). Вход: JSON, YAML или уже прочитанный объект; результат `{ ok, code, warnings }` или `{ ok: false, reason, warnings }`. Код открывается в редакторе как `diagram uml class` или `diagram uml sequence`.

## Диаграмма классов из components.schemas

- Каждая схема становится классом; схема с `enum` становится классом `<<enum>>` со значениями.
- Поля: `+ имя: тип`. Тип: `format` (`int64`), иначе `type`, `Name` для `$ref`, `Name[]` для массива. Поле вне `required` получает `?`.
- Свойство с `$ref` даёт ассоциацию `A "1" --> "0..1" B : поле`; массив `$ref` даёт `A "1" --> "0..*" B : поле`. Ссылка на схему, которой нет в документе, остаётся только в типе поля.
- `allOf`: член с `$ref` даёт наследование `Child --|> Parent`; встроенные члены добавляют свои свойства (и `required`) в класс.
- `definitions` (Swagger 2) читается как `components.schemas`.

## Диаграмма последовательности одного пути

`openapiToSequence(doc, '/pets/{id}', 'get')` даёт участников `Client` и `Server`, вызов `GET /pets/{id} (id, Body)` (имена параметров пути и запроса, тип тела запроса) и ответы по статусам: один ответ идёт простым возвратом, несколько образуют `alt` с веткой на статус (`200 Pet OK`: статус, тип тела, описание). Без метода (`''`) подряд идут все операции пути в порядке get, put, post, delete, options, head, patch, trace.

Отказы: `too-large`, `syntax`, `empty` (нет схем), `no-path`, `no-operation`. Пределы и безопасность те же, что у импорта в ERD: 1 МиБ, 200 схем, 200 полей, без регулярных выражений с повторяющимися группами, без сети.
