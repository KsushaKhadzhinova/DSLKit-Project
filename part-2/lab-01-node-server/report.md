# Лабораторная работа №1. Разработка серверного приложения на Node.js

## 1 Цель работы

Приобрести навыки создания серверного приложения на платформе Node.js с фреймворком Express: освоить маршрутизацию, обработку HTTP-запросов `GET`, `POST`, `PUT` и `DELETE` и формирование ответов сервера. Работа выполнена для проекта DSLKit, веб-редактора диаграмм как кода, тематика которого соответствует направлению SaaS. Сервер станет основой для подключения базы данных, аутентификации и клиентской части на `React`. Для достижения цели решаются задачи из условия: настройка проекта с Express, создание REST API для коллекции диаграмм, реализация маршрутов чтения, создания, замены и удаления, настройка обработки ошибок с подходящими кодами состояния и проверка маршрутов запросами. Исходный код размещен в репозитории https://github.com/KsushaKhadzhinova/DSLKit-Project в ветке lab21.

Предметная область курсового проекта связана с хранением диаграмм, заданных текстом. Пользователь редактора создает диаграмму, меняет ее текст и название, выбирает нотацию и приоритет, а затем удаляет ненужные записи. Каждое из этих действий соответствует одному запросу к серверу, поэтому набор маршрутов повторяет жизненный цикл диаграммы.

К результату предъявляются следующие требования. Сервер запускается одной командой на любом компьютере с платформой Node.js. Коды состояния соответствуют смыслу ответа, а тело ошибки имеет единый вид. Неверный ввод, в том числе значение из одних пробелов, слишком длинная строка и огромное число, не приводит к сбою сервера. Поведение каждого маршрута подтверждено автоматическими тестами, поэтому после правки кода проверка повторяется без ручной работы.

В ходе работы требуется знать модульную систему платформы Node.js и цикл событий, устройство приложения и промежуточных обработчиков фреймворка Express, назначение методов HTTP, способы передачи параметров в адресе, в строке запроса и в теле, а кроме того формат обмена данными JSON. Проверка результата выполняется тремя способами: браузером для запросов чтения, утилитой `curl` или программой Postman для остальных методов и автоматическими тестами. Каждая проверка сравнивает с ожидаемыми и код состояния, и тело ответа.

## 2 Краткие теоретические сведения

**Express.** Фреймворк надстраивается над модулем `http` платформы Node.js. Приложение это цепочка обработчиков: каждый получает запрос, ответ и функцию `next`, и либо отвечает клиенту, либо передает управление дальше. Порядок подключения обработчиков определяет порядок их вызова.

**Параметры запроса.** Часть пути вида `:id` попадает в `req.params`, строка запроса после знака вопроса в `req.query`, тело запроса в `req.body`. Тело в формате JSON разбирает промежуточный обработчик `express.json()`, для него клиент указывает заголовок `Content-Type: application/json`.

**REST.** Ресурс получает адрес, а действие над ним задает метод HTTP: `GET` читает, `POST` создает, `PUT` заменяет целиком, `DELETE` удаляет. Результат сообщает код состояния: 200 успешное чтение и замена, 201 создание, 204 удаление без тела, 400 неверный запрос, 404 ресурс не найден, 500 сбой сервера.

**Обработка ошибок.** Обработчик с четырьмя параметрами `(err, req, res, next)` считается обработчиком ошибок. Он подключается последним и получает все, что передано в `next(err)` или выброшено в обработчиках.

**Платформа Node.js.** Код выполняется в одном потоке, а ожидание ввода и вывода передается циклу событий. Пока один запрос ждет данные из сети, сервер принимает другие. Длительные вычисления в обработчике задерживают всех клиентов, поэтому размер тела запроса и длины полей ограничены заранее.

**Идемпотентность.** Повтор идемпотентного запроса не меняет состояние сервера по сравнению с однократным выполнением. Методы `GET`, `PUT` и `DELETE` идемпотентны, а `POST` при каждом повторе создает новую запись. Это свойство важно для клиента, который повторяет запрос после обрыва связи.

**Модули и зависимости.** Каждый файл проекта является отдельным модулем: он получает нужные функции вызовом `require` и отдает наружу только объявленные в `module.exports`. Сведения о зависимостях хранятся в файле `package.json`, а точные версии в файле `package-lock.json`, поэтому на другом компьютере устанавливается тот же набор пакетов. Зависимости разработки не требуются для работы готового сервера.

## 3 Ход работы

Работа выполнена по порядку из условия: настроен проект, реализованы маршруты и обработка ошибок, затем проведена проверка запросами и автоматическими тестами.

### 3.1 Предметная область и маршруты

Для DSLKit выбрана коллекция `diagrams`. Диаграмма содержит поля `title` (название), `notation` (нотация из списка `UML`, `BPMN`, `ERD`, `DFD`, `IDEF0`, `Petri`), `sourceCode` (текст диаграммы), `priority` (`low`, `normal` или `high`) и `owner` (владелец). Идентификатор `id` и время создания `createdAt` назначает сервер. Маршруты, коды ответов и примеры показаны в таблице 1.

Таблица 1 – Маршруты ресурса `diagrams`

