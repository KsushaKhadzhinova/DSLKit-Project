// Starter sources shown by the template buttons in the editor. Every template is valid: it has no errors.
export const TEMPLATES = {
  idef0: `diagram idef0 "Order process"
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
arrow A2.output -> A3.input`,
  idef1: `diagram idef1 "Order information"
entity Customer {
  id: int pk
  name: string
}
entity Order {
  id: int pk
  total: decimal
}
relationship Customer 1:N Order "places"`,
  idef1x: `diagram idef1x "Orders"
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
category Account complete kind: Savings, Checking`,
  idef3: `diagram idef3 "Order fulfilment"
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
relational r1 -> u2`,
  idef4: `diagram idef4 "Vehicles"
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
Car "1" *-- "1" Engine : has`,
  idef5: `diagram idef5 "Organisation"
kind Employee "Employee"
kind Manager "Manager"
kind Team "Team"
individual alice "Alice"
process hire "Hiring"
isa Manager -> Employee
partof Employee -> Team
instanceof alice -> Manager
relation Manager -> hire "performs"`,
  dfd: `diagram dfd "Online order"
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
flow 2 -> Customer "receipt"`,
  erd: `diagram erd "Shop"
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
relationship Order N:M Product "contains"`,
  bpmn: `diagram bpmn "Order handling"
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
flow g2 -> e`,
  petri: `diagram petri "Producer and consumer"
place free "Free slots" tokens=2 pos=110x170
place used "Used slots" pos=430x170
transition put "Produce" pos=270x80
transition take "Consume" pos=270x260
arc free -> put
arc put -> used
arc used -> take
arc take -> free`,
  gost: `diagram gost "Sum of numbers"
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
flow out -> e`,
  graph: `diagram graph "Roads"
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
  dag: `diagram dag "Build pipeline"
task fetch "Fetch" duration=2 pos=110x150
task compile "Compile" duration=5 pos=310x90
task test "Test" duration=8 pos=510x90
task lint "Lint" duration=3 pos=310x230
task package "Package" duration=2 pos=710x150
depend fetch -> compile
depend fetch -> lint
depend compile -> test
depend lint -> package
depend test -> package`,
  'uml-class': `diagram uml class "Shop"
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
Order ..> Item : uses`,
  'uml-object': `diagram uml object "Order snapshot"
object c1 "alice : Customer"
object o1 "order42 : Order"
object i1 "book : Item"
link c1 -> o1 "places"
link o1 -> i1 "contains"`,
  'uml-component': `diagram uml component "Shop services"
component web "Web UI"
component api "Order API"
component db "Database driver"
interface IOrder
interface ISql
provide api -> IOrder
require web -> IOrder
require api -> ISql
provide db -> ISql`,
  'uml-composite': `diagram uml composite "Car"
classifier car "Car"
part engine "Engine" in=car pos=200x170
part gearbox "Gearbox" in=car pos=440x170
part wheel "Wheel" in=car pos=680x170
port p1 "drive" of=engine pos=267x170
port p2 "input" of=gearbox pos=369x170
port p3 "output" of=gearbox pos=511x170
port p4 "axle" of=wheel pos=611x170
connect p1 -> p2 "torque"
connect p3 -> p4 "torque"`,
  'uml-deployment': `diagram uml deployment "Shop deployment"
node server "Application server" pos=130x110
environment tomcat "Tomcat" pos=390x110
device phone "Mobile phone" pos=650x110
artifact app "shop.war" pos=390x240
artifact mobile "shop.apk" pos=650x240
deploy app -> tomcat
deploy mobile -> phone
communicate tomcat -> phone "HTTPS"
communicate server -> tomcat`,
  'uml-package': `diagram uml package "Shop modules"
package shop "shop" pos=330x90
package ui "ui" pos=170x220
package domain "domain" pos=490x220
element order "Order" pos=490x340
contains shop -> ui
contains shop -> domain
contains domain -> order
import ui -> domain`,
  'uml-profile': `diagram uml profile "Shop profile"
profile shopProfile "Shop"
metaclass Class
stereotype Entity
stereotype Service
extend Entity -> Class
extend Service -> Class`,
  'uml-usecase': `diagram uml usecase "Online shop"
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
extend gift -> order`,
  'uml-activity': `diagram uml activity "Order flow"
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
flow a4 -> e`,
  'uml-state': `diagram uml state "Player"
initial i pos=60x170
state idle "Idle" pos=190x170
state running "Running" pos=430x170
state paused "Paused" pos=680x90
final f pos=680x250
transition i -> idle
transition idle -> running "start"
transition running -> paused "pause"
transition paused -> running "resume"
transition running -> f "stop"`,
  'uml-sequence': `diagram uml sequence "Checkout"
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
end`,
  'uml-communication': `diagram uml communication "Checkout"
object c "customer : Customer"
object s "shop : Shop"
object b "bank : Bank"
message c -> s "1: place order"
message s -> b "1.1: charge card"
message s -> c "2: confirm"`,
  'uml-timing': `diagram uml timing "Crossing"
lifeline light "Traffic light" states Red, Green, Yellow
lifeline car "Car" states Stopped, Moving
at 0 light Red
at 0 car Stopped
at 30 light Green
at 30 car Moving
at 60 light Yellow
at 70 light Red
at 80 car Stopped`,
  'uml-overview': `diagram uml overview "Checkout overview"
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
flow m -> e`,
  mindmap: `diagram mindmap "Learning plan"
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
branch ops -> docker`,
  nodetree: `diagram nodetree "Order processing"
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
decomposes A1 -> A13`,
  orgchart: `diagram orgchart "Project team"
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
leads qa -> tester`,
  c4: `diagram c4 "DSLKit context"
person user "Diagram author" pos=90x190
system dslkit "DSLKit" pos=340x190
external kroki "Kroki rendering service" pos=620x100
external mail "Mail service" pos=620x280
uses user -> dslkit "writes diagrams"
uses dslkit -> kroki "asks to draw"
uses dslkit -> mail "sends notices"`,
  network: `diagram network "Office network"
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
link sw -> c2`,
  decision: `diagram decision "Choose a database"
question q1 "Many users at once?"
question q2 "Strict relations?"
outcome sqlite "SQLite"
outcome pg "PostgreSQL"
outcome mongo "MongoDB"
answer q1 -> q2 "yes"
answer q1 -> sqlite "no"
answer q2 -> pg "yes"
answer q2 -> mongo "no"`,
  archimate: `diagram archimate "Online order"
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
serving order -> client`,
  epc: `diagram epc "Order handling"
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
flow f3 -> e5`,
  pert: `diagram pert "Release network"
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
precedes test -> done`,
  raci: `diagram raci "Release responsibilities"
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
informed pm -> deploy`,
  wbs: `diagram wbs "Website"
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
contains 1.3 -> 1.3.2`,
  gantt: `diagram gantt "Release plan"
group prep "Preparation"
task design "Design" days=5 done=100 group=prep
task build "Build" days=10 done=40 group=prep
task test "Test" days=6
task docs "Write docs" start=4 days=7
milestone release "Release"
depends design -> build
depends build -> test
depends test -> release
depends docs -> release`,
  bsc: `diagram bsc "Strategy map"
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
measuredby l1 -> m4`,
};

export const KEYWORDS = new Set(
  (
    'diagram box input control output mechanism arrow entity process store flow relationship identifying nonidentifying nonspecific category start end ' +
    'intermediate task exclusive parallel place transition arc class abstract interface participant actor usecase link include extend generalize action ' +
    'decision merge fork join initial final state object component provide require delegate depend classifier part port connect node device environment ' +
    'artifact deploy communicate package element contains import access profile metaclass stereotype message lifeline at interaction uob and or xor referent ' +
    'alt opt loop par else create destroy activate deactivate ' +
    'precedence relational objectflow kind individual isa partof instanceof relation predefined io preparation manual document connector offpage storage display keyboard stored memory sequential card papertape transfer channel skip loopstart loopend concurrent ' +
    'business-actor business-role business-process business-service business-object application-component application-service application-interface data-object system-software technology-service composition aggregation assignment realization serving influence triggering specialization association ' +
    'comment note mode vertex edge path root topic branch unit person leads system external container database uses cloud router switch server client question outcome answer event function task milestone depends group activity precedes role responsible accountable consulted informed deliverable work contains inclusive choice chance pool lane goal measure influence measuredby perspective weight'
  ).split(' '),
);
