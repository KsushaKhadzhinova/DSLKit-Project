// The bookmarklet "Open in DSLKit" and the editor links it shares with the MCP server. No browser extension, no script loaded from anywhere:
// the bookmarklet only reads the selected text (or the first block of the page that starts with a DSLKit header) and opens the editor with the code after the #,
// which a browser never sends to a server. It uses no eval, no inline script tag, no network request, so the content-security-policy of the page cannot stop it.
export const SHARE_LIMIT = 6000;
export const DEFAULT_ORIGIN = 'https://dslkit.app';

// The same packing as the Share button of the editor: base64url of the UTF-8 text, or null when it is too long for an address.
export const packSource = (text) => {
  const packed = Buffer.from(String(text), 'utf8').toString('base64url');
  return packed.length <= SHARE_LIMIT ? packed : null;
};

// A site address: https, or http on this computer. The path and the query are dropped.
export const siteOrigin = (value = DEFAULT_ORIGIN) => {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.origin : null;
};

export const editorLink = (source, { origin = DEFAULT_ORIGIN, lang = 'en' } = {}) => {
  const base = siteOrigin(origin);
  const packed = packSource(source);
  if (base === null || packed === null) return null;
  return `${base}${lang === 'ru' ? '' : '/en'}/app/editor.html#s=${packed}`;
};

const MESSAGES = {
  ru: {
    none: 'DSLKit: выделите код диаграммы (первая строка diagram ...) и нажмите закладку снова.',
    long: 'DSLKit: код слишком длинный для ссылки, вставьте его в редактор вручную.',
  },
  en: {
    none: 'DSLKit: select the diagram code (first line: diagram ...) and click the bookmark again.',
    long: 'DSLKit: the code is too long for a link, paste it into the editor by hand.',
  },
};

// The body of the bookmarklet. The site address and the texts are put in as JSON strings, so nothing of them is run as code.
export const bookmarkletCode = ({ origin = DEFAULT_ORIGIN, lang = 'en' } = {}) => {
  const base = siteOrigin(origin);
  if (base === null) return null;
  const text = MESSAGES[lang === 'ru' ? 'ru' : 'en'];
  const path = `${base}${lang === 'ru' ? '' : '/en'}/app/editor.html#s=`;
  return [
    '(function(){',
    'var d=document,s=String(window.getSelection()||"").trim();',
    'if(s.indexOf("diagram ")!==0){s="";var e=d.querySelectorAll("pre,code,textarea");',
    'for(var i=0;i<e.length;i++){var t=String(e[i].value||e[i].textContent||"").trim();if(t.indexOf("diagram ")===0){s=t;break}}}',
    `if(s===""){alert(${JSON.stringify(text.none)});return}`,
    'var p=btoa(unescape(encodeURIComponent(s))).split("+").join("-").split("/").join("_").split("=").join("");',
    `if(p.length>${SHARE_LIMIT}){alert(${JSON.stringify(text.long)});return}`,
    `window.open(${JSON.stringify(path)}+p,"_blank","noopener")`,
    '})()',
  ].join('');
};

// The address to put in a bookmark.
export const bookmarkletUrl = (options) => {
  const code = bookmarkletCode(options);
  return code === null ? null : `javascript:${encodeURIComponent(code)}`;
};
