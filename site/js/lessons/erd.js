// The lesson on ERD (entity-relationship, Chen 1976, in the Crow's foot form). Same shape as the IDEF0 lesson.
// `test` tells whether the diagram does the task; the rules of the notation (study mode) must also report no error and no warning.
const nl = String.fromCharCode(10);
const src = (...rows) => rows.join(nl);
const entity = (model, id) => model.entities.find((item) => item.id === id);
const keys = (item) => (item ? item.attrs.filter((attr) => attr.pk).length : 0);

export const ERD_LESSON = {
  id: 'erd',
  notation: 'erd',
  title: { ru: 'ERD: сущности и связи', en: 'ERD: entities and relationships' },
  steps: [
    {
      id: 'entities',
      title: { ru: 'Сущности и атрибуты', en: 'Entities and attributes' },
      text: {
        ru: 'Сущность — вещь, о которой хранят данные: клиент, заказ. Её свойства — атрибуты, у каждого есть имя и тип.',
        en: 'An entity is a thing we keep data about: a customer, an order. Its properties are attributes, each with a name and a type.',
      },
      task: {
        ru: 'Добавьте сущность Order не меньше чем с двумя атрибутами.',
        en: 'Add an entity Order with at least two attributes.',
      },
      hint: { ru: 'entity Order { id: int pk  total: decimal }', en: 'entity Order { id: int pk  total: decimal }' },
      start: src('diagram erd "Shop"', 'entity Customer {', ' id: int pk', ' email: string unique', '}', 'relationship Customer 1:N Order'),
      test: (model) => Boolean(entity(model, 'Order')) && entity(model, 'Order').attrs.length >= 2,
    },
    {
      id: 'keys',
      title: { ru: 'Ключи', en: 'Keys' },
      text: {
        ru: 'Первичный ключ (pk) однозначно выделяет строку. Внешний ключ (fk) хранит ключ другой сущности.',
        en: 'A primary key (pk) identifies a row. A foreign key (fk) holds the key of another entity.',
      },
      task: {
        ru: 'Дайте каждой сущности pk, а в Order добавьте fk на Customer.',
        en: 'Give every entity a pk and add to Order an fk to Customer.',
      },
      hint: { ru: 'customer_id: int fk -> Customer', en: 'customer_id: int fk -> Customer' },
      start: src(
        'diagram erd "Shop"',
        'entity Customer {',
        ' id: int pk',
        ' email: string unique',
        '}',
        'entity Order {',
        ' total: decimal',
        '}',
        'relationship Customer 1:N Order',
      ),
      test: (model) =>
        model.entities.length >= 2 &&
        model.entities.every((item) => keys(item) > 0) &&
        Boolean(entity(model, 'Order')) &&
        entity(model, 'Order').attrs.some((attr) => attr.fk && attr.ref === 'Customer'),
    },
    {
      id: 'relations',
      title: { ru: 'Связи и кратности', en: 'Relationships and cardinality' },
      text: {
        ru: 'Связь показывает, как сущности относятся друг к другу. Кратность: 1:1, 1:N, N:1, N:M. Один клиент делает много заказов: 1:N.',
        en: 'A relationship shows how entities relate. Cardinality: 1:1, 1:N, N:1, N:M. One customer places many orders: 1:N.',
      },
      task: {
        ru: 'Соедините Customer и Order связью 1:N.',
        en: 'Link Customer and Order with a 1:N relationship.',
      },
      hint: { ru: 'relationship Customer 1:N Order "places"', en: 'relationship Customer 1:N Order "places"' },
      start: src(
        'diagram erd "Shop"',
        'entity Customer {',
        ' id: int pk',
        ' email: string unique',
        '}',
        'entity Order {',
        ' id: int pk',
        ' customer_id: int fk -> Customer',
        ' total: decimal',
        '}',
      ),
      test: (model) => model.relations.some((relation) => relation.from === 'Customer' && relation.to === 'Order' && relation.card === '1:N'),
    },
    {
      id: 'normal',
      title: { ru: 'Нормализация: связь N:M', en: 'Normalization: the N:M link' },
      text: {
        ru: 'В простом виде нормализации связь N:M заменяют третьей сущностью: два внешних ключа вместо списка в одной ячейке.',
        en: 'In the simple form of normalization an N:M link is replaced by a third entity: two foreign keys instead of a list in one cell.',
      },
      task: {
        ru: 'Уберите связь N:M: добавьте OrderItem с fk на Order и на Product и две связи 1:N.',
        en: 'Remove the N:M link: add OrderItem with an fk to Order and to Product and two 1:N relationships.',
      },
      hint: { ru: 'relationship Order 1:N OrderItem', en: 'relationship Order 1:N OrderItem' },
      start: src(
        'diagram erd "Shop"',
        'entity Order {',
        ' id: int pk',
        '}',
        'entity Product {',
        ' id: int pk',
        ' name: string',
        '}',
        'relationship Order N:M Product',
      ),
      test: (model) => {
        const item = entity(model, 'OrderItem');
        const refs = item ? item.attrs.filter((attr) => attr.fk).map((attr) => attr.ref) : [];
        return (
          !model.relations.some((relation) => relation.card === 'N:M') && refs.includes('Order') && refs.includes('Product') && model.relations.length >= 2
        );
      },
    },
    {
      id: 'errors',
      title: { ru: 'Найдите ошибки', en: 'Find the errors' },
      text: {
        ru: 'Частые ошибки: сущность без первичного ключа, повторный атрибут, fk на несуществующую сущность, кратность вне списка.',
        en: 'Common mistakes: an entity without a primary key, a repeated attribute, an fk to a missing entity, a cardinality outside the list.',
      },
      task: { ru: 'Исправьте диаграмму, чтобы правил не нарушалось.', en: 'Fix the diagram so no rule is broken.' },
      hint: {
        ru: 'Добавьте pk, удалите повтор, объявите Customer, замените 1:* на 1:N.',
        en: 'Add a pk, remove the repeat, declare Customer, replace 1:* with 1:N.',
      },
      start: src(
        'diagram erd "Shop"',
        'entity Order {',
        ' total: decimal',
        ' total: decimal',
        ' customer_id: int fk -> Customer',
        '}',
        'entity Product {',
        ' id: int pk',
        '}',
        'relationship Order 1:* Product',
      ),
      test: (model) => model.entities.length >= 2 && model.relations.length >= 1,
    },
  ],
};
