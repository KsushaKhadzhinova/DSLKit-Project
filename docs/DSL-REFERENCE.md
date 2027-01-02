# Справочник языка DSLKit

DSLKit описывает диаграмму текстом: первая строка называет нотацию, остальные строки объявляют элементы и связи. Одна строка, один элемент или одна связь. Строки с «//» это комментарии, пустые строки игнорируются. Подписи пишутся в двойных кавычках, внутри кавычек «\"» и «
» работают как обычно. Положение блока на доске задаётся необязательным атрибутом pos=XxY. Цвет блока графовых нотаций (DFD, BPMN, ГОСТ, состояния и других, где блоки рисуются из фигур) задаётся необязательным атрибутом color=#rrggbb или color=#rgb, например process 2 "Оплата" color=#ffcc00. Допустим только такой вид: названия цветов и функции вроде rgb() отклоняются ошибкой. Цвет текста выбирается автоматически (чёрный или белый, контраст не ниже 4,5). В PlantUML и Mermaid цвет попадает у блок-схем (стиль узла); у остальных нотаций он не переносится, и редактор сообщает об этом.

## Как это работает

1. Разбор: parseDiagram читает текст и строит модель с номерами строк и списком проблем.
2. Проверка: каждая нотация и общие строгие правила (strict.js) сообщают об ошибках и предупреждениях на русском и английском.
3. Отрисовка: собственный движок рисует SVG в браузере (site/js/notations), тот же код отдаёт сервер по POST /api/render.
4. Экспорт: из той же модели получаются Graphviz, Mermaid и PlantUML; через /api/external/<язык> текст на другом языке рисует внешний сервис.

## Грамматика

```
source     = header , { line } ;
header     = "diagram" , notation , [ kind ] , [ string ] ;
notation   = "idef0" | "dfd" | "erd" | "bpmn" | "uml" | ... ;  (GET /api/notations lists all)
kind       = word ;                      (only after "uml": class, sequence, state, ...)
line       = comment | declaration | relation | block-end ;
comment    = "//" , { any } ;
declaration= keyword , id , [ string ] , { attribute } ;
relation   = id , [ "." , port ] , arrow , id , [ "." , port ] , [ string ] ;
attribute  = word , [ "=" , value ] ;
id         = letter-or-digit , { letter-or-digit | "." | "-" } ;
string     = '"' , { char | "\\" , any } , '"' ;
```

## API

| Method | Path                       | Body and answer                                                                                   |
| ------ | -------------------------- | ------------------------------------------------------------------------------------------------- |
| GET    | `/api/notations`           | { notations: [{ id, short, name, header, formats, nodes, edges }] }                               |
| GET    | `/api/grammar`             | { grammar, header }                                                                               |
| GET    | `/api/engines`             | { own, external: [{ id, endpoint }] }                                                             |
| POST   | `/api/validate`            | { source, lang } -> { notation, valid, problems: [{ line, severity, code, message }] }            |
| POST   | `/api/parse`               | { source, lang } -> { notation, valid, problems, model }                                          |
| POST   | `/api/generate`            | { source, format, lang } -> { notation, format, text }                                            |
| POST   | `/api/render`              | { source, lang } -> { notation, valid, problems, svg } (Accept: image/svg+xml gives the bare SVG) |
| POST   | `/api/external/<language>` | { source } -> SVG of the external service (Kroki-compatible, KROKI_URL)                           |

## Импорт файлов и картинок

Мастер «Автоматическое построение» принимает файлы до 10 МБ. Формат определяется по содержимому, затем по расширению. Структурные форматы читает детерминированный импортёр без ключа ИИ (site/js/utils/diagram-file-import.js), картинки и PDF читает только ИИ сервера. Связи Mermaid всех видов (`--o`, `--x`, `<-->`, `==>`, `-.->`) становятся обычными связями: вид наконечника и двусторонность не переносятся. CSV читается по RFC 4180. Обрезанные до 80 знаков подписи, узлы с повторным id и незакрытая кавычка CSV перечисляются в замечаниях.

| Формат                                                                               | Результат                                                      |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| draw.io (.drawio, .dio, сжатое и несжатое), SVG (экспорт draw.io, Graphviz, Mermaid) | блок-схема ГОСТ, BPMN или граф, положения pos=XxY сохраняются  |
| JSON (nodes и edges, Cytoscape, Excalidraw, Lucid)                                   | граф или блок-схема ГОСТ                                       |
| BPMN 2.0 XML (.bpmn)                                                                 | BPMN с положениями из BPMNShape                                |
| XMI (.xmi, .uml)                                                                     | UML, диаграмма классов                                         |
| GraphML, GEXF, DOT (.dot, .gv), CSV и TSV со связями                                 | граф                                                           |
| Visio (.vdx, .vsdx)                                                                  | блок-схема ГОСТ или граф                                       |
| Mermaid (.mmd, .md), PlantUML (.puml, .plantuml, .pu, .wsd), DSLKit (.dsl), текст    | существующий импорт блок-схем, последовательностей и состояний |
| png, jpeg, webp, gif, pdf                                                            | только ИИ с ключом на сервере; BMP не принимается              |

## Нотации

### IDEF0 — функциональное моделирование

- Заголовок: `diagram idef0`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram idef0 "Обработка заказа"
box A1 "Принять заказ" {
 input: Заказ
 control: Политика продаж
 output: Принятый заказ
 mechanism: Менеджер
}
box A2 "Проверить склад" {
 input: Принятый заказ
 control: Правила склада
 output: Зарезервированный товар
}
box A3 "Отгрузить товар" {
 input: Зарезервированный товар
 control: Правила доставки
 output: Отправление
 mechanism: Курьер
}
arrow A1.output -> A2.input
arrow A2.output -> A3.input
```

Тот же пример на английском:

```
diagram idef0 "Order process"
box A1 "Receive order" {
 input: Order
 control: Sales policy
 output: Accepted order
 mechanism: Manager
}
box A2 "Check stock" {
 input: Accepted order
 control: Stock rules
 output: Reserved goods
}
box A3 "Ship goods" {
 input: Reserved goods
 control: Delivery rules
 output: Shipment
 mechanism: Courier
}
arrow A1.output -> A2.input
arrow A2.output -> A3.input
```

### IDEF1 — информационное моделирование

- Заголовок: `diagram idef1`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram idef1 "Информация о заказах"
entity Клиент {
  id: int pk
  имя: string
}
entity Заказ {
  id: int pk
  сумма: decimal
}
relationship Клиент 1:N Заказ "оформляет"
```

