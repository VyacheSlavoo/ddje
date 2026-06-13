# AI-консультант Бето+ — сервер-прокси (Cloudflare Worker)

Прокси нужен, чтобы безопасно вызывать LLM: он хранит API-ключ, подставляет
системный промпт и блок «разрешённый каталог», и не даёт модели выдумывать товары.

Страница `ai-konsultant.html` работает **и без прокси** — тогда включается встроенный
детерминированный движок, который отвечает строго по локальному каталогу
(`assets/js/data.js`). Прокси добавляет «живую» речь модели поверх того же каталога.

## Поток данных

```
Браузер (ai-consultant.js)
  │  retrieval по каталогу → 8–10 реальных товаров
  ▼
Cloudflare Worker (worker.js)   ← хранит GEMINI_API_KEY + системный промпт
  │  system_instruction = промпт + «разрешённый каталог»
  ▼
Google Gemini 2.5 Flash → ответ только по переданным товарам
```

## Деплой за 5 минут

```bash
npm i -g wrangler
wrangler login

cd deploy/ai-proxy

# 1) Ключ Gemini (бесплатно, без карты): https://aistudio.google.com/apikey
wrangler secret put GEMINI_API_KEY

# 2) (опционально) свой системный промпт; иначе берётся встроенный в worker.js
#    Текст промпта — в assets/data/ai-system-prompt.md
wrangler secret put SYSTEM_PROMPT

# 3) деплой
wrangler deploy
```

После деплоя получите URL вида `https://beto-ai.<account>.workers.dev`.

## Подключение к сайту

В `ai-konsultant.html` найдите блок конфигурации и вставьте URL:

```html
<script>
  window.BetoAIConfig = { endpoint: 'https://beto-ai.<account>.workers.dev' };
</script>
```

Готово — страница начнёт использовать LLM, при сбое автоматически откатится на
встроенный движок.

## Смена провайдера

Чтобы перейти на другого провайдера (GigaChat, OpenRouter, Groq и т. п.) —
перепишите только функцию `callGemini()` в `worker.js`. Контракт ответа
(`{ reply: string }`) и формат запроса фронтенда менять не нужно.

## Контракт API

**Запрос** `POST /` (или любой путь), `Content-Type: application/json`:

```json
{
  "messages": [{ "role": "user", "content": "бетон для фундамента 8х10" }],
  "catalog": [
    { "name": "Бетон товарный B22,5 М300", "category": "Товарный бетон",
      "specs": ["М300","B22,5"], "price": 5300, "unit": "м³", "about": "…" }
  ],
  "meta": { "intent": "foundation", "count": 250 }
}
```

**Ответ:**

```json
{ "reply": "Под ленточный фундамент дома подойдёт …" }
```

При ошибке: `{ "error": "llm_error", "detail": "…" }` (HTTP 4xx/5xx), фронтенд
переключается на офлайн-движок.

## Защита от злоупотреблений (рекомендуется в проде)

- ограничьте `ALLOWED_ORIGINS` своим доменом;
- добавьте rate-limit (Cloudflare Rate Limiting Rules или KV-счётчик по IP);
- включите Turnstile (капча) при подозрительной активности.