| Метод  | Путь            | Успех                                        | Ошибки                                        | Пример запроса                 |
| ------ | --------------- | -------------------------------------------- | --------------------------------------------- | ------------------------------ |
| GET    | `/diagrams`     | 200, массив диаграмм                         | –                                             | `GET /diagrams`                |
| GET    | `/diagrams/:id` | 200, объект                                  | 400 неверный id, 404 нет диаграммы            | `GET /diagrams/1`              |
| POST   | `/diagrams`     | 201, созданный объект и заголовок `Location` | 400 неверные данные или JSON                  | `POST /diagrams` с телом JSON  |
| PUT    | `/diagrams/:id` | 200, обновленный объект                      | 400 неверный id или данные, 404 нет диаграммы | `PUT /diagrams/1` с телом JSON |
| PATCH  | `/diagrams/:id` | 200, объект с измененными полями             | 400 неверный id, данные или пустое тело, 404  | `PATCH /diagrams/1` с одним полем |
| DELETE | `/diagrams/:id` | 204, тело пустое                             | 400 неверный id, 404 нет диаграммы            | `DELETE /diagrams/2`           |
| любой  | другой путь     | –                                            | 404 в формате JSON                            | `GET /projects`                |

Для неподдерживаемого метода известного адреса сервер отвечает кодом 405 и перечисляет допустимые методы в заголовке `Allow`. Запрос `OPTIONS` по тому же адресу получает код 204 с этим заголовком, а запрос `HEAD` обрабатывается как `GET` без тела ответа. Путь с косой чертой в конце приводит к тому же обработчику.

### 3.2 Инициализация проекта

Проект создан командой `npm init`, установлены зависимости `express` и, как зависимость разработки, `nodemon`. В `package.json` добавлены скрипты `start` (`node server.js`), `dev` (`nodemon server.js`) и `test`. Порт задается переменной `PORT` из файла `.env`, а в репозиторий кладется только образец `.env.example`. Структура кода соответствует рекомендации условия и показана в таблице 2.

Таблица 2 – Структура проекта

| Файл                                     | Назначение                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `server.js`                              | Читает `.env`, запускает сервер на порту из `PORT` или 3000                |
| `src/app.js`                             | Функция `createApp(store)`: подключает JSON, маршруты и обработчики ошибок |
| `src/routes/diagrams.routes.js`          | Связывает методы и пути с обработчиками                                    |
| `src/controllers/diagrams.controller.js` | Обработчики пяти операций                                                  |
| `src/models/diagram.model.js`            | Хранилище в массиве, допустимые значения полей, начальные данные           |
| `src/middleware/validate.js`             | Проверка id и тела запроса                                                 |
| `src/middleware/error-handler.js`        | Ответ 404 для неизвестных путей и глобальный обработчик ошибок             |
| `src/errors.js`                          | Класс `HttpError` с кодом состояния                                        |

Проверка живости сервера вынесена в отдельный адрес `/health`, а значения пределов длины читаются из файла `limits.json` при запуске. Поврежденный файл пределов останавливает запуск с понятным сообщением.

### 3.3 Хранилище и обработчики

По условию работы данные временно хранятся в массиве в памяти, база данных не используется. Данные хранятся в массиве внутри функции `createDiagramStore`, которая возвращает методы `findAll`, `findById`, `create`, `replace` и `remove`. Счетчик идентификаторов растет и не использует номера удаленных записей повторно. Хранилище передается в `createApp` параметром, поэтому тесты получают чистые данные, а при подключении базы данных меняется только модель, но не маршруты. При запуске в хранилище лежат две учебные диаграммы.

Обработчики не проверяют данные сами. Разбор адреса и тела вынесен в `validate.js`: `parseId` принимает только положительное целое число, а `validateDiagram` проверяет, что тело это объект, что `title`, `sourceCode` и `owner` непустые строки, а `notation` и `priority` входят в допустимые списки. Поле `priority` необязательно и по умолчанию равно `normal`. Лишние поля отбрасываются, поэтому клиент не может записать произвольные ключи или задать `id`. Метод `PUT` заменяет диаграмму целиком и требует те же поля, что и `POST`. Метод `PATCH` меняет только присланные поля и оставляет остальные прежними, причем каждое присланное поле проверяется теми же правилами, а тело без единого известного поля дает 400. Время создания `createdAt` сервер ставит при создании записи в формате ISO 8601. Оно уникально у каждой записи: если две записи созданы в одну миллисекунду, следующая получает значение на миллисекунду позже. Клиент не может его задать, а `PUT` и `PATCH` его не меняют. По нему можно сортировать список.

### 3.4 Обработка ошибок

Все ошибки возвращаются в одном формате `{ "error": "сообщение" }`, а для неверных данных добавляется массив `details` с именем поля и причиной. Обработчики сообщают об ошибке вызовом `next(error)` с объектом `HttpError`, а глобальный обработчик из `error-handler.js` превращает его в ответ. Он же переводит ошибку разбора JSON в 400 с понятным сообщением, а любой непредвиденный сбой в 500 с общим текстом: подробности пишутся в журнал сервера и не доходят до клиента. Запрос к неизвестному пути получает 404 в формате JSON, а не страницу по умолчанию. Метод, которого нет у маршрута, например `POST` для `/diagrams/:id`, получает 405 с заголовком `Allow`. Идентификатор принимается только в виде десятичных цифр без ведущего нуля, поэтому значения вроде `0x1`, `1e0` и `01` дают 400. Повторное удаление уже удаленной диаграммы дает 404, потому что ресурса больше нет.

