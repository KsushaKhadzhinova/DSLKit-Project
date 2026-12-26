import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [base, tag, out] = process.argv.slice(2);
const pages = [
  'index.html',
  'pricing.html',
  'compare.html',
  'privacy.html',
  'app/login.html',
  'app/register.html',
  'app/editor.html',
  'app/board.html',
  'app/dashboard.html',
];
const langs = ['', 'en/'];
const widths = [1440, 768, 375];
const themes = ['light', 'dark'];
const exe = 'C:/Users/zheny/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
const browser = await chromium.launch({ executablePath: exe });
const T = [13, 14, 16, 20, 26, 33, 42],
  SP = [0, 4, 8, 12, 20, 32, 52],
  R = [0, 5, 8, 13];
const res = {};
fs.mkdirSync(out, { recursive: true });
for (const lang of langs)
  for (const p of pages)
    for (const w of widths)
      for (const th of themes) {
        const key = `${lang}${p}|${w}|${th}`;
        const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
        await ctx.addInitScript((t) => {
          try {
            localStorage.setItem('theme', t);
            localStorage.setItem('dslkit.tour-done', '1');
          } catch {}
        }, th);
        const page = await ctx.newPage();
        try {
          await page.goto(`${base}/${lang}${p}`, { waitUntil: 'networkidle', timeout: 15000 });
        } catch (e) {
          res[key] = { error: String(e).slice(0, 80) };
          await ctx.close();
          continue;
        }
        await page.waitForTimeout(400);
        const final = page.url().replace(base, '');
        const m = await page.evaluate(
          ({ T, SP, R }) => {
            const lum = (c) => {
              const a = c.match(/[\d.]+/g).map(Number);
              const f = (v) => {
                v /= 255;
                return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
              };
              return [0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]), a[3] ?? 1];
            };
            const bgOf = (el) => {
              let e = el;
              while (e) {
                const c = getComputedStyle(e).backgroundColor;
                const [, al] = lum(c);
                if (al > 0.95) return c;
                e = e.parentElement;
              }
              return 'rgb(255,255,255)';
            };
            const off = { font: {}, radius: {}, space: {}, small: [], contrast: [], weight: {} };
            const add = (o, k, id) => {
              o[k] ||= [];
              if (o[k].length < 3) o[k].push(id);
            };
            let words = 0;
            const root = document.querySelector('body');
            for (const el of root.querySelectorAll('*')) {
              const s = getComputedStyle(el);
              if (s.display === 'none' || s.visibility === 'hidden') continue;
              if (el.closest('svg') && !el.matches('svg')) continue;
              const r = el.getBoundingClientRect();
              if (!r.width || !r.height) continue;
              const id = el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : '');
              const own = [...el.childNodes]
                .filter((n) => n.nodeType === 3)
                .map((n) => n.textContent)
                .join(' ')
                .trim();
              if (own) {
                words += own.split(/\s+/).length;
                const fs = parseFloat(s.fontSize);
                if (!T.includes(fs)) add(off.font, fs, id);
                off.weight[s.fontWeight] = (off.weight[s.fontWeight] || 0) + 1;
                const [l1] = lum(s.color);
                const [l2] = lum(bgOf(el));
                const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
                const big = fs >= 24 || (fs >= 18.66 && +s.fontWeight >= 700);
                if (cr < (big ? 3 : 4.5) && !el.disabled) add(off.contrast, cr.toFixed(2), id);
              }
              for (const k of ['borderTopLeftRadius']) {
                const v = parseFloat(s[k]);
                if (v && !R.includes(v) && v < 500 && !String(s[k]).includes('%')) add(off.radius, v, id);
              }
              for (const k of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap']) {
                const v = parseFloat(s[k]);
                if (v && v > 4.1 && !SP.includes(v) && !SP.includes(Math.round(v * 100) / 100)) add(off.space, k + ':' + v, id);
              }
              if (el.matches('a[href],button,input:not([type=hidden]),select,textarea,[role=button],summary') && !el.closest('svg')) {
                if ((r.width < 24 || r.height < 24) && !(r.width <= 2) && s.position !== 'absolute')
                  off.small.push(id + ':' + Math.round(r.width) + 'x' + Math.round(r.height));
              }
            }
            off.small = [...new Set(off.small)].slice(0, 8);
            return { off, words, scrollW: document.documentElement.scrollWidth, innerW: innerWidth };
          },
          { T, SP, R },
        );
        res[key] = { final, ...m };
        const file = `${out}/${key.replace(/[|\/]/g, '_')}.jpg`;
        await page.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 55 });
        await ctx.close();
      }
fs.writeFileSync(`${out}/measure-${tag}.json`, JSON.stringify(res, null, 1));
await browser.close();
console.log('done', Object.keys(res).length);
