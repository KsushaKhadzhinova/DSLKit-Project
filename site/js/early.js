// Runs in the head, before the first paint: the theme is set and a guest is sent away from a closed page, so the page never flashes in the wrong state.
(function () {
  try {
    const root = document.documentElement;
    root.classList.add('js');
    const read = function (key) {
      try {
        return JSON.parse(localStorage.getItem('dslkit.' + key));
      } catch (error) {
        return null;
      }
    };
    const session = read('session');
    const owner = session && typeof session.userId === 'string' ? session.userId : null;
    // The theme is kept per account ("theme.<id>"); a guest, or an account that never chose, uses the plain key.
    const saved = (owner && read('theme.' + owner)) || read('theme');
    const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    // Light is the main theme: the system is followed only when the account chose 'auto'.
    root.dataset.theme = saved === 'dark' || (saved === 'auto' && dark) ? 'dark' : 'light';
    if (/\/dashboard\.html\/?$/i.test(location.pathname)) {
      const accounts = read('accounts');
      const known =
        session &&
        Array.isArray(accounts) &&
        accounts.some(function (account) {
          return account && account.id === session.userId;
        });
      // A guest who opens the installed app without a network lands in the editor, which works offline; the login page needs the server.
      if (!known) location.replace(typeof navigator !== 'undefined' && navigator.onLine === false ? 'editor.html' : 'login.html');
    }
    // The editor page ships a sample in its markup; it stays hidden until the code of the address is in place and drawn.
    if (/\/editor\.html\/?$/i.test(location.pathname)) {
      root.classList.add('editor-booting');
      setTimeout(function () {
        root.classList.remove('editor-booting');
      }, 4000);
    }
  } catch (error) {
    /* the page still works without this script */
  }
})();

// A script or a chunk of the page that the network refused: without this the page looks ready but does nothing. A short message and a retry button.
(function () {
  try {
    document.addEventListener(
      'error',
      function (event) {
        /** @type {any} */
        const node = event.target;
        if (!node || node.tagName !== 'SCRIPT' || node.type !== 'module' || document.querySelector('.load-failed')) return;
        const ru = (document.documentElement.lang || 'ru').slice(0, 2) !== 'en';
        const box = document.createElement('div');
        box.className = 'load-failed';
        box.setAttribute('role', 'alert');
        box.style.cssText =
          'position:fixed;top:0;left:0;right:0;z-index:99999;padding:12px;text-align:center;background:#fee2e2;color:#7f1d1d;font:16px sans-serif';
        const text = document.createElement('span');
        text.textContent = ru ? 'Не удалось загрузить страницу. ' : 'The page could not be loaded. ';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = ru ? 'Повторить' : 'Retry';
        retry.onclick = function () {
          location.reload();
        };
        box.appendChild(text);
        box.appendChild(retry);
        document.documentElement.appendChild(box);
        document.documentElement.classList.remove('editor-booting');
      },
      true,
    );
  } catch (error) {
    /* the page still works without this guard */
  }
})();