Тот же пример на английском:

```
diagram idef1 "Order information"
entity Customer {
  id: int pk
  name: string
}
entity Order {
  id: int pk
  total: decimal
}
relationship Customer 1:N Order "places"
```

### IDEF1X — моделирование данных

- Заголовок: `diagram idef1x`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram idef1x "Заказы"
entity Клиент {
  код_клиента: int pk
  имя: string
}
entity Заказ {
  код_заказа: int pk
  код_клиента: int fk
  оформлен: date
}
entity ПозицияЗаказа dependent {
  код_заказа: int pk fk
  номер_позиции: int pk
  количество: int
}
entity Счёт {
  код_счёта: int pk
  вид: string
}
entity Сберегательный {
  код_счёта: int pk fk
}
entity Расчётный {
  код_счёта: int pk fk
}
nonidentifying Клиент -> Заказ "оформляет"
identifying Заказ -> ПозицияЗаказа "содержит" P
category Счёт complete вид: Сберегательный, Расчётный
```

Тот же пример на английском:

```
diagram idef1x "Orders"
entity Customer {
  customer_id: int pk
  name: string
}
entity Order {
  order_id: int pk
  customer_id: int fk
  placed: date
}
entity OrderLine dependent {
  order_id: int pk fk
  line_no: int pk
  qty: int
}
entity Account {
  account_id: int pk
  kind: string
}
entity Savings {
  account_id: int pk fk
}
entity Checking {
  account_id: int pk fk
}
nonidentifying Customer -> Order "places"
identifying Order -> OrderLine "contains" P
category Account complete kind: Savings, Checking
```

### IDEF3 — потоки работ

- Заголовок: `diagram idef3`
- Элементы: `uob`, `and`, `or`, `xor`, `referent`
- Связи: `precedence`, `relational`, `objectflow`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram idef3 "Выполнение заказа"
uob u1 "Принять заказ" pos=110x180
xor j1 pos=260x180
uob u2 "Проверить склад" pos=440x130
uob u3 "Отклонить заказ" pos=440x240
xor j2 pos=620x180
uob u4 "Закрыть заказ" pos=780x180
referent r1 "Политика склада" pos=440x50
precedence u1 -> j1
precedence j1 -> u2
precedence j1 -> u3
precedence u2 -> j2
precedence u3 -> j2
precedence j2 -> u4
relational r1 -> u2
```

Тот же пример на английском:

```
diagram idef3 "Order fulfilment"
uob u1 "Receive order" pos=110x180
xor j1 pos=260x180
uob u2 "Check stock" pos=440x130
uob u3 "Reject order" pos=440x240
xor j2 pos=620x180
uob u4 "Close order" pos=780x180
referent r1 "Stock policy" pos=440x50
precedence u1 -> j1
precedence j1 -> u2
precedence j1 -> u3
precedence u2 -> j2
precedence u3 -> j2
precedence j2 -> u4
relational r1 -> u2
```

### IDEF4 — объектно-ориентированное проектирование

- Заголовок: `diagram idef4`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram idef4 "Транспорт"
class Транспорт {
  - скорость: int
  + двигаться(): void
}
class Автомобиль {
  + двери: int
}
class Двигатель {
  + мощность: int
}
Автомобиль --|> Транспорт
Автомобиль "1" *-- "1" Двигатель : имеет
```

Тот же пример на английском:

```
diagram idef4 "Vehicles"
class Vehicle {
  - speed: int
  + move(): void
}
class Car {
  + doors: int
}
class Engine {
  + power: int
}
Car --|> Vehicle
Car "1" *-- "1" Engine : has
```

### IDEF5 — онтологическое описание

- Заголовок: `diagram idef5`
- Элементы: `kind`, `individual`, `process`
- Связи: `isa`, `partof`, `instanceof`, `relation`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram idef5 "Организация"
kind Employee "Сотрудник"
kind Manager "Руководитель"
kind Team "Команда"
individual alice "Алиса"
process hire "Найм"
isa Manager -> Employee
partof Employee -> Team
instanceof alice -> Manager
relation Manager -> hire "выполняет"
```

Тот же пример на английском:

```
diagram idef5 "Organisation"
kind Employee "Employee"
kind Manager "Manager"
kind Team "Team"
individual alice "Alice"
process hire "Hiring"
isa Manager -> Employee
partof Employee -> Team
instanceof alice -> Manager
relation Manager -> hire "performs"
```

### DFD — диаграмма потоков данных

- Заголовок: `diagram dfd`
- Элементы: `entity`, `process`, `store`
- Связи: `flow`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram dfd "Заказ в интернет-магазине"
entity Клиент
entity Bank "Банк платежей"
process 1 "Проверить заказ"
process 2 "Принять оплату"
store D1 "Заказы"
flow Клиент -> 1 "заказ"
flow 1 -> D1 "проверенный заказ"
flow D1 -> 2 "заказ к оплате"
flow 2 -> Bank "запрос платежа"
flow Bank -> 2 "результат платежа"
flow 2 -> Клиент "чек"
```

Тот же пример на английском:

```
diagram dfd "Online order"
entity Customer
entity Bank "Payment bank"
process 1 "Validate order"
process 2 "Take payment"
store D1 "Orders"
flow Customer -> 1 "order"
flow 1 -> D1 "valid order"
flow D1 -> 2 "order to pay"
flow 2 -> Bank "payment request"
flow Bank -> 2 "payment result"
flow 2 -> Customer "receipt"
```

### ERD — диаграмма «сущность — связь»

- Заголовок: `diagram erd`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram erd "Магазин"
entity Клиент {
  id: int pk
  почта: string unique
}
entity Заказ {
  id: int pk
  код_клиента: int fk -> Клиент
  сумма: decimal
}
entity Товар {
  id: int pk
  название: string
}
relationship Клиент 1:N Заказ "оформляет"
relationship Заказ N:M Товар "содержит"
```

Тот же пример на английском:

```
diagram erd "Shop"
entity Customer {
  id: int pk
  email: string unique
}
entity Order {
  id: int pk
  customer_id: int fk -> Customer
  total: decimal
}
entity Product {
  id: int pk
  name: string
}
relationship Customer 1:N Order "places"
relationship Order N:M Product "contains"
```