Заголовки безопасности добавляются к каждому ответу, включая ответы с ошибкой: запрещены встраивание в чужую страницу, угадывание типа содержимого и кеширование, а заголовок с названием фреймворка отключен. Запрос с телом не в формате JSON получает код 415, а слишком большое тело код 413. Так клиент узнает настоящую причину отказа, а не общее сообщение о неверных данных.

Непредвиденный сбой хранилища проверен тестом, в котором метод создания заменен на выбрасывающий ошибку. Клиент получает только код 500 и общий текст, а путь к файлу и сообщение исключения остаются в журнале сервера. В режиме хранения в массиве настоящего сбоя хранилища не возникает, поэтому подмена метода служит единственным способом воспроизвести это поведение.

### 3.5 Проверка

Запросы проверены командой `curl` и файлом `requests.http` для расширения `REST Client` редактора, а затем зафиксированы автоматическими тестами. Тесты используют встроенный модуль `node:test` и настоящие запросы к серверу на свободном порту. Всего выполняется 88 тестов, покрытие строк, ветвей и функций исходного кода составляет 100 %. Проверены все маршруты, ошибки данных, пробельные и слишком длинные значения, управляющие символы, огромное тело, параллельные запросы, поврежденный файл пределов, запуск без файла `.env` и точный вид ответов. Результаты запросов к запущенному серверу приведены в таблице 3.

Таблица 3 – Результаты запросов к запущенному серверу

| Запрос                                                       | Код | Тело ответа                                                 |
| ------------------------------------------------------------ | --- | ----------------------------------------------------------- |
| `GET /diagrams`                                              | 200 | массив из двух диаграмм                                     |
| `GET /diagrams/1`                                            | 200 | `{"id":1,"title":"Order processing","notation":"BPMN",...}` |
| `POST /diagrams` с полями title, notation, sourceCode, owner | 201 | созданная диаграмма с `id` 3 и приоритетом `normal`         |
| `PUT /diagrams/1`                                            | 200 | диаграмма с новыми значениями полей                         |
| `POST /diagrams` с пустым title и notation XYZ               | 400 | `{"error":"Invalid diagram data","details":[...]}`          |
| `GET /diagrams/99`                                           | 404 | `{"error":"Diagram 99 not found"}`                          |
| `DELETE /diagrams/2`                                         | 204 | пустое                                                      |
| `DELETE /diagrams/2` повторно                                | 404 | `{"error":"Diagram 2 not found"}`                           |
| `GET /diagrams/abc`                                          | 400 | `{"error":"Diagram id must be a positive integer"}`         |

Листинги файлов `server.js`, `app.js` и `diagrams.routes.js` приведены в приложении А, приложении Б и приложении В. Листинги файлов `diagrams.controller.js`, `diagram.model.js` и `validate.js` приведены в приложении Г, приложении Д и приложении Е. Листинг файла `error-handler.js` приведен в приложении Ж, а разбор параметров списка в приложении И. Каждый листинг соответствует файлу из репозитория и подставляется в отчет при его сборке, поэтому код в приложениях не расходится с проверенным.

Перед каждым запуском тестов создается новое хранилище, поэтому проверки не зависят друг от друга и от порядка выполнения. Для проверки нагрузки отправляются тысячи параллельных запросов, после чего сервер продолжает отвечать. Порог покрытия записан в команде `npm test`: если хотя бы одна строка или ветвь кода не выполняется, запуск считается неудачным. Стиль кода проверяется отдельной командой `npm run lint`. Замечания этой проверки исправлены полностью, поэтому ее вывод не содержит ни ошибок, ни предупреждений.

Сервер запущен командой `npm start`, сообщение консоли показано на рисунке 1.

![Консоль сервера](figures/01-server-start.png)

Рисунок 1 – Сообщение консоли после запуска сервера

Сообщение подтверждает, что сервер принимает запросы на порту 3000.

Запрос `GET /diagrams` открыт в браузере по адресу `http://localhost:3000/diagrams`, ответ с двумя начальными диаграммами показан на рисунке 2.

![Список диаграмм в браузере](figures/02-get-list.png)

Рисунок 2 – Список диаграмм в окне браузера

В ответе две начальные диаграммы, у каждой есть поле `createdAt` с уникальным значением.

Одна запись по адресу `http://localhost:3000/diagrams/1` показана на рисунке 3.

![Одна диаграмма в браузере](figures/03-get-one.png)

Рисунок 3 – Одна диаграмма в окне браузера

По номеру возвращается один объект, а не массив.

Запрос несуществующей записи по адресу `http://localhost:3000/diagrams/99` дает ошибку, показанную на рисунке 4.

![Ответ 404](figures/04-get-404.png)

Рисунок 4 – Ответ 404 для несуществующей диаграммы

