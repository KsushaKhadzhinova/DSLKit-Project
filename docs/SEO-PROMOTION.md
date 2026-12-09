# SEO и продвижение dslkit.app: чек-лист владельца

English version: [SEO-PROMOTION.en.md](SEO-PROMOTION.en.md).

## Что сборка уже делает

`npm run build` (`tools/seo.js`) обрабатывает каждую страницу `dist/`:

- уникальные `<title>` и описание, canonical `https://dslkit.app/...`, `hreflang` ru / en / x-default;
- карточки Open Graph и Twitter с `images/og-image.png` (1200x630), JSON-LD (Organization, WebSite, SoftwareApplication для редактора, BreadcrumbList);
- `noindex` для входа, регистрации, восстановления пароля, моих проектов, настроек, страниц заявки и офлайн-страницы;
- `sitemap.xml` (все языковые страницы с альтернативами `hreflang` и `lastmod` из git; свыше 5000 адресов становится индексом карт сайта), `robots.txt` со строкой `Sitemap:`, файл ключа IndexNow `/<ключ>.txt`.

Индексируются: лендинг, тарифы, конфиденциальность, документация, редактор, начало работы (RU и EN).

## Места для подтверждения прав (tools/seo.config.json)

В файле пустые поля; ничего не придумано. Заполните после получения кодов в консолях, закоммитьте, выложите:

| Поле                  | Консоль                            | Результат                                                                                              |
| --------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `verification.google` | Search Console                     | `<meta name="google-site-verification">` на обеих главных                                              |
| `verification.bing`   | Bing Webmaster Tools               | `<meta name="msvalidate.01">`                                                                          |
| `verification.yandex` | Яндекс Вебмастер                   | `<meta name="yandex-verification">`                                                                    |
| `verificationFiles`   | запасной XML / HTML Bing и Яндекса | `{ "BingSiteAuth.xml": "<текст файла>", "yandex_<id>.html": "<текст файла>" }`, пишется в корень сайта |

`indexNowKey` открыт по замыслу (поисковик скачивает его с `https://dslkit.app/<ключ>.txt`), это не секрет.

## Шаги владельца

1. **Google Search Console.** Добавьте ресурс `dslkit.app`.
   - Ресурс «Домен»: скопируйте TXT-запись и добавьте её в Porkbun (DNS, тип TXT, хост пустой). Проверка занимает от минут до часов.
   - Или ресурс «Префикс URL» `https://dslkit.app/`: впишите код в `verification.google`, выложите, нажмите «Подтвердить».
2. **Bing Webmaster Tools.** Войдите, выберите «Импорт из Google Search Console» (второе подтверждение не нужно). Иначе `verification.bing` или XML-файл через `verificationFiles`.
3. **Яндекс Вебмастер.** Добавьте сайт, подтвердите через `verification.yandex` или HTML-файл в `verificationFiles`. Регион и язык: Беларусь / Россия, русский.
4. **Карта сайта.** В каждой консоли отправьте `https://dslkit.app/sitemap.xml`.
5. **Запросите индексацию** (Google: «Проверка URL», «Запросить индексирование»; Яндекс: «Переобход страниц») для `/`, `/en/`, `/pricing.html`, `/app/editor.html`, `/app/docs.html`.
6. **IndexNow** (Bing, Яндекс, Seznam, Naver) после выкладки main: запустите ручной workflow «IndexNow ping» (вкладка Actions, Run workflow). Он собирает сайт, печатает данные командой `node tools/indexnow.mjs dist > payload.json` и отправляет их через `curl`. Сам скрипт ничего не отправляет; `npm run seo:ping` только записывает `payload.json` локально. В CI не входит.
7. **Проверка.** Через несколько дней выполните поиск `site:dslkit.app`, затем по названию «DSLKit». В Search Console смотрите «Страницы» (в индексе, исключены). Карточку проверьте в отладчике соцсетей.

## Чего не делать

- Не покупать ссылки и не вступать в обменники ссылок.
- Не добавлять сайт в спам-каталоги и массовые сервисы «добавить URL».
- Не прятать текст, не набивать ключевые слова, не копировать страницы между языками без перевода.
- Не добавлять закрытые экраны в карту сайта и не убирать с них `noindex`.
- Не присылать коды консолей в чат или задачи; они записываются только в `tools/seo.config.json`.
