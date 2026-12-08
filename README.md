# OldTendo Website

Официальная площадка независимого проекта OldTendo.

## Структура

- `/` — главная
- `/oldgo/` — OldGo
- `/network/` — OldTendo Network
- `/docs/` — документация
- `/downloads/` — загрузки
- `/src/index.js` — Worker runtime и API аккаунтов
- `/migrations/0001_init.sql` — схема базы D1
- `/wrangler.jsonc` — конфигурация Cloudflare Workers Static Assets

## Единый аккаунт OldTendo

Все разделы используют один API на том же домене: регистрация, вход, проверка сессии, выход и базовый профиль. Пароли хешируются через PBKDF2 с отдельной солью; сессии хранятся в D1 в виде хеша токена, cookie — HttpOnly, Secure, SameSite=Lax.

### Настройка Cloudflare

1. Worker должен быть развёрнут из этого репозитория с использованием `wrangler.jsonc`.
2. Создай D1 database, например `oldtendo-accounts`.
3. После развёртывания Worker открой Settings → Bindings и добавь D1 database binding с переменной `DB`.
4. В D1 Console выполни SQL из `migrations/0001_init.sql`.
5. Дождись успешного deployment и проверь регистрацию, вход и сохранение сессии после обновления страницы.

**Важно:** интерфейс и API уже находятся в репозитории, но регистрация не заработает, пока D1 binding и таблицы не настроены. Для первого теста используй отдельный уникальный пароль и никому его не отправляй.

## Технологии

HTML/CSS/JS + Cloudflare Workers Static Assets + Worker API + Cloudflare D1.

OldTendo — независимый фан-проект, не связанный с Nintendo Co., Ltd.