Тело ответа в формате JSON называет номер, который не найден, код ответа 404.

Неверный номер в адресе `http://localhost:3000/diagrams/abc` отклоняется, как на рисунке 5.

![Ответ 400](figures/05-get-400.png)

Рисунок 5 – Ответ 400 для неверного номера

Значение не из цифр отклоняется с кодом 400 до обращения к хранилищу.

Браузер не отправляет запросы `POST`, `PUT`, `PATCH` и `DELETE` из адресной строки, поэтому они отправлены сценарием `shots/shots.mjs`, а настоящие запросы и ответы сервера выведены на странице: слева запрос, справа ответ. Создание диаграммы показано на рисунке 6.

![Создание диаграммы запросом POST](figures/06-post.png)

Рисунок 6 – Создание диаграммы запросом POST

Сервер отвечает кодом 201, возвращает созданный объект и указывает его адрес в заголовке `Location`. Номер и время создания назначены сервером, клиент их не передает. Заголовок `Content-Type` в запросе обязателен, без него сервер не разбирает тело как JSON. Значения `title` и `owner` перед сохранением очищаются от пробелов по краям. Неизвестные поля тела отбрасываются, поэтому клиент не может сохранить в записи произвольные сведения или подменить ее номер.

Полная замена той же записи показана на рисунке 7.

![Полная замена запросом PUT](figures/07-put.png)

Рисунок 7 – Полная замена запросом PUT

Все изменяемые поля получают новые значения, а номер и время создания остаются прежними. Повтор того же запроса не меняет состояние записи.

Изменение одного поля показано на рисунке 8.

![Изменение приоритета запросом PATCH](figures/08-patch.png)

Рисунок 8 – Изменение приоритета запросом PATCH

В теле передано только поле `priority`, остальные поля записи сохранили значения, заданные предыдущим запросом.

Отказ при неверных данных показан на рисунке 9.

![Ответ 400 на неверные данные](figures/09-post-invalid.png)

Рисунок 9 – Ответ 400 на неверные данные

Для каждого неверного поля названа причина, поэтому клиент видит все ошибки сразу. Новая запись при этом не создается.

Запрос частичного изменения с пустым телом показан на рисунке 10.

![Ответ 400 на пустое тело PATCH](figures/10-patch-empty.png)

Рисунок 10 – Ответ 400 на пустое тело PATCH

Тело без единого известного поля отклоняется, а в сообщении перечислены допустимые поля. Такая проверка защищает от запроса, который выглядит успешным, но ничего не меняет. Состояние записи после отказа остается тем же, что и до запроса.

Удаление записи показано на рисунке 11.

![Удаление диаграммы](figures/11-delete.png)

Рисунок 11 – Удаление диаграммы

Успешное удаление дает код 204 без тела ответа, так как возвращать после удаления нечего.

Повторное удаление той же записи показано на рисунке 12.

![Повторное удаление](figures/12-delete-again.png)

Рисунок 12 – Повторное удаление

Записи больше нет, поэтому повторный запрос дает код 404 с сообщением, а состояние хранилища не меняется. Повторное удаление идемпотентно по результату: после любого числа повторов записи нет. Номер удаленной диаграммы не выдается новой записи, поэтому старая ссылка не начинает указывать на чужие данные.

Тем же способом проверены адреса с неверным номером для методов замены и удаления: сервер отвечает кодом 400 и не обращается к хранилищу. Для несуществующего номера замена и частичное изменение дают код 404, а новая запись при этом не создается. Таким образом, ни один из изменяющих методов не создает данные случайно.

Результат команды `npm test` с числом тестов и общим покрытием кода показан на рисунке 13.

![Итог выполнения тестов](figures/13-tests.png)

Рисунок 13 – Итог выполнения тестов

Все тесты пройдены, а покрытие исходного кода полное.

### 3.6 Постраничный вывод и сортировка

Список принимает параметры `limit`, `offset`, `sort` и `order`. Параметр `limit` задает размер страницы, не меньше единицы и не больше 100, `offset` задает смещение от 0 до 1000000, `sort` выбирает поле из белого списка, а `order` принимает значения `asc` и `desc`. Без параметров возвращается весь список по возрастанию `id`, поэтому клиенты прежних работ продолжают работать. Ответ остается массивом, а полный размер выборки приходит в заголовке `X-Total-Count`. Числа читаются как строки не длиннее девяти цифр, поэтому значения `-1`, `1e9`, `0x10` и огромные числа получают ответ 400 со списком ошибок по полям. Имя поля сортировки проверяется по белому списку и не попадает в запрос к базе без проверки. Равные значения упорядочены по `id`, поэтому страницы не пересекаются. Разбор параметров вынесен в отдельный модуль, он приведен в приложении И. Параметр `notation` оставляет записи одной нотации, а параметр `q` ищет часть названия без учета регистра. Недопустимое значение дает ответ 400, а заголовок `X-Total-Count` считает отфильтрованный список.

### 3.7 Архитектура и компромиссы

