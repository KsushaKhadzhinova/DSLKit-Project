// DSLKit service worker: the pages and files of the site work without a network after the first visit.
// Only files of this site are cached. Requests to other servers, such as the Kroki diagram service, always go to the network.
// In the production build (npm run build) this version and the list below are generated from the files of dist and the version is a hash of their content.
const VERSION = 'dslkit-v13';
const SHELL = [
  './',
  'index.html',
  'en/index.html',
  'pricing.html',
  'en/pricing.html',
  'offline.html',
  'en/offline.html',
  'app/dashboard.html',
  'app/editor.html',
  'app/board.html',
  'app/settings.html',
  'app/welcome.html',
  'app/login.html',
  'app/register.html',
  'app/reset.html',
  'app/confirm.html',
  'app/shared.html',
  'app/docs.html',
  'app/expert.html',
  'app/decision.html',
  'en/app/dashboard.html',
  'en/app/editor.html',
  'en/app/board.html',
  'en/app/settings.html',
  'en/app/welcome.html',
  'en/app/login.html',
  'en/app/register.html',
  'en/app/reset.html',
  'en/app/confirm.html',
  'en/app/shared.html',
  'en/app/docs.html',
  'en/app/expert.html',
  'en/app/decision.html',
  'css/style.css',
  'css/fonts.css',
  'fonts/inter-latin-400.woff2',
  'fonts/inter-cyrillic-400.woff2',
  'fonts/inter-latin-600.woff2',
  'fonts/inter-cyrillic-600.woff2',
  'fonts/inter-latin-700.woff2',
  'fonts/inter-cyrillic-700.woff2',
  'fonts/jetbrains-mono-latin-400.woff2',
  'fonts/jetbrains-mono-cyrillic-400.woff2',
  'fonts/jetbrains-mono-latin-700.woff2',
  'fonts/jetbrains-mono-cyrillic-700.woff2',
  'fonts/LICENSE-Inter.txt',
  'fonts/LICENSE-JetBrainsMono.txt',
  'js/script.js',
  'js/early.js',
  'js/lang-early.js',
  'js/error-lang.js',
  'images/favicon.svg',
  'images/logo.svg',
  'images/logo-editor.svg',
  'images/loader.svg',
  'images/mascot.svg',
  'manifest.webmanifest',
  'en/manifest.webmanifest',
];

const precache = async () => {
  const cache = await caches.open(VERSION);
  // One missing file must not stop the installation, so the files are added one by one.
  await Promise.allSettled(SHELL.map((path) => cache.add(path)));
};

const forgetOldCaches = async () => {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name !== VERSION).map((name) => caches.delete(name)));
};

const PRIVATE = /(^|,)\s*(no-store|private)/i;
const NETWORK_WAIT = 4000;

// A page is the same file whatever its query (?p=, ?t=), and it is read with ignoreSearch, so it is kept once, under its path.
const withoutQuery = (address) => address.split('?')[0];

const keep = async (request, response) => {
  const key = request.mode === 'navigate' ? withoutQuery(request.url) : request;
  if (response.ok && !PRIVATE.test(response.headers.get('Cache-Control') ?? '')) (await caches.open(VERSION)).put(key, response.clone());
  return response;
};

const withinTime = (request) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('slow network')), NETWORK_WAIT);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

// Pages: the network first, so a visit always shows the current page; the saved copy answers when the network fails, is slow or returns a server error.
// With no saved copy the offline page in the language of the requested page is shown.
const page = async (request) => {
  let answer;
  try {
    answer = await withinTime(request);
  } catch {
    answer = null;
  }
  if (answer?.ok) return keep(request, answer);
  const saved = await caches.match(request, { ignoreSearch: true });
  if (saved) return saved;
  if (answer) return answer;
  const english = new URL(request.url).pathname.includes('/en/');
  const offline = await caches.match(new URL(english ? 'en/offline.html' : 'offline.html', self.location).href);
  if (offline) return offline;
  return new Response(english ? 'No network connection.' : 'Нет соединения с сетью.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};

// Scripts and styles: the network first, like the pages, so a new page never runs with the scripts and styles of the previous version.
const code = async (request) => {
  let answer;
  try {
    answer = await withinTime(request);
  } catch {
    answer = null;
  }
  if (answer?.ok) return keep(request, answer);
  const saved = await caches.match(request);
  return saved ?? answer ?? fetch(request);
};

// Other files: the saved copy at once and a fresh copy in the background.
const file = async (request) => {
  const saved = await caches.match(request);
  const fresh = fetch(request).then((response) => keep(request, response));
  if (saved) {
    fresh.catch(() => {});
    return saved;
  }
  return fresh;
};

// A new version waits until the user agrees to reload (see components/pwa.js): taking over under an open page would mix new files with the old page.
// The very first install has nothing to wait for, so the page is controlled at once (activate claims the clients).
self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

// Only a page of this site (a window client of this scope) may tell a waiting worker to take over.
self.addEventListener('message', (event) => {
  if (event.data !== 'skip-waiting' || (event.origin !== undefined && event.origin !== '' && event.origin !== self.location.origin)) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      if (windows.some((client) => client.id === event.source?.id)) self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(forgetOldCaches().then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  const asset = /\.(js|css)$/.test(url.pathname) ? code : file;
  event.respondWith(request.mode === 'navigate' ? page(request) : asset(request));
});
