// Only one menu is open at a time: a press outside an open menu, or on another menu, closes it, and so does Escape.
const MENUS = [
  { box: '.editor-menu', open: 'details.editor-menu[open]', close: (node) => node.removeAttribute('open') },
  {
    box: '.board-tools',
    open: '.board-tools__pop:not([hidden])',
    close: (node) => {
      node.hidden = true;
      node.parentElement.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false');
    },
  },
  {
    box: '.project-card',
    open: '.project-card__actions:not([hidden])',
    close: (node) => {
      node.hidden = true;
      node.parentElement.querySelector('.project-card__menu')?.setAttribute('aria-expanded', 'false');
    },
  },
];

// The button that opens each kind of menu: when the menu closes, the keyboard focus goes back to it instead of being lost on the page.
const OPENERS = { '.editor-menu': 'summary', '.board-tools': '[aria-expanded]', '.project-card': '.project-card__menu' };

export const initPopups = ({ root = document } = {}) => {
  if (!root.querySelector(MENUS.map((menu) => menu.box).join(','))) return null;
  const closeAll = (except = null) => {
    let closed = 0;
    MENUS.forEach((menu) =>
      root.querySelectorAll(menu.open).forEach((node) => {
        if (except && (except.contains(node) || node.contains(except))) return;
        menu.close(node);
        closed += 1;
      }),
    );
    return closed;
  };
  // The capture phase runs before the menu handles its own press, so a menu opened by this press is never closed by it.
  root.addEventListener(
    'pointerdown',
    (event) => {
      const inside = /** @type {Element} */ (event.target).closest?.(MENUS.map((menu) => menu.box).join(','));
      closeAll(inside);
    },
    true,
  );
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const active = root.activeElement;
    const box = MENUS.find((menu) => active?.closest?.(menu.box));
    closeAll();
    if (box) active.closest(box.box).querySelector(OPENERS[box.box])?.focus();
  });
  // A menu that an action inside it closes (a keyboard user pressed Enter there) leaves the focus on a hidden button: it goes back to the opener.
  let byKeyboard = false;
  root.addEventListener('keydown', () => (byKeyboard = true), true);
  root.addEventListener('pointerdown', () => (byKeyboard = false), true);
  // Opening the menu of the toolbar closes the drawers of the activity bar (search, Git) as well.
  root.addEventListener(
    'toggle',
    (event) => {
      const menu = /** @type {Element} */ (event.target);
      if (menu.matches?.('details.editor-menu[open]'))
        root.querySelectorAll('.editor-tools:not([hidden]) .editor-tools__close').forEach((button) => /** @type {HTMLElement} */ (button).click());
      else if (menu.matches?.('details.editor-menu') && byKeyboard && (!root.activeElement || root.activeElement === root.body))
        /** @type {HTMLElement} */ (menu.querySelector('summary')).focus();
    },
    true,
  );
  return { closeAll };
};
