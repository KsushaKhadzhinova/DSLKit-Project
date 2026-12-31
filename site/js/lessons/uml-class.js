// The lesson on the UML class diagram (UML 2.5.1, clauses 7.5.3, 9.5.4, 9.6.4, 11.5.3). The same shape as the IDEF0 lesson.
// `test` tells whether the diagram does the task; the rules of the notation (study mode) must also report no error and no warning.
const nl = String.fromCharCode(10);
const src = (...rows) => rows.join(nl);
const byId = (model, id) => model.classes.find((cls) => cls.id === id);
const members = (model, id, method) => (byId(model, id)?.members ?? []).filter((member) => member.method === method);

export const UML_CLASS_LESSON = {
  id: 'uml-class',
  notation: 'uml-class',
  title: { ru: 'UML: диаграмма классов', en: 'UML: a class diagram' },
  steps: [
    {
      id: 'members',
      title: { ru: 'Члены класса', en: 'Class members' },
      text: {
        ru: 'Класс хранит атрибуты и операции. Запись: видимость, имя, для операции скобки, после двоеточия тип.',
        en: 'A class holds attributes and operations. Write a visibility, a name, brackets for an operation, and a type after the colon.',
      },
      task: {
        ru: 'Добавьте классу Order операцию с круглыми скобками и закрытый атрибут (видимость -).',
        en: 'Add to class Order an operation with brackets and a private attribute (visibility -).',
      },
      hint: { ru: '+total(): Money и -number: String', en: '+total(): Money and -number: String' },
      start: src('diagram uml-class "Shop"', 'class Order {', ' +date: Date', '}'),
      test: (model) => members(model, 'Order', true).length > 0 && members(model, 'Order', false).some((member) => member.vis === '-'),
    },
    {
      id: 'stereotypes',
      title: { ru: 'Интерфейс и абстрактный класс', en: 'Interface and abstract class' },
      text: {
        ru: 'У интерфейса только операции. Класс реализует интерфейс связью ..|>. Класс с абстрактной операцией объявляют abstract class.',
        en: 'An interface has operations only. A class realizes an interface with ..|>. A class with an abstract operation is declared abstract class.',
      },
      task: {
        ru: 'Сделайте Payable интерфейсом с операцией и свяжите Invoice с ним реализацией.',
        en: 'Make Payable an interface with an operation and link Invoice to it by realization.',
      },
      hint: { ru: 'interface Payable { +pay(): Boolean } и Invoice ..|> Payable', en: 'interface Payable { +pay(): Boolean } and Invoice ..|> Payable' },
      start: src('diagram uml-class "Shop"', 'class Payable {', ' +pay(): Boolean', '}', 'class Invoice {', ' +number: String', '}'),
      test: (model) =>
        byId(model, 'Payable')?.stereotype === 'interface' &&
        model.relations.some((rel) => rel.kind === 'realization' && rel.from === 'Invoice' && rel.to === 'Payable'),
    },
    {
      id: 'relations',
      title: { ru: 'Связи и кратности', en: 'Relations and multiplicities' },
      text: {
        ru: 'Кратность пишут у конца связи: 1, 0..1, *, 1..*. Композиция: часть живёт только в целом, у целого кратность 1 или 0..1.',
        en: 'A multiplicity is written at an end: 1, 0..1, *, 1..*. In a composition a part lives in one whole only, so the whole has 1 or 0..1.',
      },
      task: {
        ru: 'Свяжите Customer и Order ассоциацией с кратностями, а Order и Line композицией.',
        en: 'Link Customer and Order by an association with multiplicities, and Order and Line by a composition.',
      },
      hint: { ru: 'Customer "1" --> "*" Order и Order "1" *-- "1..*" Line', en: 'Customer "1" --> "*" Order and Order "1" *-- "1..*" Line' },
      start: src('diagram uml-class "Shop"', 'class Customer', 'class Order', 'class Line'),
      test: (model) =>
        model.relations.some((rel) => rel.kind === 'association' && rel.fromMult !== '' && rel.toMult !== '') &&
        model.relations.some((rel) => rel.kind === 'composition' && rel.toMult !== ''),
    },
    {
      id: 'errors',
      title: { ru: 'Найдите ошибки', en: 'Find the errors' },
      text: {
        ru: 'Частые ошибки: абстрактная операция в обычном классе, атрибут у интерфейса, реализация класса, а не интерфейса.',
        en: 'Common mistakes: an abstract operation in a plain class, an attribute on an interface, a realization of a class, not of an interface.',
      },
      task: { ru: 'Исправьте диаграмму, чтобы правил не нарушалось.', en: 'Fix the diagram so no rule is broken.' },
      hint: {
        ru: 'Shape сделайте abstract class, у интерфейса оставьте операции, а Circle свяжите с Shape наследованием --|>.',
        en: 'Make Shape an abstract class, leave only operations on the interface, and link Circle to Shape by inheritance --|>.',
      },
      start: src(
        'diagram uml-class "Shapes"',
        'class Shape {',
        ' abstract +area(): Number',
        '}',
        'interface Drawable {',
        ' +color: String',
        ' +draw()',
        '}',
        'class Circle {',
        ' +radius: Number',
        '}',
        'Circle ..|> Shape',
      ),
      test: (model) => model.classes.length > 0 && model.relations.length > 0,
    },
  ],
};