### ArchiMate 3.2 — архитектура предприятия (экспериментальная)

- Заголовок: `diagram archimate`
- Элементы: `business-actor`, `business-role`, `business-process`, `business-service`, `business-object`, `application-component`, `application-service`, `application-interface`, `data-object`, `node`, `system-software`, `technology-service`, `artifact`
- Связи: `composition`, `aggregation`, `assignment`, `realization`, `serving`, `access`, `influence`, `triggering`, `flow`, `specialization`, `association`
- Экспорт: graphviz, mermaid, plantuml

Экспериментальная нотация: правила названы по ArchiMate 3.2 (The Open Group), пункты стандарта не подтверждены. Слои: бизнес (`business-actor`, `business-role`, `business-process`, `business-service`, `business-object`), приложение (`application-component`, `application-service`, `application-interface`, `data-object`), технология (`node`, `system-software`, `technology-service`, `artifact`). Слой задаёт цвет по умолчанию, `color=#rrggbb` его меняет.

Связи: `composition`, `aggregation`, `assignment`, `realization`, `serving`, `access`, `influence`, `triggering`, `flow`, `specialization`, `association`. Предупреждения: состав, агрегация и специализация между слоями, serving снизу вверх нарушен, триггер и поток не между процессами и услугами. Ошибка: access не к пассивному элементу (бизнес-объект, объект данных, артефакт).

Пример:

```
diagram archimate "Онлайн-заказ"
business-actor client "Клиент"
business-process order "Оформление заказа"
business-object invoice "Счёт"
application-service ordering "Услуга заказа"
application-component shop "Приложение магазина"
data-object orders "Данные заказов"
node server "Веб-сервер"
artifact war "shop.war"
serving ordering -> order
realization shop -> ordering
access order -> invoice
access shop -> orders
assignment server -> shop
realization war -> shop
serving order -> client
```

Тот же пример на английском:

```
diagram archimate "Online order"
business-actor client "Client"
business-process order "Handle order"
business-object invoice "Invoice"
application-service ordering "Ordering service"
application-component shop "Shop application"
data-object orders "Order data"
node server "Web server"
artifact war "shop.war"
serving ordering -> order
realization shop -> ordering
access order -> invoice
access shop -> orders
assignment server -> shop
realization war -> shop
serving order -> client
```

### BPMN — бизнес-процессы

- Заголовок: `diagram bpmn`
- Элементы: `pool`, `lane`, `start`, `end`, `intermediate`, `task`, `exclusive`, `inclusive`, `parallel`
- Связи: `flow`, `message`
- Экспорт: graphviz, mermaid, plantuml

`pool id "Название"` задаёт пул (участника), `lane id "Название" pool=p` дорожку пула. Элемент называет свой дом атрибутом: `lane=l` (пул берётся из дорожки) или `pool=p` (пул без дорожек). Пул рисуется рамкой с названием слева, дорожки внутри. Поток не заканчивается на пуле и дорожке и не пересекает границу пула. В текстовые экспорты (Graphviz, Mermaid, PlantUML) попадают только элементы процесса.

`message a -> b "Название"` задаёт поток сообщений: пунктирная линия между пулами. Концом может быть пул целиком («чёрный ящик»), но не дорожка и не шлюз. Поток сообщений не идёт внутри одного пула, из начального события и в конечное, и не входит в проверки потока управления.

Пример:

```
diagram bpmn "Обработка заказа"
start s "Заказ получен"
task t1 "Проверить заказ"
exclusive g1 "Товар в наличии?"
task t2 "Отгрузить товар"
task t3 "Уведомить клиента"
exclusive g2 "Слияние"
end e "Готово"
flow s -> t1
flow t1 -> g1
flow g1 -> t2 "да"
flow g1 -> t3 "нет"
flow t2 -> g2
flow t3 -> g2
flow g2 -> e
```

Тот же пример на английском:

```
diagram bpmn "Order handling"
start s "Order received"
task t1 "Check order"
exclusive g1 "In stock?"
task t2 "Ship goods"
task t3 "Notify customer"
exclusive g2 "Merge"
end e "Done"
flow s -> t1
flow t1 -> g1
flow g1 -> t2 "yes"
flow g1 -> t3 "no"
flow t2 -> g2
flow t3 -> g2
flow g2 -> e
```

### Сети Петри

- Заголовок: `diagram petri`
- Элементы: `place`, `transition`
- Связи: `arc`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram petri "Производитель и потребитель"
place free "Свободные места" tokens=2 pos=110x170
place used "Занятые места" pos=430x170
transition put "Произвести" pos=270x80
transition take "Потребить" pos=270x260
arc free -> put
arc put -> used
arc used -> take
arc take -> free
```

Тот же пример на английском:

```
diagram petri "Producer and consumer"
place free "Free slots" tokens=2 pos=110x170
place used "Used slots" pos=430x170
transition put "Produce" pos=270x80
transition take "Consume" pos=270x260
arc free -> put
arc put -> used
arc used -> take
arc take -> free
```

### Блок-схема по ГОСТ 19.701-90

- Заголовок: `diagram gost`
- Элементы: `start`, `end`, `process`, `decision`, `predefined`, `io`, `preparation`, `manual`, `document`, `connector`, `offpage`, `storage`, `display`, `keyboard`, `stored`, `memory`, `sequential`, `card`, `papertape`, `transfer`, `channel`, `skip`, `loopstart`, `loopend`, `concurrent`, `comment`
- Связи: `flow`, `note`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram gost "Сумма чисел"
start s "Начало"
io in "Ввод n"
preparation p "sum = 0"
loopstart ls "i = 1..n"
process a "sum = sum + i, i = i + 1"
loopend le "i = 1..n"
io out "Вывод sum"
end e "Конец"
flow s -> in
flow in -> p
flow p -> ls
flow ls -> a
flow a -> le
flow le -> out
flow out -> e
```

Тот же пример на английском:

```
diagram gost "Sum of numbers"
start s "Start"
io in "Input n"
preparation p "sum = 0"
loopstart ls "i = 1..n"
process a "sum = sum + i, i = i + 1"
loopend le "i = 1..n"
io out "Output sum"
end e "End"
flow s -> in
flow in -> p
flow p -> ls
flow ls -> a
flow a -> le
flow le -> out
flow out -> e
```

### Графы

- Заголовок: `diagram graph`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: graphviz, mermaid

