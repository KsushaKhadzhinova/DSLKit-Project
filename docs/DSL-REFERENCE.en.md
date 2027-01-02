# DSLKit language reference

DSLKit describes a diagram as text: the first line names the notation, the other lines declare elements and links. One line is one element or one link. Lines starting with "//" are comments, blank lines are ignored. Labels go in double quotes; inside quotes backslash-quote and backslash-n work as usual. The place of a block on the board is the optional attribute pos=XxY. The colour of a block in graph notations (DFD, BPMN, GOST, state machines and others whose blocks are drawn from shapes) is the optional attribute color=#rrggbb or color=#rgb, for example process 2 "Pay" color=#ffcc00. Only this form is accepted: colour names and functions such as rgb() are rejected with an error. The text colour is chosen automatically (black or white, contrast at least 4.5). In PlantUML and Mermaid the colour is carried for flowcharts (a node style); other notations do not carry it, and the editor says so.

## How it works

1. Parsing: parseDiagram reads the text and builds a model with line numbers and a list of problems.
2. Checking: every notation and the shared strict rules (strict.js) report errors and warnings in Russian and English.
3. Drawing: the own engine draws SVG in the browser (site/js/notations), and the server returns the same drawing for POST /api/render.
4. Export: the same model gives Graphviz, Mermaid and PlantUML; text in another language is drawn by an external service through /api/external/<language>.

## Grammar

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

## Importing files and pictures

The wizard "Automatic build" takes files up to 10 MB. The format is found by the content first, then by the extension. Structured formats are read by the deterministic importer without an AI key (site/js/utils/diagram-file-import.js); pictures and PDF are read only by the AI of the server. Mermaid links of every form (`--o`, `--x`, `<-->`, `==>`, `-.->`) become plain links: the arrowhead and the double direction are not carried over. CSV is read by RFC 4180. Labels cut to 80 characters, nodes with a repeated id and an unclosed CSV quote are listed in the notes.

| Format                                                                                 | Result                                                         |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| draw.io (.drawio, .dio, compressed or not), SVG (export of draw.io, Graphviz, Mermaid) | GOST flowchart, BPMN or graph, positions pos=XxY are kept      |
| JSON (nodes and edges, Cytoscape, Excalidraw, Lucid)                                   | graph or GOST flowchart                                        |
| BPMN 2.0 XML (.bpmn)                                                                   | BPMN with the positions of BPMNShape                           |
| XMI (.xmi, .uml)                                                                       | UML class diagram                                              |
| GraphML, GEXF, DOT (.dot, .gv), CSV and TSV with links                                 | graph                                                          |
| Visio (.vdx, .vsdx)                                                                    | GOST flowchart or graph                                        |
| Mermaid (.mmd, .md), PlantUML (.puml, .plantuml, .pu, .wsd), DSLKit (.dsl), text       | the existing import of flowcharts, sequence and state diagrams |
| png, jpeg, webp, gif, pdf                                                              | only the AI with a key on the server; BMP is not accepted      |

## Notations

### IDEF0 — function modelling

- Header: `diagram idef0`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### IDEF1 — information modelling

- Header: `diagram idef1`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### IDEF1X — data modelling

- Header: `diagram idef1x`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### IDEF3 — process flows

- Header: `diagram idef3`
- Elements: `uob`, `and`, `or`, `xor`, `referent`
- Links: `precedence`, `relational`, `objectflow`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### IDEF4 — object-oriented design

- Header: `diagram idef4`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### IDEF5 — ontology description

- Header: `diagram idef5`
- Elements: `kind`, `individual`, `process`
- Links: `isa`, `partof`, `instanceof`, `relation`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### DFD — data flow diagram

- Header: `diagram dfd`
- Elements: `entity`, `process`, `store`
- Links: `flow`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### ERD — entity-relationship diagram

- Header: `diagram erd`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### ArchiMate 3.2 — enterprise architecture (experimental)

- Header: `diagram archimate`
- Elements: `business-actor`, `business-role`, `business-process`, `business-service`, `business-object`, `application-component`, `application-service`, `application-interface`, `data-object`, `node`, `system-software`, `technology-service`, `artifact`
- Links: `composition`, `aggregation`, `assignment`, `realization`, `serving`, `access`, `influence`, `triggering`, `flow`, `specialization`, `association`
- Export: graphviz, mermaid, plantuml

