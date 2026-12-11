// Static mock data: pricing plans. Names, prices and limits follow site/pricing.html.
export const mockPlans = [
  { id: 1, name: 'Free', price: 0, diagramsPerDay: 5, features: ['Все доступные нотации', 'Экспорт в SVG и PNG'] },
  { id: 2, name: 'Pro', price: 5, features: ['Без дневного лимита', 'История версий'] },
  { id: 3, name: 'Team', price: 5, features: ['Для команд', 'Оплата по числу мест'] },
  { id: 4, name: 'Enterprise', price: 12, features: ['Для компаний', 'Лицензия на компанию', 'Оплата по числу мест'] },
];