Пример:

```
diagram graph "Дороги"
mode undirected
vertex A
vertex B
vertex D
vertex C
edge A -- B weight=4
edge A -- C weight=2
edge B -- C weight=1
edge B -- D weight=5
edge C -- D weight=8
path A -> D
```

Тот же пример на английском:

```
diagram graph "Roads"
mode undirected
vertex A
vertex B
vertex D
vertex C
edge A -- B weight=4
edge A -- C weight=2
edge B -- C weight=1
edge B -- D weight=5
edge C -- D weight=8
path A -> D
```

### DAG — ориентированный ациклический граф

- Заголовок: `diagram dag`
- Элементы: `task`
- Связи: `depend`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram dag "Конвейер сборки"
task fetch "Загрузка" duration=2 pos=110x150
task compile "Компиляция" duration=5 pos=310x90
task test "Тесты" duration=8 pos=510x90
task lint "Линтер" duration=3 pos=310x230
task package "Упаковка" duration=2 pos=710x150
depend fetch -> compile
depend fetch -> lint
depend compile -> test
depend lint -> package
depend test -> package
```

Тот же пример на английском:

```
diagram dag "Build pipeline"
task fetch "Fetch" duration=2 pos=110x150
task compile "Compile" duration=5 pos=310x90
task test "Test" duration=8 pos=510x90
task lint "Lint" duration=3 pos=310x230
task package "Package" duration=2 pos=710x150
depend fetch -> compile
depend fetch -> lint
depend compile -> test
depend lint -> package
depend test -> package
```

### UML — диаграмма классов

- Заголовок: `diagram uml class`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml class "Магазин"
abstract class Человек pos=170x120 {
  - имя: String
  + получитьИмя(): String
  {abstract} + описать(): String
}
interface Оплачиваемый pos=520x120 {
  + оплатить(сумма: Деньги): Чек
}
class Покупатель <<сущность>> pos=170x290 {
  - почта: String
  - /скидка: Деньги
  + оформитьЗаказ(товар: Товар): Заказ
}
class Заказ pos=520x290 {
  {static} # счётчик: Integer = 0
  + итого(): Деньги
}
class Товар pos=840x290 {
  + цена: Деньги
}
Покупатель --|> Человек
Заказ ..|> Оплачиваемый
Покупатель "1" --> "0..* : заказы" Заказ : оформляет
Заказ "1" *-- "1..*" Товар : содержит
Заказ ..> Товар
```

Тот же пример на английском:

```
diagram uml class "Shop"
abstract class Person pos=170x120 {
  - name: String
  + getName(): String
  {abstract} + describe(): String
}
interface Payable pos=520x120 {
  + pay(amount: Money): Receipt
}
class Customer <<entity>> pos=170x290 {
  - email: String
  - /discount: Money
  + placeOrder(item: Item): Order
}
class Order pos=520x290 {
  {static} # count: Integer = 0
  + total(): Money
}
class Item pos=840x290 {
  + price: Money
}
Customer --|> Person
Order ..|> Payable
Customer "1 : buyer" --> "0..* : orders" Order : places
Order "1" *-- "1..* : lines" Item : contains
Order ..> Item : uses
```

### UML — диаграмма объектов

- Заголовок: `diagram uml object`
- Элементы: `object`
- Связи: `link`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml object "Снимок заказа"
object c1 "алиса : Покупатель"
object o1 "заказ42 : Заказ"
object i1 "книга : Товар"
link c1 -> o1 "оформляет"
link o1 -> i1 "содержит"
```

Тот же пример на английском:

```
diagram uml object "Order snapshot"
object c1 "alice : Customer"
object o1 "order42 : Order"
object i1 "book : Item"
link c1 -> o1 "places"
link o1 -> i1 "contains"
```

### UML — диаграмма компонентов

- Заголовок: `diagram uml component`
- Элементы: `component`, `interface`
- Связи: `provide`, `require`, `delegate`, `depend`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml component "Сервисы магазина"
component web "Веб-интерфейс"
component api "API заказов"
component db "Драйвер базы данных"
interface IOrder
interface ISql
provide api -> IOrder
require web -> IOrder
require api -> ISql
provide db -> ISql
```

Тот же пример на английском:

```
diagram uml component "Shop services"
component web "Web UI"
component api "Order API"
component db "Database driver"
interface IOrder
interface ISql
provide api -> IOrder
require web -> IOrder
require api -> ISql
provide db -> ISql
```

### UML — составная структура

- Заголовок: `diagram uml composite`
- Элементы: `classifier`, `part`, `port`
- Связи: `connect`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml composite "Автомобиль"
classifier car "Автомобиль"
part engine "Двигатель" in=car pos=200x170
part gearbox "Коробка" in=car pos=440x170
part wheel "Колесо" in=car pos=680x170
port p1 "привод" of=engine pos=267x170
port p2 "вход" of=gearbox pos=369x170
port p3 "выход" of=gearbox pos=511x170
port p4 "ось" of=wheel pos=611x170
connect p1 -> p2 "момент"
connect p3 -> p4 "момент"
```

Тот же пример на английском:

```
diagram uml composite "Car"
classifier car "Car"
part engine "Engine" in=car pos=200x170
part gearbox "Gearbox" in=car pos=440x170
part wheel "Wheel" in=car pos=680x170
port p1 "drive" of=engine pos=267x170
port p2 "input" of=gearbox pos=369x170
port p3 "output" of=gearbox pos=511x170
port p4 "axle" of=wheel pos=611x170
connect p1 -> p2 "torque"
connect p3 -> p4 "torque"
```

### UML — диаграмма развёртывания

- Заголовок: `diagram uml deployment`
- Элементы: `node`, `device`, `environment`, `artifact`
- Связи: `deploy`, `communicate`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml deployment "Развёртывание магазина"
node server "Сервер приложений" pos=130x110
environment tomcat "Tomcat" pos=390x110
device phone "Мобильный телефон" pos=650x110
artifact app "shop.war" pos=390x240
artifact mobile "shop.apk" pos=650x240
deploy app -> tomcat
deploy mobile -> phone
communicate tomcat -> phone "HTTPS"
communicate server -> tomcat
```

Тот же пример на английском:

