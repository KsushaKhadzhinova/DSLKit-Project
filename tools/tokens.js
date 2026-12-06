// The colour tokens of the design, the same values as site/css/variables.css (a test compares them). The pairs that failed WCAG AA were replaced:
// The dark theme of the site uses a lighter primary (#8bb0ff, dark text on it) for controls on the dark background; the generated mockups keep the blue.
// white on green 3.30, amber on white 3.19, grey on light blue 4.17, blue on the dark background 3.17, red on the dark background 3.40.
export const TOKENS = {
  light: {
    primary: '#2563eb',
    secondary: '#e8efff',
    accent: '#15803d',
    background: '#f8f9fc',
    surface: '#ffffff',
    border: '#dde1e9',
    text: '#1c1f2e',
    'text-light': '#4a5068',
    muted: '#566074',
    link: '#1d4ed8',
    error: '#c81e1e',
    warning: '#b45309',
  },
  dark: {
    primary: '#2563eb',
    secondary: '#27304d',
    accent: '#22c55e',
    background: '#1e1e2e',
    surface: '#181825',
    border: '#313244',
    text: '#cdd6f4',
    'text-light': '#a6adc8',
    muted: '#9399b2',
    link: '#8bb0ff',
    error: '#f38ba8',
    warning: '#fab387',
  },
};