Код разделен на слои: маршруты связывают адрес с функцией, контроллер решает, что ответить, модель хранит данные, а промежуточные обработчики проверяют ввод и превращают ошибки в единый ответ. Зависимости направлены в одну сторону. Маршрут знает контроллер, контроллер знает хранилище, а хранилище ничего не знает про HTTP. Это правило зависимостей из книги Р. Мартина «Чистая архитектура»: внутренние слои не зависят от внешних, поэтому массив можно заменить базой данных, не трогая маршруты. Хранилище передается в `createApp` параметром, и тесты подставляют свежее для каждой проверки.

Компромисс в том, что для учебного ресурса из одной сущности такая раскладка дает больше файлов, чем нужно. Контроллер из шести функций допустимо написать прямо в маршрутах. Слои оправданы тем, что в следующей работе массив заменяется базой данных. По Фаулеру («Шаблоны корпоративных приложений») это разделение на слои с отдельным слоем доступа к данным. Бизнес-правил в работе почти нет, поэтому отдельный слой сервисов не вводился, чтобы не усложнять код без пользы. Проверки вынесены в небольшие функции, а пределы лежат в файле `limits.json`. Так работает прием из «Рефакторинга» Фаулера: заменить «магическое число» именованной константой.

Порядок подключения обработчиков выбран по пути запроса. Сначала добавляются заголовки безопасности, затем разбирается тело, проверяется тип содержимого и только после этого выбирается маршрут. Обработчик неизвестного пути стоит после всех маршрутов, а глобальный обработчик ошибок последним, иначе ошибки предыдущих шагов до него не доходят.

Завершение работы сервера выполняется мягко. По сигналу остановки новые соединения не принимаются, начатые запросы доводятся до конца, а зависшее соединение не задерживает выход дольше пяти секунд. Это нужно при обновлении приложения, чтобы клиенты не получали обрыв связи посреди ответа. Повторный запуск после остановки возвращает хранилище к двум учебным записям.

Для переноса на другой компьютер достаточно получить код из репозитория, установить зависимости командой `npm install` и запустить сервер командой `npm start`. Файл `.env` нужен только для смены порта.

Источники: Мартин Р. Чистая архитектура. Искусство разработки программного обеспечения. СПб.: Питер, 2018. Фаулер М. Шаблоны корпоративных приложений. М.: Вильямс, 2016. Фаулер М. Рефакторинг. Улучшение существующего кода. 2-е изд. СПб.: Питер, 2019.

## 4 Ответы на контрольные вопросы

Номер по списку группы равен 26, поэтому из 16 вопросов условия даны ответы на 9-й, 10-й и 11-й.

9. Какие преимущества дает использование nodemon в процессе разработки?

   Nodemon следит за файлами проекта и сам перезапускает сервер после каждого сохранения, поэтому процесс не нужно останавливать и запускать вручную. Правка видна уже в следующем запросе, и цикл «изменил, проверил» становится короче. Пакет стоит как зависимость разработки и запускается командой `npm run dev`. В рабочем запуске его не применяют, там работает `npm start`, а перезапуск после сбоя берет на себя менеджер процессов.

10. В чем разница между методами PUT и PATCH? Какой из них вы реализовали и почему?

    `PUT` заменяет ресурс целиком: клиент присылает все обязательные поля, а пропущенные необязательные получают значения по умолчанию. `PATCH` меняет только присланные поля, остальные остаются прежними. `PUT` идемпотентен, повтор того же запроса оставляет то же состояние. `PATCH` идемпотентным быть не обязан, например команда «увеличить на 1» при повторе меняет результат. Реализованы оба метода: `PUT` требуется условием, а `PATCH` добавлен для небольших правок, например смены приоритета, когда незачем пересылать весь текст диаграммы. Ни один из методов не меняет `id` и `createdAt`.

11. Как можно добавить поддержку CORS в ваше приложение?

    Ответ дан теоретически. По политике одного источника браузер не отдает странице ответ сервера с другого источника, то есть с другой схемой, доменом или портом, если сервер явно этого не разрешил. Разрешение дает заголовок `Access-Control-Allow-Origin` с адресом клиента. Для запросов с методами вроде `PUT` или с заголовком `Content-Type: application/json` браузер сначала отправляет предварительный запрос `OPTIONS`, и сервер отвечает 204 с заголовками `Access-Control-Allow-Methods` и `Access-Control-Allow-Headers`. В Express это делает пакет `cors` или собственный обработчик из десяти строк, подключенный до маршрутов. Звездочку нельзя сочетать с передачей cookie, а список разрешенных адресов лучше брать из переменной окружения. В этой работе клиент и сервер пока на одном адресе, поэтому CORS не включен.

## Заключение

Для проекта DSLKit создан REST API ресурса `diagrams` на Express: шесть маршрутов выполняют чтение списка и одной записи, создание, полную замену, частичное обновление и удаление, у каждой записи есть уникальное время создания, данные временно лежат в массиве в памяти. Ошибки приводятся к единому формату JSON с кодами 400, 404 и 500 через глобальный обработчик, запуск в режиме разработки идет через `nodemon`, а автоматические тесты подтверждают поведение каждого маршрута. Структура с маршрутами, контроллерами и моделью позволит в следующей работе заменить массив базой данных без переписывания остального кода. Запросы подтверждены снимками окна браузера и записью обмена, снятой скриптом.