```
diagram uml deployment "Shop deployment"
node server "Application server" pos=130x110
environment tomcat "Tomcat" pos=390x110
device phone "Mobile phone" pos=650x110
artifact app "shop.war" pos=390x240
artifact mobile "shop.apk" pos=650x240
deploy app -> tomcat
deploy mobile -> phone
communicate tomcat -> phone "HTTPS"
communicate server -> tomcat
```

### UML — диаграмма пакетов

- Заголовок: `diagram uml package`
- Элементы: `package`, `element`
- Связи: `import`, `access`, `merge`, `contains`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml package "Модули магазина"
package shop "магазин" pos=330x90
package ui "интерфейс" pos=170x220
package domain "предметная область" pos=490x220
element order "Заказ" pos=490x340
contains shop -> ui
contains shop -> domain
contains domain -> order
import ui -> domain
```

Тот же пример на английском:

```
diagram uml package "Shop modules"
package shop "shop" pos=330x90
package ui "ui" pos=170x220
package domain "domain" pos=490x220
element order "Order" pos=490x340
contains shop -> ui
contains shop -> domain
contains domain -> order
import ui -> domain
```

### UML — диаграмма профилей

- Заголовок: `diagram uml profile`
- Элементы: `profile`, `metaclass`, `stereotype`
- Связи: `extend`, `generalize`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml profile "Профиль магазина"
profile shopProfile "Магазин"
metaclass Class
stereotype Сущность
stereotype Сервис
extend Сущность -> Class
extend Сервис -> Class
```

Тот же пример на английском:

```
diagram uml profile "Shop profile"
profile shopProfile "Shop"
metaclass Class
stereotype Entity
stereotype Service
extend Entity -> Class
extend Service -> Class
```

### UML — диаграмма вариантов использования

- Заголовок: `diagram uml usecase`
- Элементы: `actor`, `usecase`
- Связи: `link`, `include`, `extend`, `generalize`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml usecase "Интернет-магазин"
actor Покупатель pos=90x150
actor Продавец pos=90x330
usecase browse "Просмотреть каталог" pos=340x80
usecase order "Оформить заказ" pos=340x230
usecase pay "Оплатить" pos=600x230
usecase gift "Добавить подарочную упаковку" pos=340x380
link Покупатель -> browse
link Покупатель -> order
link Продавец -> order
include order -> pay
extend gift -> order
```

Тот же пример на английском:

```
diagram uml usecase "Online shop"
actor Customer pos=90x150
actor Clerk pos=90x330
usecase browse "Browse catalog" pos=340x80
usecase order "Place order" pos=340x230
usecase pay "Pay" pos=600x230
usecase gift "Add gift wrap" pos=340x380
link Customer -> browse
link Customer -> order
link Clerk -> order
include order -> pay
extend gift -> order
```

### UML — диаграмма деятельности

- Заголовок: `diagram uml activity`
- Элементы: `start`, `end`, `action`, `decision`, `merge`, `fork`, `join`
- Связи: `flow`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml activity "Ход заказа"
start s
action a1 "Принять заказ"
decision d "Товар в наличии?"
action a2 "Упаковать"
action a3 "Заказать у поставщика"
merge m
action a4 "Отправить"
end e
flow s -> a1
flow a1 -> d
flow d -> a2 "да"
flow d -> a3 "нет"
flow a2 -> m
flow a3 -> m
flow m -> a4
flow a4 -> e
```

Тот же пример на английском:

```
diagram uml activity "Order flow"
start s
action a1 "Receive order"
decision d "In stock?"
action a2 "Pack"
action a3 "Back-order"
merge m
action a4 "Ship"
end e
flow s -> a1
flow a1 -> d
flow d -> a2 "yes"
flow d -> a3 "no"
flow a2 -> m
flow a3 -> m
flow m -> a4
flow a4 -> e
```

### UML — диаграмма состояний

- Заголовок: `diagram uml state`
- Элементы: `initial`, `final`, `state`, `choice`
- Связи: `transition`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml state "Плеер"
initial i pos=60x170
state idle "Ожидание" pos=190x170
state running "Воспроизведение" pos=430x170
state paused "Пауза" pos=680x90
final f pos=680x250
transition i -> idle
transition idle -> running "старт"
transition running -> paused "пауза"
transition paused -> running "продолжить"
transition running -> f "стоп"
```

Тот же пример на английском:

```
diagram uml state "Player"
initial i pos=60x170
state idle "Idle" pos=190x170
state running "Running" pos=430x170
state paused "Paused" pos=680x90
final f pos=680x250
transition i -> idle
transition idle -> running "start"
transition running -> paused "pause"
transition paused -> running "resume"
transition running -> f "stop"
```

### UML — диаграмма последовательности

- Заголовок: `diagram uml sequence`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: mermaid, plantuml

Пример:

```
diagram uml sequence "Оформление заказа"
actor Покупатель
participant Магазин "Интернет-магазин"
participant Банк
participant Курьер
Покупатель -> Магазин : оформить заказ
loop "для каждого товара"
  Магазин -> Магазин : зарезервировать товар
end
Магазин -> Банк : списать с карты
Банк --> Магазин : одобрено
alt "оплата прошла"
  Магазин --> Покупатель : заказ принят
  create Курьер
  Магазин -> Курьер : новая доставка
  Курьер --> Магазин : доставлено
  destroy Курьер
else "оплата отклонена"
  Магазин ->> Покупатель : уведомление об отказе
end
```

Тот же пример на английском:

```
diagram uml sequence "Checkout"
actor Customer
participant Shop "Online shop"
participant Bank
participant Courier
Customer -> Shop : place order
loop "each item"
  Shop -> Shop : reserve stock
end
Shop -> Bank : charge card
Bank --> Shop : approved
alt "payment accepted"
  Shop --> Customer : order accepted
  create Courier
  Shop -> Courier : new delivery
  Courier --> Shop : delivered
  destroy Courier
else "payment declined"
  Shop ->> Customer : rejection notice
end
```

### UML — диаграмма коммуникации

- Заголовок: `diagram uml communication`
- Элементы: `object`
- Связи: `message`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml communication "Оформление заказа"
object c "покупатель : Покупатель"
object s "магазин : Магазин"
object b "банк : Банк"
message c -> s "1: оформить заказ"
message s -> b "1.1: списать с карты"
message s -> c "2: подтвердить"
```

Тот же пример на английском:

```
diagram uml communication "Checkout"
object c "customer : Customer"
object s "shop : Shop"
object b "bank : Bank"
message c -> s "1: place order"
message s -> b "1.1: charge card"
message s -> c "2: confirm"
```

