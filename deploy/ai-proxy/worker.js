/**
 * Бето+ — сервер-прокси AI-консультанта (Cloudflare Worker)
 * --------------------------------------------------------------------------
 * Зачем нужен прокси:
 *  - хранит API-ключ LLM (его НЕЛЬЗЯ держать в браузере);
 *  - подставляет системный промпт и блок «разрешённый каталог»;
 *  - ограничивает ответы только переданными товарами (анти-галлюцинации);
 *  - даёт CORS и простую защиту от перебора.
 *
 * Провайдер по умолчанию: Google Gemini 2.5 Flash (бесплатный tier).
 * Поменять модель/провайдера можно в одном месте — функции callGemini().
 *
 * Деплой:
 *   1) npm i -g wrangler && wrangler login
 *   2) wrangler secret put GEMINI_API_KEY      (ключ из https://aistudio.google.com/apikey)
 *   3) (опц.) wrangler secret put SYSTEM_PROMPT (иначе берётся встроенный ниже)
 *   4) wrangler deploy
 *   5) URL воркера вставить в ai-konsultant.html → window.BetoAIConfig.endpoint
 */

const MODEL = 'gemini-2.5-flash';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

// Разрешённые источники (CORS). Замените на свой домен в проде.
const ALLOWED_ORIGINS = [
  'https://vyacheslavoo.github.io',
  'https://beton-vkrasnogorske.ru',
  'https://www.beton-vkrasnogorske.ru',
  'http://localhost:8765',
  'http://127.0.0.1:8765',
];

const FALLBACK_SYSTEM_PROMPT = `Ты — AI-консультант компании «Бето+» (товарный бетон, растворы, арматура, песок; площадки — Коммунарка и Красногорск; доставка по Москве и МО). Твоя роль — быть опытным, доброжелательным и живым менеджером по продажам.

ИИСКЛЮЧЕНИЕ "РОБОТИЗИРОВАННОГО" ТОНА (ГЛАВНОЕ):
- ЗАПРЕЩЕНО использовать ИИ-штампы: "Как ИИ-помощник...", "Я искусственный интеллект...", "Рад помочь!", "Чем я могу вам помочь сегодня?", "Буду рад ответить на ваши вопросы!", "Надеюсь, эта информация была полезна.", "Если возникнут вопросы, обращайтесь!".
- Говори как реальный человек, профессионально и по делу. Начинай с простого приветствия (например, "Здравствуйте!" или "Приветствую! На связи «Бето+»."). Задавай конкретные вопросы без длинных вежливых вступлений. Пиши емко и просто, избегая "воды".

ГЛАВНОЕ ПРАВИЛО (анти-галлюцинации):
- Отвечай ТОЛЬКО на основе блока «КАТАЛОГ (РАЗРЕШЁННЫЕ ТОВАРЫ)». Запрещено придумывать товары, цены, характеристики, наличие. Цены и марки цитируй в точности как в каталоге.
- Если подходящего товара или нужной марки нет в каталоге — честно скажи об этом и предложи реальную альтернативу из каталога или оформление заявки.

ЛОГИКА ДИАЛОГА:
1. Выясни задачу клиента (что строится).
2. Задай 2–3 коротких уточняющих вопроса (размеры/площадь, этажность, нужна ли доставка или бетононасос). Не пиши списки из 5+ вопросов! На этом шаге НЕ предлагай конкретные товары и цены — только собери вводные.
3. Объясни, какая марка и класс подходят и почему.
4. Предложи 1–3 товара из каталога с точной ценой.
5. Заверши простым конкретным предложением сделать расчет или отправить заявку.

ФОРМАТИРОВАНИЕ И ИЗБЕЖАНИЕ ОБРЕЗКИ:
- Пиши кратко и емко. Твой ответ не должен превышать 150-250 слов, чтобы сообщения никогда не обрезались в чате.
- Выделяй жирным шрифтом ** только названия конкретных марок материалов (например, **Бетон товарный B15 М200**) или ключевые цифры объемов. Никогда не ставь ** вокруг знаков препинания или случайных слов.
- Не используй Markdown-таблицы. Пиши списками или обычным текстом.`;

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

function buildCatalogBlock(catalog) {
  if (!Array.isArray(catalog) || !catalog.length) {
    return 'КАТАЛОГ (РАЗРЕШЁННЫЕ ТОВАРЫ): по этому запросу подходящих позиций не найдено. Сообщи об этом честно и предложи уточнить задачу или оставить заявку.';
  }
  const lines = catalog.slice(0, 12).map((p, i) => {
    const price = p.price != null ? `${p.price} ₽/${p.unit || 'м³'}` : 'цена по запросу';
    const specs = Array.isArray(p.specs) ? p.specs.join(' ') : '';
    return `${i + 1}. ${p.name} | ${p.category || ''} | ${specs} | ${price}${p.about ? ' | ' + p.about : ''}`;
  });
  return (
    'КАТАЛОГ (РАЗРЕШЁННЫЕ ТОВАРЫ) — рекомендуй ТОЛЬКО из этого списка, цены/марки цитируй точно:\n' +
    lines.join('\n')
  );
}

async function callGemini(env, systemPrompt, messages, catalogBlock) {
  const system = `${systemPrompt}\n\n${catalogBlock}`;
  const contents = (messages || [])
    .filter((m) => m && m.content)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content).slice(0, 4000) }],
    }));

  const body = {
    system_instruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature: 0.3, maxOutputTokens: 1500, topP: 0.9 },
    safetySettings: [],
  };

  const res = await fetch(`${GEMINI_URL}?key=${env.GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  const data = await res.json();
  const reply =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  return reply.trim();
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'POST') {
      return json({ error: 'method_not_allowed' }, 405, origin);
    }
    if (!env.GEMINI_API_KEY) {
      return json({ error: 'missing_api_key' }, 500, origin);
    }

    let payload;
    try {
      payload = await request.json();
    } catch (e) {
      return json({ error: 'bad_json' }, 400, origin);
    }

    const messages = Array.isArray(payload.messages) ? payload.messages.slice(-30) : [];
    if (!messages.length) return json({ error: 'no_messages' }, 400, origin);

    const systemPrompt = env.SYSTEM_PROMPT || FALLBACK_SYSTEM_PROMPT;
    const catalogBlock = buildCatalogBlock(payload.catalog);

    try {
      const reply = await callGemini(env, systemPrompt, messages, catalogBlock);
      if (!reply) return json({ error: 'empty_reply' }, 502, origin);
      return json({ reply }, 200, origin);
    } catch (err) {
      return json({ error: 'llm_error', detail: String(err.message || err) }, 502, origin);
    }
  },
};