An experimental notation: the rules are named after ArchiMate 3.2 (The Open Group), the clauses are not confirmed. Layers: business (`business-actor`, `business-role`, `business-process`, `business-service`, `business-object`), application (`application-component`, `application-service`, `application-interface`, `data-object`), technology (`node`, `system-software`, `technology-service`, `artifact`). The layer sets the default colour, `color=#rrggbb` changes it.

Relationships: `composition`, `aggregation`, `assignment`, `realization`, `serving`, `access`, `influence`, `triggering`, `flow`, `specialization`, `association`. Warnings: composition, aggregation and specialization across layers, serving that points up the stack, triggering or flow not between processes and services. Error: access that does not end at a passive element (business object, data object, artifact).

Example:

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

The same example in Russian:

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

### BPMN — business processes

- Header: `diagram bpmn`
- Elements: `pool`, `lane`, `start`, `end`, `intermediate`, `task`, `exclusive`, `inclusive`, `parallel`
- Links: `flow`, `message`
- Export: graphviz, mermaid, plantuml

`pool id "Name"` declares a pool (a participant), `lane id "Name" pool=p` a lane of a pool. An element names its home with an attribute: `lane=l` (the pool is taken from the lane) or `pool=p` (a pool without lanes). A pool is drawn as a frame with its name on the left, the lanes inside. A flow does not end at a pool or a lane and does not cross the boundary of a pool. The text exports (Graphviz, Mermaid, PlantUML) carry only the elements of the process.

`message a -> b "Name"` declares a message flow: a dashed line between pools. An end may be a whole pool (a black box) but not a lane or a gateway. A message flow does not run inside one pool, out of a start event or into an end event, and it takes no part in the sequence flow checks.

Example:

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

The same example in Russian:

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

### Petri nets

- Header: `diagram petri`
- Elements: `place`, `transition`
- Links: `arc`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### Flowchart (GOST 19.701-90)

- Header: `diagram gost`
- Elements: `start`, `end`, `process`, `decision`, `predefined`, `io`, `preparation`, `manual`, `document`, `connector`, `offpage`, `storage`, `display`, `keyboard`, `stored`, `memory`, `sequential`, `card`, `papertape`, `transfer`, `channel`, `skip`, `loopstart`, `loopend`, `concurrent`, `comment`
- Links: `flow`, `note`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### Graphs

- Header: `diagram graph`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: graphviz, mermaid

Example:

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

The same example in Russian:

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

### DAG — directed acyclic graph

- Header: `diagram dag`
- Elements: `task`
- Links: `depend`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — class diagram

- Header: `diagram uml class`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — object diagram

- Header: `diagram uml object`
- Elements: `object`
- Links: `link`
- Export: graphviz, mermaid, plantuml

Example:

```
diagram uml object "Order snapshot"
object c1 "alice : Customer"
object o1 "order42 : Order"
object i1 "book : Item"
link c1 -> o1 "places"
link o1 -> i1 "contains"
```

The same example in Russian:

```
diagram uml object "Снимок заказа"
object c1 "алиса : Покупатель"
object o1 "заказ42 : Заказ"
object i1 "книга : Товар"
link c1 -> o1 "оформляет"
link o1 -> i1 "содержит"
```

### UML — component diagram

- Header: `diagram uml component`
- Elements: `component`, `interface`
- Links: `provide`, `require`, `delegate`, `depend`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — composite structure diagram

- Header: `diagram uml composite`
- Elements: `classifier`, `part`, `port`
- Links: `connect`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — deployment diagram

- Header: `diagram uml deployment`
- Elements: `node`, `device`, `environment`, `artifact`
- Links: `deploy`, `communicate`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — package diagram

- Header: `diagram uml package`
- Elements: `package`, `element`
- Links: `import`, `access`, `merge`, `contains`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — profile diagram

- Header: `diagram uml profile`
- Elements: `profile`, `metaclass`, `stereotype`
- Links: `extend`, `generalize`
- Export: graphviz, mermaid, plantuml