### UML — диаграмма синхронизации

- Заголовок: `diagram uml timing`
- Элементы: пишутся в коде, см. пример
- Связи: пишутся в коде, см. пример
- Экспорт: plantuml

Пример:

```
diagram uml timing "Перекрёсток"
lifeline light "Светофор" states Красный, Зелёный, Жёлтый
lifeline car "Автомобиль" states Стоит, Едет
at 0 light Красный
at 0 car Стоит
at 30 light Зелёный
at 30 car Едет
at 60 light Жёлтый
at 70 light Красный
at 80 car Стоит
```

Тот же пример на английском:

```
diagram uml timing "Crossing"
lifeline light "Traffic light" states Red, Green, Yellow
lifeline car "Car" states Stopped, Moving
at 0 light Red
at 0 car Stopped
at 30 light Green
at 30 car Moving
at 60 light Yellow
at 70 light Red
at 80 car Stopped
```

### UML — обзор взаимодействий

- Заголовок: `diagram uml overview`
- Элементы: `start`, `end`, `interaction`, `decision`, `merge`, `fork`, `join`
- Связи: `flow`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram uml overview "Обзор оформления заказа"
start s
interaction i1 "Вход"
decision d "Данные верны?"
interaction i2 "Оформление"
interaction i3 "Показать ошибку"
merge m
end e
flow s -> i1
flow i1 -> d
flow d -> i2 "да"
flow d -> i3 "нет"
flow i2 -> m
flow i3 -> m
flow m -> e
```

Тот же пример на английском:

```
diagram uml overview "Checkout overview"
start s
interaction i1 "Login"
decision d "Valid?"
interaction i2 "Checkout"
interaction i3 "Show error"
merge m
end e
flow s -> i1
flow i1 -> d
flow d -> i2 "yes"
flow d -> i3 "no"
flow i2 -> m
flow i3 -> m
flow m -> e
```

### Ментальная карта

- Заголовок: `diagram mindmap`
- Элементы: `root`, `topic`
- Связи: `branch`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram mindmap "План обучения"
root r "Курс DSLKit"
topic server "Сервер"
topic client "Клиент"
topic ops "Эксплуатация"
topic api "REST API"
topic auth "Аутентификация"
topic react "React"
topic docker "Docker"
branch r -> server
branch r -> client
branch r -> ops
branch server -> api
branch server -> auth
branch client -> react
branch ops -> docker
```

Тот же пример на английском:

```
diagram mindmap "Learning plan"
root r "DSLKit course"
topic server "Server"
topic client "Client"
topic ops "Operations"
topic api "REST API"
topic auth "Authentication"
topic react "React"
topic docker "Docker"
branch r -> server
branch r -> client
branch r -> ops
branch server -> api
branch server -> auth
branch client -> react
branch ops -> docker
```

### Организационная структура

- Заголовок: `diagram orgchart`
- Элементы: `unit`, `person`
- Связи: `leads`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram orgchart "Команда проекта"
person head "Руководитель проекта"
unit dev "Разработка"
unit qa "Качество"
person lead "Технический лидер"
person dev1 "Разработчик"
person tester "Тестировщик"
leads head -> dev
leads head -> qa
leads dev -> lead
leads lead -> dev1
leads qa -> tester
```

Тот же пример на английском:

```
diagram orgchart "Project team"
person head "Head of project"
unit dev "Development"
unit qa "Quality"
person lead "Tech lead"
person dev1 "Developer"
person tester "Tester"
leads head -> dev
leads head -> qa
leads dev -> lead
leads lead -> dev1
leads qa -> tester
```

### IDEF0 — дерево узлов

- Заголовок: `diagram nodetree`
- Элементы: `context`, `node`
- Связи: `decomposes`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram nodetree "Обработка заказов"
node A0 "Обработать заказы"
node A1 "Принять заказ"
node A2 "Собрать товар"
node A3 "Доставить"
node A4 "Принять оплату"
node A11 "Проверить форму"
node A12 "Проверить склад"
node A13 "Подтвердить клиенту"
decomposes A0 -> A1
decomposes A0 -> A2
decomposes A0 -> A3
decomposes A0 -> A4
decomposes A1 -> A11
decomposes A1 -> A12
decomposes A1 -> A13
```

Тот же пример на английском:

```
diagram nodetree "Order processing"
node A0 "Process orders"
node A1 "Accept an order"
node A2 "Pack goods"
node A3 "Deliver"
node A4 "Take payment"
node A11 "Check the form"
node A12 "Check the stock"
node A13 "Confirm to the client"
decomposes A0 -> A1
decomposes A0 -> A2
decomposes A0 -> A3
decomposes A0 -> A4
decomposes A1 -> A11
decomposes A1 -> A12
decomposes A1 -> A13
```

### C4 — контекст, контейнеры, компоненты, код, динамика, развёртывание

- Заголовок: `diagram c4`
- Элементы: `person`, `system`, `external`, `container`, `component`, `database`, `code`, `boundary`, `deploy`
- Связи: `uses`, `step`, `runs`
- Экспорт: graphviz, mermaid, plantuml

Уровни C4 это отдельные диаграммы одной нотации (экспериментально, сверка с первоисточником не закончена). Контекст: `person`, `system`, `external`. Контейнеры, компоненты, код: `container`, `component`, `database`, `code`; `boundary id "Система"` рисуется рамкой вокруг элементов с `in=id`. Динамическая: связь `step a -> b "текст" n=1`, номера по порядку вызовов, каждый один раз. Развёртывание: `deploy id "Узел"` и связь `runs узел -> контейнер`. Уровни не смешивайте: система рядом с контейнерами, компонентами или кодом даёт предупреждение.

Пример:

```
diagram c4 "Контекст DSLKit"
person user "Автор диаграмм" pos=90x190
system dslkit "DSLKit" pos=340x190
external kroki "Сервис отрисовки Kroki" pos=620x100
external mail "Почтовый сервис" pos=620x280
uses user -> dslkit "пишет диаграммы"
uses dslkit -> kroki "просит нарисовать"
uses dslkit -> mail "отправляет письма"
```

Тот же пример на английском:

