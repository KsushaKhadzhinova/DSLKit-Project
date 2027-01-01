// The rules of the check before a simulation (BPMN and Petri nets). The start, the end, the unreachable nodes and the dead ends of a BPMN
// process are the flow rules of the registry (see precheck.js); the rules below are only what a run needs on top of them.
const SOURCE = { doc: 'DSLKit simulation precheck', clause: null, verified: false, origin: 'hygiene' };

export const SIM_RULES = [
  {
    id: 'sim-loop-no-exit',
    notations: ['bpmn'],
    level: 'error',
    source: SOURCE,
    message: {
      ru: 'Цикл {path} без выхода: из него нельзя дойти до конечного события, прогон не закончится',
      en: 'Loop {path} has no exit: no end event can be reached from it, the run never finishes',
    },
    fix: { ru: 'Добавьте из цикла ветку к конечному событию', en: 'Add a branch from the loop to an end event' },
  },
  {
    id: 'sim-petri-no-tokens',
    notations: ['petri'],
    level: 'error',
    source: SOURCE,
    message: {
      ru: 'Нет ни одной фишки: нет начальной разметки, ни один переход не сработает',
      en: 'There is no token: no initial marking, no transition can fire',
    },
    fix: { ru: 'Задайте месту число фишек: tokens=1', en: 'Give a place tokens: tokens=1' },
  },
  {
    id: 'sim-petri-dead-transition',
    notations: ['petri'],
    level: 'warning',
    source: SOURCE,
    message: {
      ru: 'Переход «{id}» недостижим: он не включается ни в одной достижимой разметке',
      en: 'Transition "{id}" is unreachable: it is not enabled in any reachable marking',
    },
    fix: { ru: 'Проверьте входные места и веса дуг перехода', en: 'Check the input places and the arc weights of the transition' },
  },
  {
    id: 'sim-petri-deadlock',
    notations: ['petri'],
    level: 'warning',
    source: SOURCE,
    message: { ru: 'Тупик: в разметке {marking} ни один переход не включён', en: 'Deadlock: no transition is enabled in the marking {marking}' },
    fix: { ru: 'Верните фишки во входные места или задайте конец прогона', en: 'Return tokens to the input places or accept this as the end of the run' },
  },
  {
    id: 'sim-petri-endless',
    notations: ['petri'],
    level: 'hint',
    source: SOURCE,
    message: { ru: 'Сеть не имеет тупика: прогон не остановится сам', en: 'The net has no deadlock: the run does not stop by itself' },
    fix: { ru: 'Задайте число шагов прогона', en: 'Set the number of steps of the run' },
  },
  {
    id: 'sim-petri-limit',
    notations: ['petri'],
    level: 'hint',
    source: SOURCE,
    message: {
      ru: 'Разметок больше {limit}: проверка остановлена, результат неполный',
      en: 'There are more than {limit} markings: the check stopped, the result is partial',
    },
    fix: { ru: 'Ограничьте число фишек или проверьте часть сети', en: 'Limit the tokens or check a part of the net' },
  },
];