Example:

```
diagram uml profile "Shop profile"
profile shopProfile "Shop"
metaclass Class
stereotype Entity
stereotype Service
extend Entity -> Class
extend Service -> Class
```

The same example in Russian:

```
diagram uml profile "Профиль магазина"
profile shopProfile "Магазин"
metaclass Class
stereotype Сущность
stereotype Сервис
extend Сущность -> Class
extend Сервис -> Class
```

### UML — use case diagram

- Header: `diagram uml usecase`
- Elements: `actor`, `usecase`
- Links: `link`, `include`, `extend`, `generalize`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — activity diagram

- Header: `diagram uml activity`
- Elements: `start`, `end`, `action`, `decision`, `merge`, `fork`, `join`
- Links: `flow`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — state machine diagram

- Header: `diagram uml state`
- Elements: `initial`, `final`, `state`, `choice`
- Links: `transition`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — sequence diagram

- Header: `diagram uml sequence`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: mermaid, plantuml

Example:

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

The same example in Russian:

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

### UML — communication diagram

- Header: `diagram uml communication`
- Elements: `object`
- Links: `message`
- Export: graphviz, mermaid, plantuml

Example:

```
diagram uml communication "Checkout"
object c "customer : Customer"
object s "shop : Shop"
object b "bank : Bank"
message c -> s "1: place order"
message s -> b "1.1: charge card"
message s -> c "2: confirm"
```

The same example in Russian:

```
diagram uml communication "Оформление заказа"
object c "покупатель : Покупатель"
object s "магазин : Магазин"
object b "банк : Банк"
message c -> s "1: оформить заказ"
message s -> b "1.1: списать с карты"
message s -> c "2: подтвердить"
```

### UML — timing diagram

- Header: `diagram uml timing`
- Elements: written in the code, see the example
- Links: written in the code, see the example
- Export: plantuml

Example:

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

The same example in Russian:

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

### UML — interaction overview diagram

- Header: `diagram uml overview`
- Elements: `start`, `end`, `interaction`, `decision`, `merge`, `fork`, `join`
- Links: `flow`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### Mind map

- Header: `diagram mindmap`
- Elements: `root`, `topic`
- Links: `branch`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### Organisation chart

- Header: `diagram orgchart`
- Elements: `unit`, `person`
- Links: `leads`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### IDEF0 — node tree

- Header: `diagram nodetree`
- Elements: `context`, `node`
- Links: `decomposes`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### DMN — decision requirements diagram (DRD)

- Header: `diagram dmn`
- Elements: `decision`, `input` (input data), `bkm` (business knowledge model), `source` (knowledge source)
- Links: `info` (information requirement), `knowledge` (knowledge requirement), `authority` (authority requirement)
- Export: graphviz, mermaid, plantuml
- Status: experimental, the rules are not checked against the text of the DMN standard (OMG); decision tables are not part of the notation yet

Example:

```
diagram dmn "Loan approval"
input app "Application"
input history "Credit history"
decision risk "Assess risk"
decision fraud "Check for fraud"
decision verdict "Approve the loan"
bkm policy "Lending policy"
source rules "Bank regulation"
info app -> risk
info history -> risk
info app -> fraud
info risk -> verdict
info fraud -> verdict
knowledge policy -> verdict
authority rules -> policy
```

The same example in Russian:

```
diagram dmn "Выдача кредита"
input app "Заявка"
input history "Кредитная история"
decision risk "Оценить риск"
decision fraud "Проверить на мошенничество"
decision verdict "Принять решение о кредите"
bkm policy "Кредитная политика"
source rules "Регламент банка"
info app -> risk
info history -> risk
info app -> fraud
info risk -> verdict
info fraud -> verdict
knowledge policy -> verdict
authority rules -> policy
```

### C4 — context, containers, components, code, dynamic, deployment

- Header: `diagram c4`
- Elements: `person`, `system`, `external`, `container`, `component`, `database`, `code`, `boundary`, `deploy`
- Links: `uses`, `step`, `runs`
- Export: graphviz, mermaid, plantuml

