// The rules of the balanced scorecard (ССП). The source is the method of Kaplan and Norton and the report of lab 4; the clauses are not checked against the original yet.
const SOURCE = { doc: 'Kaplan, Norton: The Balanced Scorecard (1996); МБП lab 4', clause: null, verified: false, origin: 'method' };

export const BSC_RULES = [
  {
    id: 'bsc-perspective',
    notations: ['bsc'],
    level: 'error',
    source: SOURCE,
    message: {
      ru: 'У цели «{id}» нет перспективы или она неверна. Допустимы: {list}',
      en: 'Goal "{id}" has no perspective or it is wrong. Allowed: {list}',
    },
    fix: { ru: 'Допишите perspective=finance (или customer, process, learning)', en: 'Add perspective=finance (or customer, process, learning)' },
  },
  {
    id: 'bsc-measure-type',
    notations: ['bsc'],
    level: 'error',
    source: SOURCE,
    message: {
      ru: 'У показателя «{id}» нет типа: он опережающий (lead) или запаздывающий (lag)',
      en: 'Measure "{id}" has no type: it is a leading (lead) or a lagging (lag) one',
    },
    fix: { ru: 'Допишите type=lead или type=lag', en: 'Add type=lead or type=lag' },
  },
  {
    id: 'bsc-measure-goal',
    notations: ['bsc'],
    level: 'error',
    source: SOURCE,
    message: { ru: 'Показатель «{id}» не привязан к цели', en: 'Measure "{id}" is not tied to a goal' },
    fix: { ru: 'Проведите связь «measuredby цель -> {id}»', en: 'Draw the link "measuredby goal -> {id}"' },
  },
  {
    id: 'bsc-edge-ends',
    notations: ['bsc'],
    level: 'error',
    source: SOURCE,
    message: {
      ru: 'Связь «{kind}» {from} → {to} неверна: влияние идёт от цели к цели, цель проверяется показателем',
      en: 'The link "{kind}" {from} → {to} is wrong: an influence goes from a goal to a goal, a goal is checked by a measure',
    },
    fix: {
      ru: 'Влияние: influence цель -> цель; показатель: measuredby цель -> показатель',
      en: 'Influence: influence goal -> goal; measure: measuredby goal -> measure',
    },
  },
  {
    id: 'bsc-weight',
    notations: ['bsc'],
    level: 'error',
    source: SOURCE,
    message: {
      ru: 'Сила влияния {from} → {to} неверна: допустимы {list}, и только у связи influence',
      en: 'The strength of {from} → {to} is wrong: allowed {list}, and only on an influence link',
    },
    fix: { ru: 'Допишите weight=1 (или 0.25, 0.5, 2, 4) к связи influence', en: 'Add weight=1 (or 0.25, 0.5, 2, 4) to an influence link' },
  },
  {
    id: 'bsc-cycle',
    notations: ['bsc'],
    level: 'error',
    source: SOURCE,
    message: { ru: 'Влияния целей образуют кольцо: {path}', en: 'The influences of the goals form a loop: {path}' },
    fix: { ru: 'Разорвите кольцо: причина не может быть следствием самой себя', en: 'Break the loop: a cause cannot be its own effect' },
  },
  {
    id: 'bsc-direction',
    notations: ['bsc'],
    level: 'warning',
    source: SOURCE,
    message: {
      ru: 'Влияние {from} → {to} идёт сверху вниз по перспективам: в карте причина лежит ниже следствия (обучение → процессы → клиенты → финансы)',
      en: 'The influence {from} → {to} runs down the perspectives: on the map a cause lies below its effect (learning → process → customer → finance)',
    },
    fix: { ru: 'Поменяйте направление влияния или проверьте перспективы целей', en: 'Reverse the influence or check the perspectives of the goals' },
  },
  {
    id: 'bsc-goal-no-measure',
    notations: ['bsc'],
    level: 'warning',
    source: SOURCE,
    message: {
      ru: 'У цели «{id}» нет показателя: цель без измерения не проверить',
      en: 'Goal "{id}" has no measure: a goal that is not measured cannot be checked',
    },
    fix: { ru: 'Добавьте показатель и свяжите его с целью', en: 'Add a measure and tie it to the goal' },
  },
  {
    id: 'bsc-measures-max',
    notations: ['bsc'],
    level: 'warning',
    source: SOURCE,
    message: { ru: 'У цели «{id}» {n} показателей, рекомендуется не больше {max}', en: 'Goal "{id}" has {n} measures, no more than {max} are recommended' },
    fix: { ru: 'Оставьте самые важные показатели', en: 'Keep the most important measures' },
  },
  {
    id: 'bsc-goals-max',
    notations: ['bsc'],
    level: 'warning',
    source: SOURCE,
    message: { ru: 'В карте {n} целей, рекомендуется не больше {max}', en: 'The map has {n} goals, no more than {max} are recommended' },
    fix: { ru: 'Объедините или уберите второстепенные цели', en: 'Merge or drop the minor goals' },
  },
];
