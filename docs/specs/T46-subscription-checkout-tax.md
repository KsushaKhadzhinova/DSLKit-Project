# T46 Оплата подписки с налогом по стране / Subscription checkout with location tax

## RU

Задано владелицей 03.12.2026.

- Тариф Pro: 5 $ в месяц; пример ставки: НДС 20 %.
- В тарифах показывается цена без налога с пометкой, что налог добавляется при оплате.
- На странице оплаты налог добавляется в зависимости от страны, региона и прочих условий оплаты (физическое лицо или организация, налоговый номер). До подтверждения видны цена, ставка, сумма налога и итог.
- Платёжный сервис только в тестовом режиме. Учётную запись и ключи заводит владелица; ключи только в `.env`, в браузер попадает лишь публикуемый тестовый ключ.

Требования к реализации: сумма и налог считаются на сервере; деньги в целых центах, округление описано и покрыто тестами; ставки хранятся в одном файле с источником и датой проверки, выдуманных ставок нет; для неизвестной страны оплата не проводится, а выводится понятное сообщение; страницы на русском и английском.

Открыто: выбор сервиса (проверить, где доступна регистрация для владелицы), перечень стран первой версии, юридические тексты (оферта, возврат).

## EN

Set by the owner on 2026-12-03.

- Pro plan: 5 USD per month; example rate: VAT 20 %.
- The pricing block shows the price without tax with a note that tax is added at checkout.
- The checkout adds tax by country, region and other payment conditions (person or business, tax number). Price, rate, tax amount and total are shown before confirmation.
- Payment service in test mode only. The owner creates the account and keys; keys only in `.env`, only the publishable test key reaches the browser.

Implementation: amounts and tax computed on the server; integer cents, documented and tested rounding; rates in one file with source and check date, no invented rates; unknown country blocks payment with a clear message; Russian and English pages.

Open: provider choice (check where the owner can register), countries of the first version, legal texts (offer, refunds).

## RU: дополнение 05.12.2026

На главной и странице тарифов показывать также Enterprise и тариф для студентов. Цена и условия студенческого тарифа пока не заданы владелицей.

## EN: addition 2026-12-05

Show Enterprise and a student plan on the home and pricing pages. The student price and terms are not set yet.

RU: цена тарифа для студентов 2,50 $ в месяц (скидка 50 % от Pro), налог при оплате. Способ подтверждения статуса не задан.
EN: student plan 2.50 USD per month (50% off Pro), tax added at checkout. Verification method not set.

RU: Pro: 5 $ в месяц или 36 $ за пользователя в год. Годовая цена для студентов не задана.
EN: Pro: 5 USD per month or 36 USD per user per year. No yearly student price set.