The C4 levels are separate diagrams of one notation (experimental, not yet checked against the source). Context: `person`, `system`, `external`. Containers, components, code: `container`, `component`, `database`, `code`; `boundary id "System"` is drawn as a frame round the elements with `in=id`. Dynamic: the link `step a -> b "text" n=1`, numbers in the order of the calls, each once. Deployment: `deploy id "Node"` and the link `runs node -> container`. Do not mix the levels: a system next to containers, components or code gives a warning.

Example:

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

The same example in Russian:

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

### Network diagram

- Header: `diagram network`
- Elements: `cloud`, `router`, `switch`, `server`, `client`, `database`
- Links: `link`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### Decision tree

- Header: `diagram decision`
- Elements: `question`, `chance`, `outcome`
- Links: `answer`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### PERT — network chart

- Header: `diagram pert`
- Elements: `event`, `activity`
- Links: `precedes`
- Export: graphviz, mermaid, plantuml

`activity id "Name"` declares a piece of work. Its time is `duration=4` or the three estimates of PERT `o=2 m=4 p=6` (optimistic, most likely, pessimistic). The expected time te = (o + 4m + p) / 6 is printed under the name. `event id "Name"` is a point of the plan with no length. `precedes a -> b`: b starts after a.

Errors with line numbers: a time that is not a number, missing estimates, the order o ≤ m ≤ p broken, a loop of dependencies. Warnings: no time, several starts or ends, an isolated work. A hint tells the critical path and its length.

Example:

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

The same example in Russian:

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

### RACI — responsibility matrix

- Header: `diagram raci`
- Elements: `role`, `task`
- Links: `responsible`, `accountable`, `consulted`, `informed`
- Export: graphviz, mermaid, plantuml

The rows of the matrix are tasks (`task`), the columns are roles (`role`). A role is linked to a task by the kind of its part: `responsible` (R, does the work), `accountable` (A, answers for the result), `consulted` (C, advises), `informed` (I, is told). One role may hold several letters in a task: `accountable pm -> plan` and `responsible pm -> plan` give R/A in the cell.

Errors with line numbers: a task with more than one A, a link that does not go from a role to a task. Warnings: a task with no A or no R (while the matrix is being written), a repeated link, a role without tasks.

Example:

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

The same example in Russian:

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

### WBS — work breakdown structure

- Header: `diagram wbs`
- Elements: `project`, `deliverable`, `work`
- Links: `contains`
- Export: graphviz, mermaid, plantuml

`project id "Name"` is the root, `deliverable` a result, `work` a work package (a leaf of the tree). `contains a -> b`: the block a consists of b. Codes such as 1, 1.1, 1.1.1 continue each other. The optional `effort=12` gives the effort of a block.

Errors with line numbers: not one root, several parents, a block outside the tree, a loop, effort that is not a number. Warnings: parts of a work package, a cut into one part, a deliverable without work packages, the 100% rule (the parts do not give the whole), a code that does not continue the code of its parent.

Example:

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

The same example in Russian:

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

### eEPC — event-driven process chain

- Header: `diagram epc`
- Elements: `event`, `function`, `and`, `or`, `xor`
- Links: `flow`
- Export: graphviz, mermaid, plantuml

Example:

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

The same example in Russian:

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

### Gantt chart

- Header: `diagram gantt`
- Elements: `task`, `milestone`, `group`
- Links: `depends`
- Export: plantuml, mermaid

`task id "Name"` declares a task. Its start is `start=3` (a day number) or `start=2026-03-02`. Its length is `days=5`, or give the end with `end=`. A date in `end` is the last day of work, a number is the point on the axis where the task stops. Without `start` a task follows the latest task it depends on.

`done=40` shows progress in percent, `color=#rrggbb` sets the colour, `milestone id` is a point without length.

`group id "Name"` is a group heading, a task joins it with `group=id`. `depends a -> b`: b comes after a.

Errors with line numbers: a loop of dependencies, an end before the start, an unknown task or group, a dependency on a group.

The axis shows days, or dates when the code has dates. The critical path is highlighted. In the dark theme the canvas adapts the colours, as for the other notations; an export has white paper.

Example:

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

The same example in Russian:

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