Все задачи из условия выполнены: настроен проект с фреймворком Express, реализованы чтение списка и одной записи, создание, замена и удаление, настроены обработка ошибок и коды состояния, проведена проверка запросами. Дополнительно реализовано частичное изменение методом `PATCH`, постраничный вывод, сортировка и поиск по названию.

Ограничение работы состоит в том, что после перезапуска сервера все изменения теряются и остаются две учебные записи. Кроме того, несколько копий сервера не разделяют общие данные. Эти ограничения снимаются в следующей работе подключением базы данных, после чего добавляются аутентификация и клиентская часть.

Получены навыки маршрутизации, разбора параметров запроса, проверки ввода на границе приложения, формирования ответов с подходящими кодами состояния и автоматической проверки серверного приложения.

## Приложение А (обязательное) Запуск

```js
const { createApp } = require('./src/app');

try {
  process.loadEnvFile();
} catch {
  // .env is optional, defaults apply
}

const port = Number(process.env.PORT) || 3000;

const server = createApp().listen(port, () => console.log(`Server running on http://localhost:${port}`));

// Graceful stop: no new connections, requests in flight finish, then the process ends. A hung connection cannot block the exit for long.
const SHUTDOWN_GRACE_MS = 5000;
const stop = (signal) => {
  console.log(`${signal} received, closing the server`);
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS).unref();
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
```

## Приложение Б (обязательное) Сборка сервера

```js
const express = require('express');
const { createDiagramStore } = require('./models/diagram.model');
const { createDiagramsController } = require('./controllers/diagrams.controller');
const { createDiagramsRouter } = require('./routes/diagrams.routes');
const { securityHeaders, requireJson } = require('./middleware/http');
const { LIMITS } = require('./models/diagram.model');
const { routeNotFound, errorHandler } = require('./middleware/error-handler');

const createApp = (store = createDiagramStore()) => {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  // Liveness probe for Docker and load balancers.
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  // The limit is set explicitly (limits.json), so it does not change with the library default.
  app.use(express.json({ limit: LIMITS.bodyBytes }));
  app.use(requireJson);
  app.use('/diagrams', createDiagramsRouter(createDiagramsController(store)));
  app.use(routeNotFound);
  app.use(errorHandler);
  return app;
};

module.exports = { createApp };
```

## Приложение В (обязательное) Маршруты

```js
const { Router } = require('express');
const { parseId, validateDiagram, validatePartial } = require('../middleware/validate');
const { allowMethods } = require('../middleware/http');

const createDiagramsRouter = (controller) => {
  const router = Router();
  router
    .route('/')
    .get(controller.list)
    .post(validateDiagram, controller.create)
    .all(allowMethods(['GET', 'POST']));
  router
    .route('/:id')
    .get(parseId, controller.get)
    .put(parseId, validateDiagram, controller.replace)
    .patch(parseId, validatePartial, controller.update)
    .delete(parseId, controller.remove)
    .all(allowMethods(['GET', 'PUT', 'PATCH', 'DELETE']));
  return router;
};

module.exports = { createDiagramsRouter };
```

## Приложение Г (обязательное) Контроллер

```js
const { notFound } = require('../errors');
const { parseListQuery } = require('../middleware/list-query');
const { NOTATIONS, LIMITS } = require('../models/diagram.model');

const missing = (id) => notFound(`Diagram ${id} not found`);

const SORTABLE = ['id', 'title', 'notation', 'priority', 'owner', 'createdAt'];

// Numbers compare as numbers, text with the locale rules, equal values keep the order of ids.
const byField = (sort, order) => (a, b) => {
  const result = typeof a[sort] === 'number' ? a[sort] - b[sort] : String(a[sort]).localeCompare(String(b[sort]));
  return (order === 'desc' ? -result : result) || a.id - b.id;
};

const createDiagramsController = (store) => ({
  // ?limit=&offset=&sort=&order=&notation=&q= (see list-query.js). The answer stays an array, the size of the filtered list comes in X-Total-Count.
  list: (req, res) => {
    const { limit, offset, sort, order, notation, q } = parseListQuery(req.query, SORTABLE, { notations: NOTATIONS, maxQuery: LIMITS.title });
    const all = store
      .findAll()
      .filter((d) => (notation === undefined || d.notation === notation) && (q === undefined || d.title.toLowerCase().includes(q)))
      .sort(byField(sort, order));
    res.set('X-Total-Count', String(all.length));
    res.json(all.slice(offset, limit === undefined ? undefined : offset + limit));
  },

  get: (req, res, next) => {
    const diagram = store.findById(req.diagramId);
    return diagram ? res.json(diagram) : next(missing(req.diagramId));
  },

  create: (req, res) => {
    const diagram = store.create(req.diagramFields);
    res.status(201).location(`/diagrams/${diagram.id}`).json(diagram);
  },

  replace: (req, res, next) => {
    const diagram = store.replace(req.diagramId, req.diagramFields);
    return diagram ? res.json(diagram) : next(missing(req.diagramId));
  },

  update: (req, res, next) => {
    const diagram = store.update(req.diagramId, req.diagramFields);
    return diagram ? res.json(diagram) : next(missing(req.diagramId));
  },

  remove: (req, res, next) => (store.remove(req.diagramId) ? res.status(204).end() : next(missing(req.diagramId))),
});

