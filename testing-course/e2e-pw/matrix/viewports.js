// Sizes of the matrix. Names of real devices come from Playwright; foldables and rare sizes are plain viewports.
export const SIZES = [
  ['galaxy-fold-closed', 280, 653],
  ['galaxy-fold-closed-landscape', 653, 280],
  ['narrow-240', 240, 480],
  ['narrow-280', 280, 560],
  ['narrow-320', 320, 568],
  ['small-android-360', 360, 640],
  ['iphone-se', 375, 667],
  ['iphone-13', 390, 844],
  ['pixel-7', 412, 915],
  ['surface-duo-single', 540, 720],
  ['surface-duo-spanned', 1114, 720],
  ['ipad-portrait', 768, 1024],
  ['ipad-landscape', 1024, 768],
  ['tablet-pro', 834, 1194],
  ['laptop', 1366, 768],
  ['desktop-fhd', 1920, 1080],
  ['ultrawide-3440', 3440, 1440],
  ['ultrawide-5120', 5120, 1440],
  ['portrait-4k', 2160, 3840],
  ['low-height-300', 800, 300],
  ['low-height-250', 800, 250],
  ['low-height-200', 800, 200],
];

// Page zoom is emulated as a smaller CSS viewport of the same window: 400 percent of 1280x800 is 320x200.
export const ZOOMS = [0.5, 0.67, 1, 1.5, 2, 3, 4].map((z) => [`zoom-${Math.round(z * 100)}`, Math.round(1280 / z), Math.round(800 / z), z]);

// Three sizes of the smoke set that runs on every pull request.
export const SMOKE_SIZES = [
  ['phone', 390, 844],
  ['tablet', 768, 1024],
  ['desktop', 1440, 900],
];

// Old engines by user agent. The engine itself stays the one that Playwright installed: this covers only code paths keyed on the string.
export const OLD_UAS = {
  'safari-15': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Safari/605.1.15',
  'safari-16-iphone': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  'chrome-esr-109': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36',
  'android-webview-old':
    'Mozilla/5.0 (Linux; Android 8.0.0; SM-G950F Build/R16NW; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/80.0.3987.162 Mobile Safari/537.36',
};