```
diagram c4 "DSLKit context"
person user "Diagram author" pos=90x190
system dslkit "DSLKit" pos=340x190
external kroki "Kroki rendering service" pos=620x100
external mail "Mail service" pos=620x280
uses user -> dslkit "writes diagrams"
uses dslkit -> kroki "asks to draw"
uses dslkit -> mail "sends notices"
```

### Схема компьютерной сети

- Заголовок: `diagram network`
- Элементы: `cloud`, `router`, `switch`, `server`, `client`, `database`
- Связи: `link`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram network "Сеть офиса"
cloud net "Интернет"
router r1 "Маршрутизатор"
switch sw "Коммутатор"
server web "Веб-сервер"
database db "База данных"
client c1 "Ноутбук"
client c2 "Телефон"
link net -> r1
link r1 -> sw
link sw -> web
link web -> db
link sw -> c1
link sw -> c2
```

Тот же пример на английском:

```
diagram network "Office network"
cloud net "Internet"
router r1 "Router"
switch sw "Switch"
server web "Web server"
database db "Database"
client c1 "Laptop"
client c2 "Phone"
link net -> r1
link r1 -> sw
link sw -> web
link web -> db
link sw -> c1
link sw -> c2
```

### Дерево решений

- Заголовок: `diagram decision`
- Элементы: `question`, `chance`, `outcome`
- Связи: `answer`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram decision "Выбор базы данных"
question q1 "Много пользователей одновременно?"
question q2 "Строгие связи между данными?"
outcome sqlite "SQLite"
outcome pg "PostgreSQL"
outcome mongo "MongoDB"
answer q1 -> q2 "да"
answer q1 -> sqlite "нет"
answer q2 -> pg "да"
answer q2 -> mongo "нет"
```

Тот же пример на английском:

```
diagram decision "Choose a database"
question q1 "Many users at once?"
question q2 "Strict relations?"
outcome sqlite "SQLite"
outcome pg "PostgreSQL"
outcome mongo "MongoDB"
answer q1 -> q2 "yes"
answer q1 -> sqlite "no"
answer q2 -> pg "yes"
answer q2 -> mongo "no"
```

### PERT — сетевой график

- Заголовок: `diagram pert`
- Элементы: `event`, `activity`
- Связи: `precedes`
- Экспорт: graphviz, mermaid, plantuml

`activity id "Название"` задаёт работу. Время: `duration=4` или три оценки PERT `o=2 m=4 p=6` (оптимистичная, вероятная, пессимистичная). Ожидаемое время te = (o + 4m + p) / 6 печатается под названием. `event id "Название"` это точка плана без длительности. `precedes a -> b`: b начинается после a.

Ошибки с номером строки: время не число, не хватает оценок, нарушен порядок o ≤ m ≤ p, цикл зависимостей. Предупреждения: нет времени, несколько начал или концов, работа без связей. Совет называет критический путь и его длину.

Пример:

```
diagram pert "Сетевой график релиза"
event start "Старт"
activity design "Проектирование" o=2 m=4 p=6
activity build "Разработка" o=5 m=8 p=17
activity docs "Документация" duration=4
activity test "Тестирование" o=2 m=3 p=4
event done "Релиз"
precedes start -> design
precedes design -> build
precedes design -> docs
precedes build -> test
precedes docs -> test
precedes test -> done
```

Тот же пример на английском:

```
diagram pert "Release network"
event start "Start"
activity design "Design" o=2 m=4 p=6
activity build "Build" o=5 m=8 p=17
activity docs "Write docs" duration=4
activity test "Test" o=2 m=3 p=4
event done "Release"
precedes start -> design
precedes design -> build
precedes design -> docs
precedes build -> test
precedes docs -> test
precedes test -> done
```

### RACI — матрица ответственности

- Заголовок: `diagram raci`
- Элементы: `role`, `task`
- Связи: `responsible`, `accountable`, `consulted`, `informed`
- Экспорт: graphviz, mermaid, plantuml

Строки матрицы это задачи (`task`), столбцы это роли (`role`). Роль связывается с задачей по виду участия: `responsible` (R, выполняет), `accountable` (A, отвечает за результат), `consulted` (C, консультирует), `informed` (I, получает сведения). Одна роль может иметь несколько букв в одной задаче: `accountable pm -> plan` и `responsible pm -> plan` дают в клетке R/A.

Ошибки с номером строки: у задачи больше одного A, связь идёт не от роли к задаче. Предупреждения: у задачи нет A или нет R (пока матрица пишется), повторная связь, роль без задач.

Пример:

```
diagram raci "Ответственность за релиз"
role pm "Руководитель проекта"
role dev "Разработчик"
role qa "Тестировщик"
role ops "Эксплуатация"
task plan "Спланировать релиз"
task build "Собрать версию"
task test "Проверить версию"
task deploy "Выложить в продакшн"
accountable pm -> plan
responsible pm -> plan
consulted dev -> plan
informed qa -> plan
accountable pm -> build
responsible dev -> build
informed ops -> build
accountable qa -> test
responsible qa -> test
consulted dev -> test
accountable ops -> deploy
responsible ops -> deploy
consulted dev -> deploy
informed pm -> deploy
```

Тот же пример на английском:

```
diagram raci "Release responsibilities"
role pm "Project manager"
role dev "Developer"
role qa "Tester"
role ops "Operations"
task plan "Plan the release"
task build "Build the version"
task test "Test the version"
task deploy "Deploy to production"
accountable pm -> plan
responsible pm -> plan
consulted dev -> plan
informed qa -> plan
accountable pm -> build
responsible dev -> build
informed ops -> build
accountable qa -> test
responsible qa -> test
consulted dev -> test
accountable ops -> deploy
responsible ops -> deploy
consulted dev -> deploy
informed pm -> deploy
```

### WBS — иерархическая структура работ

- Заголовок: `diagram wbs`
- Элементы: `project`, `deliverable`, `work`
- Связи: `contains`
- Экспорт: graphviz, mermaid, plantuml

`project id "Название"` задаёт корень, `deliverable` результат, `work` пакет работ (лист дерева). `contains a -> b`: блок a состоит из b. Коды вида 1, 1.1, 1.1.1 продолжают друг друга. Необязательное `effort=12` задаёт трудоёмкость блока.

Ошибки с номером строки: не один корень, несколько родителей, блок вне дерева, цикл, effort не число. Предупреждения: части у пакета работ, деление на одну часть, результат без пакетов работ, правило 100 % (части не дают целого), код не продолжает код родителя.

