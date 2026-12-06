// One behaviour for every window that covers the editor (panels of the automation, the clarifying questions and the review):
// Escape and a press outside close it, Tab stays inside, and the focus goes back to the control that opened it.
const STOPS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
// Windows that open over a panel (a confirmation, a toast) belong to it: a press there is not a press outside.
const OWN = '.dialog, .toasts';

export const bindOverlay = ({ root = document, panel, close }) => {
  let opener = null;
  const visible = () => [...panel.querySelectorAll(STOPS)].filter((node) => !node.closest('[hidden]'));
  const onKey = (event) => {
    if (panel.hidden || root.querySelector('.dialog')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      const stops = visible();
      if (stops.length === 0) return;
      const at = stops.indexOf(root.activeElement);
      const next = stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length];
      if (at === -1 || (event.shiftKey ? at === 0 : at === stops.length - 1)) {
        event.preventDefault();
        next.focus();
      }
    }
  };
  const onPress = (event) => {
    if (panel.hidden || panel.contains(event.target) || event.target.closest?.(OWN)) return;
    close();
  };
  root.addEventListener('keydown', onKey, true);
  root.addEventListener('pointerdown', onPress, true);
  return {
    // Call it before the panel takes the focus: the opener is where the focus is now.
    opened: () => {
      if (panel.hidden) opener = root.activeElement;
    },
    // Call it when the panel is hidden: the focus goes back to the opener, if it is still on the page.
    closed: () => {
      const back = opener;
      opener = null;
      if (back?.isConnected && back !== root.body) back.focus();
    },
  };
};