module.exports = { createDiagramsController };
```

## Приложение Д (обязательное) Модель

```js
// Length limits live in limits.json, so they are not scattered over the code.
const LIMITS = require('../../limits.json');

// A corrupt limits.json must stop the start with a clear message, not leave the app running with NaN limits.
const assertLimits = (limits) => {
  const bad = ['title', 'owner', 'sourceCode'].filter((name) => !Number.isSafeInteger(limits?.[name]) || limits[name] < 1);
  if (typeof limits?.bodyBytes !== 'string' || !/^\d+(b|kb|mb)$/i.test(limits.bodyBytes)) bad.push('bodyBytes');
  if (bad.length > 0) throw new Error(`limits.json is invalid, check: ${bad.join(', ')}`);
};
assertLimits(LIMITS);

const NOTATIONS = ['UML', 'BPMN', 'ERD', 'DFD', 'IDEF0', 'Petri'];
const PRIORITIES = ['low', 'normal', 'high'];
const DEFAULT_PRIORITY = 'normal';

const SEED = [
  { title: 'Order processing', notation: 'BPMN', sourceCode: 'start -> check -> pay -> ship', priority: 'high', owner: 'anna' },
  { title: 'Billing schema', notation: 'ERD', sourceCode: 'entity Invoice { id; total }', priority: 'normal', owner: 'boris' },
];

const createDiagramStore = (initial = SEED) => {
  let nextId = 1;
  let diagrams = [];
  let lastStamp = 0;

  // Creation time as an ISO string. Every record gets a strictly later value than the previous one,
  // even when two records are created in the same millisecond, so no two records look identical.
  const stamp = () => {
    lastStamp = Math.max(Date.now(), lastStamp + 1);
    return new Date(lastStamp).toISOString();
  };

  const create = (fields) => {
    const diagram = { id: nextId, ...fields, createdAt: stamp() };
    nextId += 1;
    diagrams.push(diagram);
    return diagram;
  };

  initial.forEach(create);

  return {
    findAll: () => [...diagrams],
    findById: (id) => diagrams.find((d) => d.id === id),
    create,
    replace: (id, fields) => {
      const index = diagrams.findIndex((d) => d.id === id);
      if (index < 0) return undefined;
      // PUT replaces the fields, the creation time stays the one of the first save.
      diagrams[index] = { id, ...fields, createdAt: diagrams[index].createdAt };
      return diagrams[index];
    },
    // PATCH changes only the sent fields, everything else keeps its value.
    update: (id, fields) => {
      const index = diagrams.findIndex((d) => d.id === id);
      if (index < 0) return undefined;
      diagrams[index] = { ...diagrams[index], ...fields };
      return diagrams[index];
    },
    remove: (id) => {
      const before = diagrams.length;
      diagrams = diagrams.filter((d) => d.id !== id);
      return diagrams.length < before;
    },
  };
};

module.exports = { assertLimits, NOTATIONS, PRIORITIES, DEFAULT_PRIORITY, LIMITS, createDiagramStore };
```

## Приложение Е (обязательное) Проверка ввода

```js
const { badRequest } = require('../errors');
const { NOTATIONS, PRIORITIES, DEFAULT_PRIORITY, LIMITS } = require('../models/diagram.model');

// Spaces of every kind plus zero-width characters (joiners, word joiner, BOM) look empty, so they count as empty.
const INVISIBLE = /[\s\u200B-\u200D\u2060\uFEFF]/g;
// Control characters (NUL, bell, escape) are not text; a single-line field must not carry them.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F]/;

// Text is checked after trimming, so a value of spaces is empty and the stored value is what was measured.
const text =
  (name, singleLine = false) =>
  (v) => {
    if (typeof v !== 'string' || v.replace(INVISIBLE, '') === '') return 'must be a non-empty string';
    if (singleLine && CONTROL.test(v)) return 'must not contain control characters';
    return v.trim().length <= LIMITS[name] || `must be at most ${LIMITS[name]} characters`;
  };
const TRIMMED = ['title', 'owner'];

const checks = {
  title: text('title', true),
  notation: (v) => NOTATIONS.includes(v) || `must be one of ${NOTATIONS.join(', ')}`,
  sourceCode: text('sourceCode'),
  priority: (v) => PRIORITIES.includes(v) || `must be one of ${PRIORITIES.join(', ')}`,
  owner: text('owner', true),
};

const parseId = (req, _res, next) => {
  // Number() would accept '0x1', '1e0' and ' 1', so the raw text is checked first.
  const id = Number(req.params.id);
  if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id)) return next(badRequest('Diagram id must be a positive integer'));
  req.diagramId = id;
  return next();
};

const isObject = (body) => body !== null && typeof body === 'object' && !Array.isArray(body);