Пример:

```
diagram wbs "Сайт"
project 1 "Сайт"
deliverable 1.1 "Дизайн" effort=30
deliverable 1.2 "Разработка" effort=60
deliverable 1.3 "Запуск" effort=10
work 1.1.1 "Макеты страниц" effort=18
work 1.1.2 "Руководство по стилю" effort=12
work 1.2.1 "Клиентская часть" effort=35
work 1.2.2 "Серверная часть" effort=25
work 1.3.1 "Тестирование" effort=6
work 1.3.2 "Развёртывание" effort=4
contains 1 -> 1.1
contains 1 -> 1.2
contains 1 -> 1.3
contains 1.1 -> 1.1.1
contains 1.1 -> 1.1.2
contains 1.2 -> 1.2.1
contains 1.2 -> 1.2.2
contains 1.3 -> 1.3.1
contains 1.3 -> 1.3.2
```

Тот же пример на английском:

```
diagram wbs "Website"
project 1 "Website"
deliverable 1.1 "Design" effort=30
deliverable 1.2 "Development" effort=60
deliverable 1.3 "Launch" effort=10
work 1.1.1 "Page layouts" effort=18
work 1.1.2 "Style guide" effort=12
work 1.2.1 "Front end" effort=35
work 1.2.2 "Back end" effort=25
work 1.3.1 "Testing" effort=6
work 1.3.2 "Deployment" effort=4
contains 1 -> 1.1
contains 1 -> 1.2
contains 1 -> 1.3
contains 1.1 -> 1.1.1
contains 1.1 -> 1.1.2
contains 1.2 -> 1.2.1
contains 1.2 -> 1.2.2
contains 1.3 -> 1.3.1
contains 1.3 -> 1.3.2
```

### eEPC — цепочка процессов по событиям

- Заголовок: `diagram epc`
- Элементы: `event`, `function`, `and`, `or`, `xor`
- Связи: `flow`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram epc "Обработка заказа"
event e1 "Заказ получен"
function f1 "Проверить заказ"
xor g1 "XOR"
event e2 "Заказ верен"
event e3 "Заказ неверен"
function f2 "Отгрузить товар"
function f3 "Отклонить заказ"
event e4 "Товар отгружен"
event e5 "Заказ отклонён"
flow e1 -> f1
flow f1 -> g1
flow g1 -> e2
flow g1 -> e3
flow e2 -> f2
flow e3 -> f3
flow f2 -> e4
flow f3 -> e5
```

Тот же пример на английском:

```
diagram epc "Order handling"
event e1 "Order received"
function f1 "Check order"
xor g1 "XOR"
event e2 "Order is valid"
event e3 "Order is invalid"
function f2 "Ship goods"
function f3 "Reject order"
event e4 "Goods shipped"
event e5 "Order rejected"
flow e1 -> f1
flow f1 -> g1
flow g1 -> e2
flow g1 -> e3
flow e2 -> f2
flow e3 -> f3
flow f2 -> e4
flow f3 -> e5
```

### Диаграмма Ганта

- Заголовок: `diagram gantt`
- Элементы: `task`, `milestone`, `group`
- Связи: `depends`
- Экспорт: plantuml, mermaid

`task id "Название"` задаёт задачу. Начало: `start=3` (номер дня) или `start=2026-03-02`. Длительность: `days=5`; вместо неё можно задать конец `end=`. Дата в `end` это последний день работы, число это точка на оси, где задача заканчивается. Без `start` задача начинается после самой поздней задачи, от которой зависит.

`done=40` показывает готовность в процентах, `color=#rrggbb` задаёт цвет, `milestone id` это веха без длительности.

`group id "Название"` задаёт заголовок группы, задача входит в неё через `group=id`. `depends a -> b`: b выполняется после a.

Ошибки с номером строки: цикл зависимостей, конец раньше начала, неизвестная задача или группа, зависимость от группы.

Шкала показывает дни, а если в коде есть даты, то даты. Критический путь выделен цветом. В тёмной теме холст подбирает цвета, как у остальных нотаций; в экспорте лист белый.

Пример:

```
diagram gantt "План выпуска"
group prep "Подготовка"
task design "Проектирование" days=5 done=100 group=prep
task build "Разработка" days=10 done=40 group=prep
task test "Тестирование" days=6
task docs "Документация" start=4 days=7
milestone release "Выпуск"
depends design -> build
depends build -> test
depends test -> release
depends docs -> release
```

Тот же пример на английском:

```
diagram gantt "Release plan"
group prep "Preparation"
task design "Design" days=5 done=100 group=prep
task build "Build" days=10 done=40 group=prep
task test "Test" days=6
task docs "Write docs" start=4 days=7
milestone release "Release"
depends design -> build
depends build -> test
depends test -> release
depends docs -> release
```

### ССП — сбалансированная система показателей

- Заголовок: `diagram bsc`
- Элементы: `goal`, `measure`
- Связи: `influence`, `measuredby`
- Экспорт: graphviz, mermaid, plantuml

Пример:

```
diagram bsc "Стратегическая карта"
goal f1 "Рост выручки" perspective=finance
goal c1 "Удержание клиентов" perspective=customer
goal p1 "Быстрая доставка" perspective=process
goal l1 "Обучение персонала" perspective=learning
measure m1 "Рост выручки, %" type=lag
measure m2 "Повторные покупки, %" type=lag
measure m3 "Срок доставки, дней" type=lead
measure m4 "Часов обучения на человека" type=lead
influence l1 -> p1 weight=1
influence p1 -> c1 weight=2
influence c1 -> f1 weight=4
measuredby f1 -> m1
measuredby c1 -> m2
measuredby p1 -> m3
measuredby l1 -> m4
```

Тот же пример на английском:

```
diagram bsc "Strategy map"
goal f1 "Grow revenue" perspective=finance
goal c1 "Retain customers" perspective=customer
goal p1 "Deliver faster" perspective=process
goal l1 "Train the staff" perspective=learning
measure m1 "Revenue growth, %" type=lag
measure m2 "Repeat purchases, %" type=lag
measure m3 "Delivery time, days" type=lead
measure m4 "Training hours per person" type=lead
influence l1 -> p1 weight=1
influence p1 -> c1 weight=2
influence c1 -> f1 weight=4
measuredby f1 -> m1
measuredby c1 -> m2
measuredby p1 -> m3
measuredby l1 -> m4
```
