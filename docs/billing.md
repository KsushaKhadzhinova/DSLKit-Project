# Оплата DSLKit: Free + Pro

Статус: серверная часть (этап 1). Интерфейс (страница «Тарифы», кнопка, апсейл, юридические страницы) идёт отдельным PR. Платные функции выключены: `BILLING_ENABLED` по умолчанию `false`, все маршруты оплаты отвечают 503 `billing_disabled`.

## Провайдер: Lemon Squeezy

Выбран Lemon Squeezy (merchant of record: сам считает и платит НДС/налоги с продаж, DSLKit получает выплаты).

Почему не Paddle:
- Lemon Squeezy проще подключить физлицу: регистрация магазина без юрлица, проверка личности и выплаты на банк или PayPal. Paddle строже проверяет бизнес и сайт, отказы физлицам чаще.
- Test mode есть у обоих, но у Lemon Squeezy он переключается одной кнопкой, а в API checkout есть флаг `test_mode`. Тестовые ключи и вебхуки работают без отдельной песочницы.
- API и вебхуки проще: подпись HMAC-SHA256 по сырому телу, заголовок `X-Signature`.

Смена провайдера: весь код провайдера в `server/src/billing/` за интерфейсом из четырёх методов (`createCheckout`, `portalUrl`, `verify`, `parse`). Новый провайдер добавляется файлом рядом с `lemonsqueezy.js` и строкой в `provider.js`. Остальной код знает только пять видов событий: `activate`, `cancel`, `past_due`, `expire`, `refund`.

## Тарифы и цифры

Все числа в `server/limits.json` (меняются без правки кода; в тестах переопределяются).

| | Free | Pro |
|---|---|---|
| Новых диаграмм в день (UTC) | 5 (`projectsPerDay`) | 100 (`proProjectsPerDay`) |
| Диаграмм всего | 500 (`projectsPerUser`) | 5000 (`proProjectsPerUser`) |
| Хранилище | 50 МБ (`storageBytesPerUser`) | 500 МБ (`proStorageBytesPerUser`) |
| ИИ-запросов в сутки | 20 (`aiPerDayFree`) | 200 (`aiPerDayPro`) |
| ИИ-запросов в минуту | 5 (`aiPerMinuteFree`) | 15 (`aiPerMinutePro`) |
| Экспорт без ограничений | по текущим правилам | снимается в интерфейсе (этап 2) |

Цена предлагается владельцем: ориентир 5 USD в месяц или 48 USD в год. Цена задаётся в Lemon Squeezy (вариант товара), в коде её нет.

Лимиты проверяет сервер: `server/src/plans.js` (`effectivePlan`, `limitsFor`), применяются в `routes-projects.js`. Pro действует, пока `planUntil` в будущем; после отмены план работает до конца оплаченного периода. Администраторы по-прежнему освобождены от дневного лимита.

ИИ-прокси читает лимиты функцией `quotaFor(userId)` (возвращает `{plan, aiPerDay, aiPerMinute}`), её возвращает `createApp` рядом с `identify`. Подключить её в ИИ-прокси нужно в ветке ИИ-чата (там, где сегодня читаются `AI_USER_DAILY_LIMIT` и `AI_USER_PER_MINUTE`): значения переменных остаются запасными для Free.

## Маршруты

| Маршрут | Что делает |
|---|---|
| `GET /api/billing/plan` | план, статус, срок, лимиты, включена ли оплата |
| `POST /api/billing/checkout` | ссылка на оплату Pro (id аккаунта уходит в custom data), 10 запросов за 15 минут |
| `GET /api/billing/portal` | ссылка на портал управления подпиской |
| `POST /api/billing/webhook` | события провайдера |

Вебхук: подпись HMAC-SHA256 по сырому телу (`X-Signature`, сравнение за постоянное время), без подписи 401. Идемпотентность: id события равен SHA-256 тела (повтор провайдера идентичен), хранится в `billing_events`; повтор отвечает `duplicate: true` и ничего не меняет. Событие тестового режима отклоняется на живом сервере и наоборот (409). Лимит 120 запросов в минуту. В логах только название события, без адресов и данных карт.

| Событие провайдера | Результат |
|---|---|
| `subscription_created`, `_resumed`, `_unpaused`, `subscription_payment_success`, `_recovered` | Pro, статус `active`, срок до конца периода + 3 дня запаса |
| `subscription_cancelled` | статус `cancelled`, Pro до конца оплаченного периода |
| `subscription_payment_failed` | статус `past_due`, Pro сохраняется до `expired` |
| `subscription_expired`, `subscription_paused` | Free |
| `subscription_payment_refunded`, `order_refunded` | Free сразу, статус `refunded` |
| `subscription_updated` | по `status` подписки (как выше) |

## Что должен сделать владелец (по шагам)

1. Зарегистрироваться на lemonsqueezy.com, создать магазин (Store), пройти проверку личности для выплат (позже, для live).
2. Включить Test mode (переключатель в левом нижнем углу панели).
3. Создать товар «DSLKit Pro» с подпиской (месяц, при желании ещё год). Запомнить ID варианта (Variant ID) и ID магазина (Store ID).
4. Settings, API: создать ключ API (тестовый).
5. Settings, Webhooks: добавить вебхук. URL: `https://<адрес API на Render>/api/billing/webhook` (например `https://api.dslkit.app/api/billing/webhook`). Придумать длинный секрет подписи (не короче 16 символов, лучше 32+). События: все `subscription_*`, `order_refunded`.
6. В Render (сервис API) добавить переменные окружения (значения не коммитить и не присылать в чат):
   - `BILLING_ENABLED` = `true` (включать только после разрешения владельца)
   - `LEMONSQUEEZY_API_KEY`
   - `LEMONSQUEEZY_STORE_ID`
   - `LEMONSQUEEZY_VARIANT_ID`
   - `LEMONSQUEEZY_WEBHOOK_SECRET` (тот же, что в шаге 5)
   - `BILLING_LIVE` не задавать (по умолчанию test mode). Для боевого режима: выключить Test mode в Lemon Squeezy, создать live-ключ, вебхук и секрет заново, поставить `BILLING_LIVE=true`.
7. Миграция `007-billing` применяется командой `npm run migrate` при деплое (как предыдущие).
8. Проверка в тесте: оплатить тестовой картой Lemon Squeezy `4242 4242 4242 4242`, убедиться, что `GET /api/billing/plan` показывает `pro`.
9. Юридически до live: условия, политика возврата и конфиденциальности (черновики будут в этапе 2, помечены «требуют проверки владельцем»), данные продавца в Lemon Squeezy.

## Не сделано в этапе 1

Интерфейс, юридические страницы, e2e, подключение `quotaFor` в ИИ-прокси, снятие ограничения экспорта для Pro.
