// Languages: ru, en, ar (RTL), zh and ja (long ideographic names), pl and de (long words, diacritics). The page and the diagram must not break.
import { test, expect } from '@playwright/test';
import { seed, overflowX, setCode, collectErrors } from './helpers.js';

const NAMES = {
  ru: 'Электроэнцефалографическая обработка заявки клиента',
  en: 'Internationalization and Counterintuitiveness Handling',
  ar: 'معالجة طلب العميل والتحقق من البيانات الشخصية',
  zh: '客户订单处理与个人数据验证系统的综合管理流程',
  ja: '顧客注文処理および個人情報検証システムの統合管理',
  pl: 'Wszechstronność zażółć gęślą jaźń przetwarzanie zamówień',
  de: 'Donaudampfschifffahrtsgesellschaftskapitänsmützenverwaltung',
};

for (const [lang, name] of Object.entries(NAMES)) {
  test(`${lang}: long names render in the diagram and the page stays inside the window`, async ({ page, context }) => {
    await seed(context);
    const errors = collectErrors(page);
    await page.addInitScript(
      (l) =>
        document.addEventListener('DOMContentLoaded', () => {
          if (l === 'ar') {
            document.documentElement.dir = 'rtl';
            document.documentElement.lang = 'ar';
          }
        }),
      lang,
    );
    // The draft of the earlier pass is offered back on the next opening of the starter; each pass begins without it.
    await page.addInitScript(() => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('dslkit.drafts'))
        .forEach((k) => localStorage.removeItem(k));
    });
    for (const width of [240, 280, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/app/editor.html?template=dfd');
      await expect(page.locator('.canvas__remote svg')).toHaveCount(1);
      await setCode(page, `diagram dfd "${name}"\nentity Customer\nprocess 1 "${name}"\nflow Customer -> 1 "${name.slice(0, 12)}"\nflow 1 -> Customer "ok"`);
      const canvasTab = page.locator('[data-view="canvas"]:visible').first();
      if (await canvasTab.count()) await canvasTab.click();
      await expect(page.locator('.canvas__remote svg')).toContainText(name.slice(0, 6), { timeout: 15_000 });
      expect(await overflowX(page), `${lang} at ${width}`).toBeLessThanOrEqual(1);
    }
    expect(errors).toEqual([]);
  });
}
