// Russian variants of the starter sources of templates.js: the same keys, the same structure, the same DSL keywords.
// The titles, the labels, the descriptions and the names of the elements are Russian, the identifiers that only link
// elements stay short Latin ones. Every source is valid: it has no errors (a test parses all of them).
export const TEMPLATES_RU = {
  idef0: `diagram idef0 "Обработка заказа"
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
arrow A2.output -> A3.input`,
  idef1: `diagram idef1 "Информация о заказах"
entity Клиент {
  id: int pk
  имя: string
}
entity Заказ {
  id: int pk
  сумма: decimal
}
relationship Клиент 1:N Заказ "оформляет"`,
  idef1x: `diagram idef1x "Заказы"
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
category Счёт complete вид: Сберегательный, Расчётный`,
  idef3: `diagram idef3 "Выполнение заказа"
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
relational r1 -> u2`,
  idef4: `diagram idef4 "Транспорт"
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
Автомобиль "1" *-- "1" Двигатель : имеет`,
  idef5: `diagram idef5 "Организация"
kind Employee "Сотрудник"
kind Manager "Руководитель"
kind Team "Команда"
individual alice "Алиса"
process hire "Найм"
isa Manager -> Employee
partof Employee -> Team
instanceof alice -> Manager
relation Manager -> hire "выполняет"`,
  dfd: `diagram dfd "Заказ в интернет-магазине"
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
flow 2 -> Клиент "чек"`,
  erd: `diagram erd "Магазин"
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
relationship Заказ N:M Товар "содержит"`,
  bpmn: `diagram bpmn "Обработка заказа"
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
flow g2 -> e`,
  petri: `diagram petri "Производитель и потребитель"
place free "Свободные места" tokens=2 pos=110x170
place used "Занятые места" pos=430x170
transition put "Произвести" pos=270x80
transition take "Потребить" pos=270x260
arc free -> put
arc put -> used
arc used -> take
arc take -> free`,
  gost: `diagram gost "Сумма чисел"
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
flow out -> e`,
  graph: `diagram graph "Дороги"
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
path A -> D`,
  dag: `diagram dag "Конвейер сборки"
task fetch "Загрузка" duration=2 pos=110x150
task compile "Компиляция" duration=5 pos=310x90
task test "Тесты" duration=8 pos=510x90
task lint "Линтер" duration=3 pos=310x230
task package "Упаковка" duration=2 pos=710x150
depend fetch -> compile
depend fetch -> lint
depend compile -> test
depend lint -> package
depend test -> package`,
  'uml-class': `diagram uml class "Магазин"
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
Заказ ..> Товар`,
  'uml-object': `diagram uml object "Снимок заказа"
object c1 "алиса : Покупатель"
object o1 "заказ42 : Заказ"
object i1 "книга : Товар"
link c1 -> o1 "оформляет"
link o1 -> i1 "содержит"`,
  'uml-component': `diagram uml component "Сервисы магазина"
component web "Веб-интерфейс"
component api "API заказов"
component db "Драйвер базы данных"
interface IOrder
interface ISql
provide api -> IOrder
require web -> IOrder
require api -> ISql
provide db -> ISql`,
  'uml-composite': `diagram uml composite "Автомобиль"
classifier car "Автомобиль"
part engine "Двигатель" in=car pos=200x170
part gearbox "Коробка" in=car pos=440x170
part wheel "Колесо" in=car pos=680x170
port p1 "привод" of=engine pos=267x170
port p2 "вход" of=gearbox pos=369x170
port p3 "выход" of=gearbox pos=511x170
port p4 "ось" of=wheel pos=611x170
connect p1 -> p2 "момент"
connect p3 -> p4 "момент"`,
  'uml-deployment': `diagram uml deployment "Развёртывание магазина"
node server "Сервер приложений" pos=130x110
environment tomcat "Tomcat" pos=390x110
device phone "Мобильный телефон" pos=650x110
artifact app "shop.war" pos=390x240
artifact mobile "shop.apk" pos=650x240
deploy app -> tomcat
deploy mobile -> phone
communicate tomcat -> phone "HTTPS"
communicate server -> tomcat`,
  'uml-package': `diagram uml package "Модули магазина"
package shop "магазин" pos=330x90
package ui "интерфейс" pos=170x220
package domain "предметная область" pos=490x220
element order "Заказ" pos=490x340
contains shop -> ui
contains shop -> domain
contains domain -> order
import ui -> domain`,
  'uml-profile': `diagram uml profile "Профиль магазина"
profile shopProfile "Магазин"
metaclass Class
stereotype Сущность
stereotype Сервис
extend Сущность -> Class
extend Сервис -> Class`,
  'uml-usecase': `diagram uml usecase "Интернет-магазин"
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
extend gift -> order`,
  'uml-activity': `diagram uml activity "Ход заказа"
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
flow a4 -> e`,
  'uml-state': `diagram uml state "Плеер"
initial i pos=60x170
state idle "Ожидание" pos=190x170
state running "Воспроизведение" pos=430x170
state paused "Пауза" pos=680x90
final f pos=680x250
transition i -> idle
transition idle -> running "старт"
transition running -> paused "пауза"
transition paused -> running "продолжить"
transition running -> f "стоп"`,
  'uml-sequence': `diagram uml sequence "Оформление заказа"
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
end`,
  'uml-communication': `diagram uml communication "Оформление заказа"
object c "покупатель : Покупатель"
object s "магазин : Магазин"
object b "банк : Банк"
message c -> s "1: оформить заказ"
message s -> b "1.1: списать с карты"
message s -> c "2: подтвердить"`,
  'uml-timing': `diagram uml timing "Перекрёсток"
lifeline light "Светофор" states Красный, Зелёный, Жёлтый
lifeline car "Автомобиль" states Стоит, Едет
at 0 light Красный
at 0 car Стоит
at 30 light Зелёный
at 30 car Едет
at 60 light Жёлтый
at 70 light Красный
at 80 car Стоит`,
  'uml-overview': `diagram uml overview "Обзор оформления заказа"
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
flow m -> e`,
  mindmap: `diagram mindmap "План обучения"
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
branch ops -> docker`,
  nodetree: `diagram nodetree "Обработка заказов"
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
decomposes A1 -> A13`,
  orgchart: `diagram orgchart "Команда проекта"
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
leads qa -> tester`,
  c4: `diagram c4 "Контекст DSLKit"
person user "Автор диаграмм" pos=90x190
system dslkit "DSLKit" pos=340x190
external kroki "Сервис отрисовки Kroki" pos=620x100
external mail "Почтовый сервис" pos=620x280
uses user -> dslkit "пишет диаграммы"
uses dslkit -> kroki "просит нарисовать"
uses dslkit -> mail "отправляет письма"`,
  network: `diagram network "Сеть офиса"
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
link sw -> c2`,
  decision: `diagram decision "Выбор базы данных"
question q1 "Много пользователей одновременно?"
question q2 "Строгие связи между данными?"
outcome sqlite "SQLite"
outcome pg "PostgreSQL"
outcome mongo "MongoDB"
answer q1 -> q2 "да"
answer q1 -> sqlite "нет"
answer q2 -> pg "да"
answer q2 -> mongo "нет"`,
  archimate: `diagram archimate "Онлайн-заказ"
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
serving order -> client`,
  epc: `diagram epc "Обработка заказа"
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
flow f3 -> e5`,
  pert: `diagram pert "Сетевой график релиза"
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
precedes test -> done`,
  raci: `diagram raci "Ответственность за релиз"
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
informed pm -> deploy`,
  wbs: `diagram wbs "Сайт"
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
contains 1.3 -> 1.3.2`,
  gantt: `diagram gantt "План выпуска"
group prep "Подготовка"
task design "Проектирование" days=5 done=100 group=prep
task build "Разработка" days=10 done=40 group=prep
task test "Тестирование" days=6
task docs "Документация" start=4 days=7
milestone release "Выпуск"
depends design -> build
depends build -> test
depends test -> release
depends docs -> release`,
  bsc: `diagram bsc "Стратегическая карта"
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
measuredby l1 -> m4`,
};