// POST and PUT both carry the whole diagram, so one validator serves both.
// Priority is optional and falls back to the default; unknown fields are dropped.
const validateDiagram = (req, _res, next) => {
  const body = req.body;
  if (!isObject(body)) {
    return next(badRequest('Request body must be a JSON object'));
  }
  const fields = { ...body, priority: body.priority ?? DEFAULT_PRIORITY };
  const details = Object.entries(checks)
    .map(([name, check]) => ({ field: name, result: check(fields[name]) }))
    .filter(({ result }) => result !== true)
    .map(({ field, result }) => ({ field, message: result }));
  if (details.length > 0) return next(badRequest('Invalid diagram data', details));
  req.diagramFields = Object.fromEntries(Object.keys(checks).map((name) => [name, TRIMMED.includes(name) ? fields[name].trim() : fields[name]]));
  return next();
};

// PATCH carries only the fields to change. Each sent field gets the same check as in POST and PUT,
// missing fields are left alone, and a body without a single known field is refused.
const validatePartial = (req, _res, next) => {
  const body = req.body;
  if (!isObject(body)) return next(badRequest('Request body must be a JSON object'));
  const names = Object.keys(checks).filter((name) => Object.hasOwn(body, name));
  if (names.length === 0) return next(badRequest(`Send at least one of: ${Object.keys(checks).join(', ')}`));
  const details = names
    .map((name) => ({ field: name, result: checks[name](body[name]) }))
    .filter(({ result }) => result !== true)
    .map(({ field, result }) => ({ field, message: result }));
  if (details.length > 0) return next(badRequest('Invalid diagram data', details));
  req.diagramFields = Object.fromEntries(names.map((name) => [name, TRIMMED.includes(name) ? body[name].trim() : body[name]]));
  return next();
};

module.exports = { parseId, validateDiagram, validatePartial };
```

## Приложение Ж (обязательное) Ошибки

```js
const { notFound } = require('../errors');

const routeNotFound = (req, _res, next) => next(notFound(`Route ${req.method} ${req.path} not found`));

// Express treats a function with four parameters as error-handling middleware.
const errorHandler = (err, _req, res, next) => {
  // Once the response has started, only Express can close the connection properly.
  if (res.headersSent) return next(err);
  const malformedJson = err.type === 'entity.parse.failed';
  const status = malformedJson ? 400 : (err.status ?? 500);
  if (status >= 500) console.error(err);
  const body = {
    error: status >= 500 ? 'Internal server error' : malformedJson ? 'Malformed JSON in request body' : err.message,
  };
  if (err.details) body.details = err.details;
  return res.status(status).json(body);
};

module.exports = { routeNotFound, errorHandler };
```

## Приложение И (обязательное) Запрос списка

```js
const { badRequest } = require('../errors');

// Limits of the list query. The page size is capped so one request cannot ask for the whole table,
// and the numbers are read as short digit strings, so 1e9, -1, 0x10 or a huge value are refused with 400.
const MAX_LIMIT = 100;
const MAX_OFFSET = 1000000;
const ORDERS = ['asc', 'desc'];

// Reads ?limit=, ?offset=, ?sort=, ?order=, ?notation= and ?q= from req.query.
// sortable: the field names a client may sort by (a whitelist, so a field name never reaches the database unchecked).
// Without limit the whole list is returned (the clients of the earlier labs expect that), without sort the order is by id.
// A bad value throws the 400 error with the list of problems, Express 5 passes it to the error handler.
// filters: { notations: allowed values of ?notation=, maxQuery: longest ?q= }. ?q= is a case-insensitive part of the title.
const parseListQuery = (query, sortable, filters = {}) => {
  const problems = [];
  const integer = (name, min, max) => {
    const value = query[name];
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d{1,9}$/.test(value) || Number(value) < min || Number(value) > max) {
      problems.push({ field: name, message: `${name} must be an integer from ${min} to ${max}` });
      return undefined;
    }
    return Number(value);
  };
  const limit = integer('limit', 1, MAX_LIMIT);
  const offset = integer('offset', 0, MAX_OFFSET) ?? 0;

  const sort = query.sort ?? 'id';
  if (typeof sort !== 'string' || !sortable.includes(sort)) {
    problems.push({ field: 'sort', message: `sort must be one of: ${sortable.join(', ')}` });
  }
  const order = typeof query.order === 'string' ? query.order.toLowerCase() : (query.order ?? 'asc');
  if (!ORDERS.includes(order)) problems.push({ field: 'order', message: 'order must be asc or desc' });

  const { notations = [], maxQuery = 80 } = filters;
  let notation;
  if (query.notation !== undefined) {
    if (typeof query.notation !== 'string' || !notations.includes(query.notation)) problems.push({ field: 'notation', message: `notation must be one of: ${notations.join(', ')}` });
    else notation = query.notation;
  }
  let q;
  if (query.q !== undefined) {
    const text = typeof query.q === 'string' ? query.q.trim() : '';
    if (text === '' || text.length > maxQuery) problems.push({ field: 'q', message: `q must be text of 1 to ${maxQuery} characters` });
    else q = text.toLowerCase();
  }

  if (problems.length) throw badRequest('Invalid list query', problems);
  return { limit, offset, sort, order, notation, q };
};

module.exports = { parseListQuery, MAX_LIMIT, MAX_OFFSET };
```
