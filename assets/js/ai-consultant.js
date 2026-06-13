/* ==========================================================================
   Бето+ — AI-консультант по подбору стройматериалов
   --------------------------------------------------------------------------
   Архитектура (анти-галлюцинации):
   1. Каталог берётся ТОЛЬКО из window.PRODUCTS (assets/js/data.js) — реальные данные.
   2. Retrieval (RAG) на клиенте: по сообщению подбираем реально существующие товары.
   3. Если настроен прокси (BetoAI.endpoint) — отправляем историю + найденные товары в
      LLM (Gemini 2.5 Flash) через сервер-прокси, который хранит ключ и системный промпт.
   4. Если прокси не настроен или недоступен — работает встроенный детерминированный
      движок: он ведёт диалог и рекомендует ТОЛЬКО товары из каталога (0% выдумок).
   Никакие цены/марки/характеристики не генерируются — всё из каталога.
   ========================================================================== */
(function () {
  'use strict';

  /* ----------------------------- Конфигурация ----------------------------- */
  // endpoint: URL сервер-прокси (Cloudflare Worker / Vercel). Пусто = офлайн-движок.
  const CONFIG = Object.assign(
    {
      endpoint: '', // напр. 'https://beto-ai.<account>.workers.dev/chat'
      maxCandidates: 10, // сколько товаров передавать модели
      maxHistory: 30, // сколько сообщений держим в памяти за сессию (до обновления страницы)
    },
    window.BetoAIConfig || {}
  );

  const fmt = (n) => new Intl.NumberFormat('ru-RU').format(Math.round(n));
  const esc = (s) =>
    String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/m/g, 'м').trim();

  /* =======================================================================
     1. КАТАЛОГ — нормализация и поиск (единственный источник правды)
     ======================================================================= */
  const Catalog = (function () {
    // data.js объявляет PRODUCTS/CATEGORIES как глобальные const (не на window),
    // поэтому берём их через глобальную лексическую область, а не через window.*
    const raw =
      typeof PRODUCTS !== 'undefined' && Array.isArray(PRODUCTS)
        ? PRODUCTS
        : Array.isArray(window.PRODUCTS)
        ? window.PRODUCTS
        : [];
    const cats =
      typeof CATEGORIES !== 'undefined' && Array.isArray(CATEGORIES)
        ? CATEGORIES
        : Array.isArray(window.CATEGORIES)
        ? window.CATEGORIES
        : [];
    const catName = (id) => (cats.find((c) => c.id === id) || {}).name || id;

    // Извлечь все числовые марки (М300, М350 → [300, 350]) из строки (работает и с латинской M, и с кириллической М)
    const markNums = (text) => {
      const regex = /[МM]\s?(\d{2,3})/gi;
      const matches = [];
      let m;
      while ((m = regex.exec(String(text || ''))) !== null) {
        matches.push(parseInt(m[1], 10));
      }
      return matches;
    };

    // Извлечь первую числовую марку из строки
    const markNum = (text) => {
      const m = String(text || '').match(/[МM]\s?(\d{2,3})/i);
      return m ? parseInt(m[1], 10) : null;
    };

    const items = raw.map((p, i) => {
      const m = markNum(p.mark);
      return {
        id: p.slug || 'p' + i,
        slug: p.slug || '',
        name: p.mark,
        cat: p.cat,
        catName: catName(p.cat),
        section: p.yandexSection || '',
        specs: Array.isArray(p.specs) ? p.specs : [],
        mark: m, // число марки или null
        price: typeof p.price === 'number' ? p.price : null,
        unit: p.unit || 'м³',
        use: p.use || '',
        search: norm(
          [p.mark, p.yandexSection, (p.specs || []).join(' '), p.use].join(' ')
        ),
      };
    });

    // Уникальные по названию (в каталоге есть дубли цен) — для выдачи берём дешёвый
    function dedupeByName(list) {
      const map = new Map();
      for (const it of list) {
        const key = it.name;
        const prev = map.get(key);
        if (!prev) map.set(key, it);
        else if ((it.price ?? Infinity) < (prev.price ?? Infinity)) map.set(key, it);
      }
      return Array.from(map.values());
    }

    // Доступные марки товарного/спец. бетона — для честной проверки «есть ли М999»
    const concreteMarks = Array.from(
      new Set(
        items
          .filter((x) => (x.cat === 'beton' || x.cat === 'special') && x.mark)
          .map((x) => x.mark)
      )
    ).sort((a, b) => a - b);

    return {
      items,
      cats,
      count: items.length,
      concreteMarks,
      catName,
      markNum,
      markNums,
      dedupeByName,
      byCat: (cat) => items.filter((x) => x.cat === cat),
    };
  })();

  /* =======================================================================
     2. ПОНИМАНИЕ ЗАДАЧИ — интент и параметры из текста
     ======================================================================= */
  const Intent = (function () {
    const KW = {
      foundation: ['фундамент', 'лент', 'плит', 'ростверк', 'свай', 'столбчат', 'подошв'],
      screed: ['стяжк', 'пол ', 'полы', 'наливн', 'выравн'],
      blind: ['отмостк', 'дорожк', 'тропин', 'площадк', 'двор'],
      monolith: ['монолит', 'перекрыт', 'колонн', 'стен', 'ригел', 'балк', 'лестниц'],
      winter: ['зим', 'мороз', 'пмд', 'минус', '-5', '-10', '-15', 'холод'],
      gravel: ['щебен', 'щебн', 'гравий', 'гранит'],
      sand: ['песок', 'песк'],
      armature: ['арматур', 'а500', 'а240', 'пруток', 'стержн'],
      rastvor: ['раствор', 'цпс', 'кладочн', 'штукатур', 'пескобетон'],
      delivery: ['доставк', 'привез', 'насос', 'абн', 'миксер', 'подача'],
      volume: ['объем', 'сколько', 'рассчит', 'расчет', 'посчит', 'кубов', 'м3', 'куб'],
      price: ['цена', 'стоит', 'стоимость', 'почем', 'прайс'],
      info: ['отлич', 'разниц', 'сравн', 'почему', 'что лучше', 'что выбра', 'какой лучше', 'какая марка', 'какой нужн', 'что означа', 'зачем', 'что такое'],
      chat: ['привет', 'здравствуй', 'добрый день', 'добрый вечер', 'салют', 'как дела', 'как работаешь', 'кто ты', 'что ты умеешь', 'что делаешь', 'как тебя зовут', 'спасибо', 'благодарю', 'отлично', 'хорошо', 'ок', 'ясно', 'понятно', 'тест', 'проверка', 'asdf', 'приветик', 'хаю', 'ку-ку', 'хелло'],
    };

    function detect(text) {
      const t = norm(text);
      const hits = {};
      for (const key in KW) hits[key] = KW[key].some((w) => t.includes(w));
      // Главный интент по приоритету
      let primary = 'general';
      if (hits.info) primary = 'info';
      else if (hits.foundation) primary = 'foundation';
      else if (hits.screed) primary = 'screed';
      else if (hits.blind) primary = 'blind';
      else if (hits.monolith) primary = 'monolith';
      else if (hits.gravel) primary = 'gravel';
      else if (hits.sand) primary = 'sand';
      else if (hits.armature) primary = 'armature';
      else if (hits.rastvor) primary = 'rastvor';
      else if (hits.volume) primary = 'volume';
      else if (hits.chat) primary = 'chat';
      return { primary, hits, mark: Catalog.markNum(text), marks: Catalog.markNums(text) };
    }

    // Достать числа/размеры: "8х10 высота 0.5 ширина 0.4", "60 м2 толщина 7 см"
    function numbers(text) {
      const t = norm(text).replace(/,/g, '.');
      const num = (re) => {
        const m = t.match(re);
        return m ? Number(m[1]) : null;
      };
      const all = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
      return {
        all,
        area: num(/(\d+(?:\.\d+)?)\s*(?:м2|м²|кв|квадрат)/),
        thickness: num(/(?:толщин\w*|слой|слоя)[^\d]{0,15}(\d+(?:\.\d+)?)/),
        height: num(/(?:высот\w*|глубин\w*)[^\d]{0,15}(\d+(?:\.\d+)?)/),
        width: num(/ширин\w*[^\d]{0,15}(\d+(?:\.\d+)?)/),
        dims: (function () {
          const m = t.match(
            /(\d+(?:\.\d+)?)\s*[xх*]\s*(\d+(?:\.\d+)?)(?:\s*[xх*]\s*(\d+(?:\.\d+)?))?/
          );
          return m ? m.slice(1).filter(Boolean).map(Number) : null;
        })(),
      };
    }

    return { detect, numbers };
  })();

  /* Уточняющий ответ — без карточек каталога */
  const ReplyMode = (function () {
    function hasEnoughParams(text, ctx) {
      const nums = Intent.numbers(text);
      return Boolean(
        nums.area ||
          nums.thickness ||
          nums.height ||
          nums.width ||
          (nums.dims && nums.dims.length >= 2) ||
          ctx.mark
      );
    }

    function isClarifyingReply(text) {
      if (!text || !text.trim()) return true;
      const t = norm(text);

      if (
        /подходят|рекомендую|могу предложить|вот вариант|из нашего каталога/i.test(t) &&
        (/\d[\d\s]*\s*₽|руб/i.test(text) || /бетон товарный|раствор|щебень|арматур/i.test(text))
      ) {
        return false;
      }

      const cues = [
        'уточните',
        'подскажите',
        'расскажите',
        'дайте размер',
        'какие размер',
        'что планируете',
        'что заливаете',
        'какой объем',
        'какой объём',
        'нужна ли доставк',
        'тип фундамента',
        'давайте посчитаем',
        'какую конструкцию',
        'опишите',
        'для расчета нужн',
        'для расчёта нужн',
        'чтобы подобрать точн',
      ];
      if (cues.some((c) => t.includes(c))) return true;

      const hasPrice = /\d[\d\s]*\s*₽|руб/i.test(text);
      const mentionsProduct = /бетон товарный|раствор товарн|щебень|арматур/i.test(text);
      const qCount = (text.match(/\?/g) || []).length;
      if (qCount >= 1 && !hasPrice && !mentionsProduct) return true;

      return false;
    }

    function shouldShowProducts(replyText, userText, ctx) {
      if (ctx.primary === 'chat') return false;
      const paramIntents = ['foundation', 'screed', 'blind', 'monolith', 'volume'];
      if (paramIntents.includes(ctx.primary) && !hasEnoughParams(userText, ctx)) return false;
      if (isClarifyingReply(replyText)) return false;

      // Если это general-интент без явного указания материалов или марки
      if (ctx.primary === 'general' && !ctx.mark && !ctx.marks.length) {
        const t = norm(userText);
        const materials = ['бетон', 'раствор', 'песок', 'щебен', 'грави', 'арматур', 'цемент', 'пескобетон', 'фибробетон', 'плит', 'стяжк', 'фундамент', 'отмостк', 'монолит', 'куб', 'купи'];
        if (!materials.some(m => t.includes(m))) {
          return false;
        }
      }
      return true;
    }

    return { hasEnoughParams, isClarifyingReply, shouldShowProducts };
  })();

  /* =======================================================================
     3. RETRIEVAL — подбор реальных товаров под задачу (основа анти-галлюцинаций)
     ======================================================================= */
  const Retrieval = (function () {
    // Рекомендованные марки по типу задачи (ориентир, подбор всё равно из каталога)
    const RANGE = {
      foundation: [200, 300, 350],
      screed: [150, 200, 250],
      blind: [100, 150, 200],
      monolith: [300, 350, 400],
      volume: [200, 300],
      general: [200, 250, 300],
    };

    function scoreFor(item, ctx) {
      let s = 0;
      const t = ctx.text || '';
      const q = norm(t);
      // текстовое совпадение
      let textMatched = false;
      q.split(/\s+/).forEach((w) => {
        if (w.length >= 3 && item.search.includes(w)) {
          s += 5; // увеличили вес совпадения по словам
          textMatched = true;
        }
      });
      // прямое указание марки (поддерживает сравнение нескольких марок, например М300 и М350)
      if (ctx.marks && ctx.marks.includes(item.mark)) {
        s += 15;
        textMatched = true;
      }
      // зимой — приоритет ПМД
      if (ctx.hits && ctx.hits.winter) {
        if (/пмд/i.test(item.name)) s += 8;
      } else if (/пмд/i.test(item.name)) {
        s -= 2; // летом ПМД не навязываем
      }
      // марочный диапазон под конкретную задачу
      if (ctx.primary !== 'general' || textMatched) {
        const want = RANGE[ctx.primary] || RANGE.general;
        if (item.mark && want.includes(item.mark)) {
          s += 6;
        }
      }
      // категория под интент
      if (ctx.primary === 'gravel' && item.cat === 'beton') s += 1;
      if (ctx.primary === 'sand' && item.cat === 'pesok') s += 14;
      if (ctx.primary === 'armature' && item.cat === 'armatura') s += 14;
      if (ctx.primary === 'rastvor' && item.cat === 'rastvor') s += 10;
      // товарный бетон предпочтительнее для фундамента/плиты
      if (['foundation', 'screed', 'blind', 'monolith', 'volume'].includes(ctx.primary)) {
        if (item.cat === 'beton') s += 3;
        if (item.cat === 'armatura' || item.cat === 'arenda') s -= 6;
      }
      return s;
    }

    // ctx: {text, primary, hits, mark, marks}
    function find(ctx, limit) {
      limit = limit || CONFIG.maxCandidates;
      let pool = Catalog.items;
      // жёсткая фильтрация по явной категории
      if (ctx.primary === 'sand') pool = Catalog.byCat('pesok');
      else if (ctx.primary === 'armature') pool = Catalog.byCat('armatura');
      else if (ctx.primary === 'rastvor')
        pool = Catalog.items.filter((x) => x.cat === 'rastvor' || /пескобетон/i.test(x.name));
      else if (['foundation', 'screed', 'blind', 'monolith', 'volume', 'info'].includes(ctx.primary))
        pool = Catalog.items.filter((x) => x.cat === 'beton' || x.cat === 'special');

      const scored = pool
        .map((it) => ({ it, s: scoreFor(it, ctx) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s);

      let resultItems = scored.map((x) => x.it);

      // Умное распределение при сравнении нескольких марок (например, М300 и М350)
      if (ctx.marks && ctx.marks.length > 1) {
        // Группируем по маркам
        const grouped = {};
        ctx.marks.forEach((m) => { grouped[m] = []; });
        grouped['others'] = [];

        resultItems.forEach((item) => {
          if (item.mark && ctx.marks.includes(item.mark)) {
            grouped[item.mark].push(item);
          } else {
            grouped['others'].push(item);
          }
        });

        // Отбираем поочередно (чередуем марки для сбалансированного вывода)
        const distributed = [];
        const maxLen = Math.max(...ctx.marks.map((m) => grouped[m].length));
        
        for (let idx = 0; idx < maxLen; idx++) {
          ctx.marks.forEach((m) => {
            if (grouped[m][idx] && distributed.length < limit) {
              distributed.push(grouped[m][idx]);
            }
          });
        }

        // Если осталось место, добираем остальные
        const seenIds = new Set(distributed.map((x) => x.id));
        ctx.marks.forEach((m) => {
          grouped[m].forEach((item) => {
            if (distributed.length < limit && !seenIds.has(item.id)) {
              distributed.push(item);
              seenIds.add(item.id);
            }
          });
        });

        grouped['others'].forEach((item) => {
          if (distributed.length < limit && !seenIds.has(item.id)) {
            distributed.push(item);
            seenIds.add(item.id);
          }
        });

        resultItems = distributed;
      }

      const deduped = Catalog.dedupeByName(resultItems);
      return deduped.slice(0, limit);
    }

    return { find };
  })();

  /* =======================================================================
     4. КАЛЬКУЛЯТОРЫ ОБЪЁМА (ориентировочные, помечаются как таковые)
     ======================================================================= */
  const Calc = {
    strip(perim, width, height) {
      // ленточный фундамент: периметр(м) × ширина(м) × высота(м)
      return perim * width * height;
    },
    slab(length, width, thickness) {
      return length * width * thickness;
    },
    screed(area, thicknessM) {
      return area * thicknessM;
    },
    withReserve(v) {
      return v * 1.05; // +5% запас на потери/неровность
    },
  };

  /* =======================================================================
     5. ВСТРОЕННЫЙ ДВИЖОК (fallback без LLM) — детерминированный диалог
     ======================================================================= */
  const Engine = (function () {
    function recommendText(ctx, items) {
      if (!items.length) {
        return {
          text:
            'В каталоге сейчас не нашёл точного совпадения под эту задачу. ' +
            'Опишите, пожалуйста, подробнее (что заливаете, размеры, нагрузки) — ' +
            'или оставьте заявку, и менеджер подберёт вариант и уточнит наличие.',
          products: [],
          cta: true,
        };
      }
      const top = items.slice(0, 3);
      const reasons = {
        foundation: 'подходит для фундамента: нужная прочность и морозостойкость для грунта.',
        screed: 'оптимально для стяжки/пола по соотношению прочность–цена.',
        blind: 'достаточно для отмостки и дорожек без высокой нагрузки.',
        monolith: 'прочный класс для несущего монолита и перекрытий.',
        volume: 'рабочая марка под типовую задачу.',
        general: 'универсальный вариант под вашу задачу.',
        sand: 'строительный песок для бетона, растворов и подсыпки.',
        armature: 'арматура для усиления конструкции.',
        rastvor: 'раствор/смесь под кладку и выравнивание.',
      };
      const reason = reasons[ctx.primary] || reasons.general;
      let text =
        'Под вашу задачу из нашего каталога подходят:' +
        (ctx.hits && ctx.hits.winter
          ? ' (учёл зимнюю заливку — предлагаю составы с противоморозными добавками)'
          : '');
      return { text, products: top, reason, cta: true };
    }

    function ask(ctx) {
      const qs = {
        foundation:
          'Подскажу марку и объём. Уточните: тип фундамента (лента / плита / сваи), ' +
          'размеры (например 6×8 м и высота 0,4 м), этажность дома и нужна ли доставка?',
        screed:
          'Для стяжки уточните: площадь помещения (м²), толщину слоя (см), ' +
          'и есть ли нагрузка (гараж, склад) или тёплый пол?',
        blind:
          'Для отмостки/дорожек уточните: площадь (м²) и толщину слоя (см), ' +
          'будет ли заезжать тяжёлый транспорт?',
        monolith:
          'Для монолита уточните: тип конструкции (перекрытие/колонны/стены), ' +
          'проектную марку (если есть), размеры и нужна ли подача насосом?',
        gravel:
          'Уточните задачу под щебень/бетон: что заливаете и какие размеры? ' +
          'Подберу марку бетона из каталога.',
        sand: 'Песок есть в каталоге. Какой объём (м³) нужен и куда доставка?',
        armature: 'Уточните диаметр арматуры и объём (тонны/метры) — подберу позицию из каталога.',
        rastvor: 'Уточните задачу (кладка/штукатурка/подливка) и нужную марку раствора.',
        volume: 'Давайте посчитаем. Что заливаете и какие размеры (Д×Ш×В или площадь и толщина)?',
        general:
          'Расскажите, что планируете: фундамент, стяжка, отмостка, перекрытие или другое? ' +
          'И главное — размеры объекта. Тогда подберу марку и посчитаю объём.',
      };
      return qs[ctx.primary] || qs.general;
    }

    // Попытка посчитать объём из размеров (см → м для толщины слоя)
    function tryVolume(ctx, nums) {
      let vol = null;
      let how = '';
      const cm2m = (v) => v / 100;

      if (ctx.primary === 'screed' || ctx.primary === 'blind') {
        const area =
          nums.area || (nums.dims && nums.dims.length >= 2 ? nums.dims[0] * nums.dims[1] : null);
        const th = nums.thickness ? cm2m(nums.thickness) : nums.height ? cm2m(nums.height) : null;
        if (area && th) {
          vol = Calc.withReserve(Calc.screed(area, th));
          how = `${fmt(area)} м² × ${nums.thickness || nums.height} см`;
        }
      } else if (['foundation', 'volume', 'monolith'].includes(ctx.primary)) {
        const d = nums.dims;
        if (d && d.length >= 3) {
          // явные три размера → плита Д×Ш×В
          vol = Calc.withReserve(Calc.slab(d[0], d[1], d[2]));
          how = `${d[0]} × ${d[1]} × ${d[2]} м`;
        } else if (d && d.length === 2 && nums.width && nums.height) {
          // ленточный: периметр прямоугольника × ширина ленты × высота
          const perim = 2 * (d[0] + d[1]);
          vol = Calc.withReserve(Calc.strip(perim, nums.width, nums.height));
          how = `лента: периметр ${perim} м × ширина ${nums.width} м × высота ${nums.height} м`;
        } else if (d && d.length === 2 && (nums.thickness || nums.height)) {
          // плита: площадь Д×Ш × толщина
          const th = nums.thickness ? cm2m(nums.thickness) : nums.height;
          vol = Calc.withReserve(Calc.slab(d[0], d[1], th));
          how = `плита: ${d[0]} × ${d[1]} м × ${nums.thickness ? nums.thickness + ' см' : nums.height + ' м'}`;
        } else if (nums.area && (nums.thickness || nums.height)) {
          const th = nums.thickness ? cm2m(nums.thickness) : nums.height;
          vol = Calc.withReserve(Calc.screed(nums.area, th));
          how = `${fmt(nums.area)} м² × ${nums.thickness || nums.height} ${nums.thickness ? 'см' : 'м'}`;
        }
      }
      return vol ? { vol, how } : null;
    }

    function getInfoReply(text) {
      const q = norm(text);
      if ((q.includes('300') && q.includes('350')) || (q.includes('плит') && (q.includes('300') || q.includes('350')))) {
        return {
          text: `**Разница между бетоном М300 и М350:**\n\n` +
            `- **М300 (В22.5)** выдерживает прочность до 300 кгс/см². Это самый популярный вариант для фундаментов (плитных и ленточных) частных коттеджей из бруса, блоков или кирпича.\n` +
            `- **М350 (В25)** прочнее (до 350 кгс/см²), быстрее схватывается и имеет более высокие показатели водонепроницаемости и морозостойкости. Его обязательно закладывают для монолитных перекрытий, колонн, чаш бассейнов и цокольных этажей с высокими нагрузками.\n\n` +
            `**Что выбрать для плиты фундамента?**\n` +
            `Для стандартного дома до 2 этажей М300 — отличный и надежный выбор. Если же дом тяжелый (кирпич/блоки), грунты влажные или проект требует повышенной прочности, лучше выбрать М350.`,
          products: Catalog.items.filter(x => x.name.includes('М300') || x.name.includes('М350')).slice(0, 3)
        };
      }
      if (q.includes('зимн') || q.includes('мороз') || q.includes('пмд') || q.includes('зиме')) {
        return {
          text: `**Бетон для зимней заливки (в мороз):**\n\n` +
            `При заливке при отрицательных температурах (от 0°С до -15°С) обязательно используют составы со специальными **противоморозными добавками (ПМД)**.\n` +
            `- ПМД предотвращает замерзание воды в бетонной смеси до начала её схватывания, сохраняя набор прочности.\n` +
            `- В нашем каталоге представлены бетоны с ПМД под разные температурные режимы:\n` +
            `  * **с ПМД-5** — для заливки при температуре до -5°С;\n` +
            `  * **с ПМД-10** — для заливки до -10°С;\n` +
            `  * **с ПМД-15** — для заливки до -15°С.\n\n` +
            `*Обратите внимание:* зимний бетон требует обязательного укрытия и прогрева конструкции на объекте в первые дни после заливки.`,
          products: Catalog.items.filter(x => x.name.includes('ПМД')).slice(0, 3)
        };
      }
      if (q.includes('f') && q.includes('w')) {
        return {
          text: `**Что означают характеристики F и W у бетона:**\n\n` +
            `- **F (Морозостойкость)** показывает число циклов замораживания и оттаивания, которое бетон выдерживает без потери прочности и разрушения. Например, **F150** означает, что конструкция рассчитана минимум на 150 полных зимних циклов в нашем климате.\n` +
            `- **W (Водонепроницаемость)** — это сопротивление давлению воды. Варьируется от W2 до W20. Чем выше показатель (например, **W6** или **W8**), тем меньше влаги впитывает бетон. Высокий показатель W критически важен для фундаментов во влажных грунтах, цоколей и гидротехнических сооружений, так как защищает арматуру от коррозии.`,
          products: Catalog.items.filter(x => x.name.includes('W6') || x.name.includes('W8')).slice(0, 3)
        };
      }
      if (q.includes('отмостк') || q.includes('дорож')) {
        return {
          text: `**Какая марка бетона нужна для отмостки и дорожек:**\n\n` +
            `- **М150 (В12.5)** — минимально допустимый вариант для отмостки вокруг дома и пешеходных садовых дорожек без автомобильной нагрузки.\n` +
            `- **М200 (В15)** — **оптимальный и самый долговечный выбор** для отмосток, отсыпок и площадок под стоянку легкового автомобиля. Он отлично переносит перепады температур и истирание при правильном водоотведении.\n\n` +
            `Для наружных конструкций (таких как дорожки и отмостка) крайне рекомендуется укладывать бетон с показателем морозостойкости не ниже **F150** и водонепроницаемости от **W4**, а также предусматривать уклоны для стока воды.`,
          products: Catalog.items.filter(x => x.name.includes('М200') && !x.name.includes('ПМД')).slice(0, 3)
        };
      }
      return {
        text: `**Информационная справка по выбору марки бетона:**\n\n` +
          `- **М100–М150** — подготовительные работы, отмостки, дорожки.\n` +
          `- **М200–М250** — стяжки пола, фундаменты под легкие хозпостройки, заборы.\n` +
          `- **М300–М350** — фундаменты коттеджей (ленточные, плитные), монолитные перекрытия, стены.\n` +
          `- **М400 и выше** — промышленные полы, ригели, колонны, мостовые конструкции.\n\n` +
          `Подскажите, какую конструкцию вы планируете залить? Я подберу точную позицию и рассчитаю примерный объем.`,
        products: []
      };
    }

    function getChatReply(text) {
      const q = norm(text);
      if (q.includes('привет') || q.includes('здравствуй') || q.includes('добрый день') || q.includes('добрый вечер') || q.includes('салют') || q.includes('хелло') || q.includes('хаю') || q.includes('ку-ку')) {
        return {
          text: 'Здравствуйте! На связи AI-консультант «Бето+». Я готов ответить на ваши вопросы, помочь подобрать бетон, раствор, песок, щебень или арматуру под вашу задачу, рассчитать объём и стоимость.\n\nРасскажите, какой объект или конструкцию вы планируете заливать?',
          products: [],
          cta: false
        };
      }
      if (q.includes('как дела') || q.includes('как работаешь')) {
        return {
          text: 'Спасибо, всё отлично! Работаю круглосуточно и готов помочь с расчётами. Подскажите, какой строительный проект вы сейчас планируете? Я помогу подобрать материалы и рассчитать объём.',
          products: [],
          cta: false
        };
      }
      if (q.includes('кто ты') || q.includes('что ты умеешь') || q.includes('что делаешь') || q.includes('как зовут')) {
        return {
          text: 'Я умный AI-консультант компании «Бето+».\n\n**Что я умею:**\n- Подбирать оптимальные марки бетона, раствора, песка или щебня под вашу задачу (фундамент, стяжка, отмостка, перекрытия);\n- Рассчитывать необходимый объём материалов с учётом технологического запаса;\n- Ориентировать по стоимости позиций из нашего реального каталога.\n\nРасскажите, какая перед вами стоит задача, и мы начнём!',
          products: [],
          cta: false
        };
      }
      if (q.includes('спасибо') || q.includes('благодарю') || q.includes('отлично') || q.includes('хорошо') || q.includes('ок') || q.includes('ясно') || q.includes('понятно')) {
        return {
          text: 'Всегда рад помочь! Обращайтесь, если понадобится точный расчёт объёма бетона, раствора или других материалов. Когда будете готовы продолжить или оформить заявку — просто напишите параметры вашего объекта.',
          products: [],
          cta: false
        };
      }
      return {
        text: 'Здравствуйте! Я на связи и готов помочь. Напишите, какую строительную задачу вы планируете — например, «нужен бетон для ленточного фундамента» или «какой песок взять для стяжки пола», и я подберу нужный материал из каталога и рассчитаю объём.',
        products: [],
        cta: false
      };
    }

    function reply(text, ctxOverride) {
      const ctx = ctxOverride || Object.assign({ text }, Intent.detect(text));
      const nums = Intent.numbers(text);

      // ЧАТ / РАЗГОВОРНЫЙ ИНТЕНТ (приветствия, смолл-толк)
      if (ctx.primary === 'chat') {
        const chatRep = getChatReply(text);
        return {
          role: 'assistant',
          text: chatRep.text,
          products: chatRep.products,
          cta: chatRep.cta
        };
      }

      // ИНФОРМАЦИОННЫЙ ИНТЕНТ (ответы на частые вопросы по технологии)
      if (ctx.primary === 'info') {
        const info = getInfoReply(text);
        return {
          role: 'assistant',
          text: info.text,
          products: info.products,
          cta: true
        };
      }

      const hasParams = ReplyMode.hasEnoughParams(text, ctx);

      // Честная проверка: запрошена конкретная марка бетона, которой нет в каталоге
      if (ctx.mark && !['sand', 'armature', 'rastvor'].includes(ctx.primary)) {
        const marks = Catalog.concreteMarks;
        if (marks.length && !marks.includes(ctx.mark)) {
          const nearest = marks.reduce(
            (best, m) => (Math.abs(m - ctx.mark) < Math.abs(best - ctx.mark) ? m : best),
            marks[0]
          );
          const altCtx = Object.assign({}, ctx, { mark: nearest, text: 'бетон М' + nearest });
          const alt = Retrieval.find(altCtx);
          return {
            role: 'assistant',
            text:
              `Марки «М${ctx.mark}» в нашем каталоге нет. ` +
              `Доступны марки бетона от М${marks[0]} до М${marks[marks.length - 1]}. ` +
              `Подскажите задачу — и я подберу подходящую марку. Ближайшая доступная — М${nearest}:`,
            products: alt.slice(0, 3),
            note: 'Не придумываю товары: показываю только реальные позиции каталога.',
            cta: true,
          };
        }
      }

      // Подобрать товары
      const items = Retrieval.find(ctx);

      // Если задача ясна, но параметров мало — сначала уточняем (как менеджер)
      const needsParams =
        ['foundation', 'screed', 'blind', 'monolith', 'volume'].includes(ctx.primary) && !hasParams;

      if (needsParams) {
        return {
          role: 'assistant',
          text: ask(ctx),
          products: [],
          cta: false,
        };
      }

      const rec = recommendText(ctx, items);
      const volume = tryVolume(ctx, nums);
      let tail = '';
      if (volume) {
        const p = rec.products[0];
        const cost = p && p.price ? ` Ориентировочная стоимость материала: ~${fmt(volume.vol * p.price)} ₽ (без доставки).` : '';
        tail =
          `\n\nОриентировочный объём: ~${volume.vol.toFixed(2).replace(/\.00$/, '')} м³ ` +
          `(${volume.how}, +5% запас).${cost} Это предварительный расчёт — точный объём подтвердит менеджер.`;
      } else if (['foundation', 'screed', 'blind', 'volume', 'monolith'].includes(ctx.primary)) {
        tail = '\n\nДайте размеры (например 6×8×0,4 м или 100 м² × 8 см) — посчитаю объём.';
      }

      return {
        role: 'assistant',
        text: rec.text + tail,
        products: rec.products,
        reason: rec.reason,
        cta: rec.cta,
      };
    }

    return { reply, ask, tryVolume };
  })();

  /* =======================================================================
     6. LLM-КОННЕКТОР — вызов сервер-прокси (Gemini 2.5 Flash)
     ======================================================================= */
  const LLM = (function () {
    // Компактный каталог для модели: только найденные кандидаты
    function packCandidates(items) {
      return items.map((p) => ({
        name: p.name,
        category: p.catName,
        specs: p.specs,
        price: p.price,
        unit: p.unit,
        about: (p.use || '').slice(0, 220),
      }));
    }

    async function chat(history, ctx, candidates) {
      const payload = {
        messages: history.slice(-CONFIG.maxHistory).map((m) => ({ role: m.role, content: m.text })),
        catalog: packCandidates(candidates),
        meta: { intent: ctx.primary, count: Catalog.count },
      };
      const res = await fetch(CONFIG.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('proxy ' + res.status);
      const data = await res.json();
      return data.reply || data.text || '';
    }

    return { chat, packCandidates };
  })();

  /* =======================================================================
     7. UI — рендеринг чата, карточек товара, сценариев
     ======================================================================= */
  const UI = (function () {
    let els = {};
    let history = [];

    // История только в памяти: при обновлении страницы диалог начинается заново
    function resetSession() {
      history = [];
      try {
        localStorage.removeItem('beto-ai-history-v1');
      } catch (e) {}
    }

    function productCardHTML(p) {
      const href = p.slug ? `p/${p.slug}.html` : 'catalog.html';
      const price =
        p.price != null
          ? `<span class="aic-prod__price">${fmt(p.price)}&nbsp;₽ <small>/ ${esc(p.unit)}</small></span>`
          : '<span class="aic-prod__price aic-prod__price--none">По запросу</span>';
      const specs = (p.specs || []).map((s) => `<span>${esc(s)}</span>`).join('');
      return `<article class="aic-prod">
        <div class="aic-prod__head">
          <a class="aic-prod__name" href="${href}">${esc(p.name)}</a>
          ${price}
        </div>
        <div class="aic-prod__specs">${specs}</div>
        <div class="aic-prod__actions">
          <a class="btn btn--sm btn--ghost" href="${href}">Подробнее</a>
          <button type="button" class="btn btn--sm" data-order="${esc(p.name)}" data-order-extra="Подобрано AI-консультантом на сайте.">Заказать</button>
        </div>
      </article>`;
    }

    function parseMarkdown(text) {
      if (!text) return '';
      // Сначала экранируем HTML для безопасности
      let html = esc(text);

      // Заменяем жирный текст **текст** -> <strong>текст</strong>
      html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

      // Заменяем курсив *текст* -> <em>текст</em>
      html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

      // Обработка списков
      const lines = html.split('\n');
      let inList = false;
      let inOrderList = false;
      const processedLines = [];

      for (let i = 0; i < lines.length; i++) {
        let line = lines[i].trim();

        // Проверяем ненумерованный список
        if (line.startsWith('- ') || line.startsWith('* ')) {
          if (inOrderList) {
            processedLines.push('</ol>');
            inOrderList = false;
          }
          if (!inList) {
            processedLines.push('<ul class="aic-list">');
            inList = true;
          }
          processedLines.push('<li>' + line.slice(2).trim() + '</li>');
        }
        // Проверяем нумерованный список
        else if (/^\d+\.\s+/.test(line)) {
          if (inList) {
            processedLines.push('</ul>');
            inList = false;
          }
          if (!inOrderList) {
            processedLines.push('<ol class="aic-list">');
            inOrderList = true;
          }
          const itemText = line.replace(/^\d+\.\s+/, '').trim();
          processedLines.push('<li>' + itemText + '</li>');
        }
        // Обычная строка
        else {
          if (inList) {
            processedLines.push('</ul>');
            inList = false;
          }
          if (inOrderList) {
            processedLines.push('</ol>');
            inOrderList = false;
          }
          processedLines.push(lines[i]);
        }
      }

      if (inList) processedLines.push('</ul>');
      if (inOrderList) processedLines.push('</ol>');

      return processedLines.join('\n').replace(/\n/g, '<br>');
    }

    function msgHTML(m) {
      if (m.role === 'user') {
        return `<div class="aic-msg aic-msg--user"><div class="aic-bubble">${esc(m.text)}</div></div>`;
      }
      const textHTML = parseMarkdown(m.text);
      const products =
        m.products && m.products.length
          ? `<div class="aic-prods">${m.products.map(productCardHTML).join('')}</div>`
          : '';
      const note = m.note ? `<p class="aic-note">${esc(m.note)}</p>` : '';
      const cta = m.cta
        ? `<div class="aic-cta-row">
             <button type="button" class="btn btn--sm" data-order="" data-order-extra="Подбор через AI-консультанта.">Оформить заявку</button>
             <a class="btn btn--sm btn--ghost" href="catalog.html">Открыть каталог</a>
           </div>`
        : '';
      return `<div class="aic-msg aic-msg--bot">
        <div class="aic-avatar" aria-hidden="true">Б+</div>
        <div class="aic-bubble">${textHTML}${note}${products}${cta}</div>
      </div>`;
    }

    function render() {
      els.thread.innerHTML = history.map(msgHTML).join('');
      els.thread.scrollTop = els.thread.scrollHeight;
    }

    function typing(on) {
      let t = els.thread.querySelector('.aic-typing');
      if (on) {
        if (t) return;
        t = document.createElement('div');
        t.className = 'aic-msg aic-msg--bot aic-typing';
        t.innerHTML =
          '<div class="aic-avatar" aria-hidden="true">Б+</div><div class="aic-bubble"><span class="aic-dots"><i></i><i></i><i></i></span></div>';
        els.thread.appendChild(t);
        els.thread.scrollTop = els.thread.scrollHeight;
      } else if (t) {
        t.remove();
      }
    }

    function pushUser(text) {
      history.push({ role: 'user', text });
      render();
    }
    function pushBot(msg) {
      history.push(Object.assign({ role: 'assistant' }, msg));
      render();
    }

    async function handle(text) {
      text = (text || '').trim();
      if (!text) return;
      pushUser(text);
      typing(true);

      const ctx = Object.assign({ text }, Intent.detect(text));
      const candidates = Retrieval.find(ctx);

      // Попытка через LLM (если настроен прокси)
      if (CONFIG.endpoint) {
        try {
          const reply = await LLM.chat(
            history.filter((m) => m.role === 'user' || m.role === 'assistant'),
            ctx,
            candidates
          );
          typing(false);
          if (reply) {
            const showProducts = ReplyMode.shouldShowProducts(reply, text, ctx);
            pushBot({
              text: reply,
              products: showProducts ? candidates.slice(0, 3) : [],
              cta: showProducts,
            });
            return;
          }
        } catch (e) {
          // молча падаем во встроенный движок
          if (window.console) console.warn('[BetoAI] LLM недоступен, офлайн-движок:', e.message);
        }
      }

      // Встроенный детерминированный движок
      // небольшая задержка для естественности
      await new Promise((r) => setTimeout(r, 280));
      typing(false);
      pushBot(Engine.reply(text, ctx));
    }

    function greet() {
      pushBot({
        text:
          'Здравствуйте! Я AI-консультант «Бето+». Помогу подобрать марку бетона, ' +
          'щебень, песок или раствор под вашу задачу, рассчитать объём и оформить заявку.\n\n' +
          'Расскажите, что планируете — например: «бетон для ленточного фундамента дома 8×10».',
        cta: false,
      });
    }

    function clear() {
      resetSession();
      els.thread.innerHTML = '';
      greet();
    }

    function init() {
      els.thread = document.querySelector('[data-aic-thread]');
      els.form = document.querySelector('[data-aic-form]');
      els.input = document.querySelector('[data-aic-input]');
      if (!els.thread || !els.form || !els.input) return;

      const mobileMq = window.matchMedia('(max-width: 980px)');

      function inputMinHeight() {
        return mobileMq.matches ? 52 : 48;
      }

      // статус провайдера
      const status = document.querySelector('[data-aic-status]');
      if (status) {
        status.textContent = CONFIG.endpoint ? 'на базе ИИ + каталог' : 'подбор по каталогу';
      }

      resetSession();
      greet();

      els.form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = els.input.value;
        els.input.value = '';
        autoGrow();
        handle(v);
      });

      // Enter — отправка, Shift+Enter — перенос
      els.input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          els.form.requestSubmit();
        }
      });
      els.input.addEventListener('input', function () {
        autoGrow();
      });

      function autoGrow() {
        const minH = inputMinHeight();
        els.input.style.height = 'auto';
        els.input.style.height = Math.max(minH, Math.min(els.input.scrollHeight, 160)) + 'px';
      }

      // Быстрые сценарии и популярные вопросы
      document.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-aic-prompt]');
        if (chip) {
          e.preventDefault();
          const p = chip.getAttribute('data-aic-prompt');
          els.input.value = '';
          handle(p);
          els.thread.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        if (e.target.closest('[data-aic-clear]')) {
          e.preventDefault();
          clear();
        }
      });
    }

    return { init, clear };
  })();

  /* ----------------------------- Публичный API ----------------------------- */
  window.BetoAI = {
    config: CONFIG,
    catalog: Catalog,
    retrieval: Retrieval,
    engine: Engine,
    setEndpoint(url) {
      CONFIG.endpoint = url || '';
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', UI.init);
  } else {
    UI.init();
  }
})();
