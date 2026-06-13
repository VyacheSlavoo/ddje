#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'assets/data/articles.json');
const outDir = path.join(root, 'articles');
const tplIndex = path.join(root, 'assets/templates/articles-index.html');
const tplArticle = path.join(root, 'assets/templates/article.html');
const IMAGE_VERSION = '20260608a';

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(s, max = 160) {
  const t = String(s || '').trim();
  if (t.length <= max) return t;
  return t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
}

function toIso(dateRu) {
  const [d, m, y] = String(dateRu || '').split('.').map(Number);
  if (!y) return '';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function fileSlug(raw) {
  return String(raw || '').replace(/_/g, '-');
}

const TOPICS = [
  {
    id: 'aggregate',
    label: 'Песок и щебень',
    keywords: ['песок', 'щеб', 'грав', 'неруд', 'дренаж'],
  },
  {
    id: 'foundation',
    label: 'Фундамент и заливка',
    keywords: ['фундамент', 'залив', 'опалуб', 'стяж', 'отмост', 'плита', 'лента', 'крыльц'],
  },
  {
    id: 'care',
    label: 'Уход и ремонт',
    keywords: ['уход', 'ремонт', 'трещ', 'защит', 'утепл', 'плесен', 'разруш', 'корроз', 'покрас'],
  },
  {
    id: 'delivery',
    label: 'Доставка и приемка',
    keywords: ['достав', 'миксер', 'приемк', 'подач', 'транспорт', 'кубатур', 'обман'],
  },
  {
    id: 'concrete',
    label: 'Бетон',
    keywords: ['бетон', 'раствор', 'марка', 'класс', 'прочность', 'пластичность', 'подвижность', 'фибра', 'керамзит', 'цемент'],
  },
];

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function articleText(a) {
  return `${a.title || ''} ${a.excerpt || ''} ${stripHtml(a.bodyHtml)}`.toLowerCase();
}

function topicFor(a) {
  const text = articleText(a);
  const concrete = TOPICS.find((topic) => topic.id === 'concrete');
  let best = null;
  let bestScore = 0;
  for (const topic of TOPICS) {
    if (topic.id === 'concrete') continue;
    const score = topic.keywords.reduce((sum, kw) => sum + (text.includes(kw) ? 1 : 0), 0);
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }
  return best || concrete;
}

function readingTime(a) {
  const words = stripHtml(a.bodyHtml).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

function topicFiltersHtml(articles) {
  const counts = new Map(TOPICS.map((topic) => [topic.id, 0]));
  for (const a of articles) counts.set(topicFor(a).id, (counts.get(topicFor(a).id) || 0) + 1);
  const buttons = [
    `<button class="articles-filter is-active" type="button" data-topic="all" aria-pressed="true">Все <span>${articles.length}</span></button>`,
    ...TOPICS.map((topic) => {
      const count = counts.get(topic.id) || 0;
      return `<button class="articles-filter" type="button" data-topic="${topic.id}" aria-pressed="false">${esc(topic.label)} <span>${count}</span></button>`;
    }),
  ];
  return buttons.join('\n');
}

function imageHtml(a, className, width = 400, height = 250) {
  return a.thumb
    ? `<img class="${className}" src="../${a.thumb}?v=${IMAGE_VERSION}" alt="${esc(a.title)}" width="${width}" height="${height}" loading="lazy" decoding="async">`
    : `<div class="${className} articles-card__ph" aria-hidden="true"></div>`;
}

function versionBodyImages(html) {
  return String(html || '').replace(/(<img\b[^>]*\bsrc=["'])([^"']+)(["'][^>]*>)/gi, (m, before, src, after) => {
    if (/^(https?:|data:)/i.test(src) || src.includes('?v=')) return m;
    return `${before}${src}?v=${IMAGE_VERSION}${after}`;
  });
}

function cardHtml(a, opts = {}) {
  const href = `${fileSlug(a.slug)}.html`;
  const topic = topicFor(a);
  const img = imageHtml(a, 'articles-card__img');
  const search = `${a.title || ''} ${a.excerpt || ''} ${topic.label}`.toLowerCase();
  return `<article class="articles-card${opts.featured ? ' articles-card--featured' : ''}" data-topic="${topic.id}" data-search="${esc(search)}">
  <a class="articles-card__link" href="${esc(href)}">
    ${img}
    <div class="articles-card__body">
      <div class="articles-card__meta">
        <time class="articles-card__date" datetime="${esc(toIso(a.date))}">${esc(a.date)}</time>
        <span class="articles-card__topic">${esc(topic.label)}</span>
      </div>
      <h2 class="articles-card__title">${esc(a.title)}</h2>
      <p class="articles-card__excerpt">${esc(truncate(a.excerpt, 150))}</p>
      <span class="articles-card__more">Читать статью</span>
    </div>
  </a>
</article>`;
}

function featuredHtml(a) {
  const topic = topicFor(a);
  const href = `${fileSlug(a.slug)}.html`;
  return `<article class="articles-featured">
  <a class="articles-featured__link" href="${esc(href)}">
    <div class="articles-featured__media">${imageHtml(a, 'articles-featured__img', 720, 450)}</div>
    <div class="articles-featured__body">
      <span class="articles-featured__kicker">${esc(topic.label)} · ${readingTime(a)} мин чтения</span>
      <h2>${esc(a.title)}</h2>
      <p>${esc(truncate(a.excerpt, 210))}</p>
      <span class="btn btn--ghost">Открыть материал</span>
    </div>
  </a>
</article>`;
}

function relatedHtml(current, all) {
  const currentTopic = topicFor(current).id;
  const sameTopic = all.filter((a) => a !== current && topicFor(a).id === currentTopic);
  const fallback = all.filter((a) => a !== current && topicFor(a).id !== currentTopic);
  const items = [...sameTopic, ...fallback].slice(0, 3);
  if (!items.length) return '';
  const cards = items.map((a) => {
    const topic = topicFor(a);
    const href = `${fileSlug(a.slug)}.html`;
    return `<a class="article-related__card" href="${esc(href)}">
      ${imageHtml(a, 'article-related__img', 320, 200)}
      <span>${esc(topic.label)}</span>
      <strong>${esc(a.title)}</strong>
    </a>`;
  }).join('\n');
  return `<section class="article-related" aria-labelledby="related-title">
    <div class="section-rule"></div>
    <h2 id="related-title">Похожие материалы</h2>
    <div class="article-related__grid">${cards}</div>
  </section>`;
}

function buildIndex(articles, template) {
  const cards = articles.map((a, index) => cardHtml(a, { featured: index === 0 })).join('\n');
  return template
    .replace(/\{\{TITLE\}\}/g, esc('Статьи о бетоне и материалах | Бето+'))
    .replace(/\{\{DESCRIPTION\}\}/g, esc('Полезные статьи о бетоне, растворах, песке и щебне — выбор марки, доставка, укладка. Бето+, Москва и МО.'))
    .replace(/\{\{ARTICLE_COUNT\}\}/g, String(articles.length))
    .replace(/\{\{TOPIC_COUNT\}\}/g, String(TOPICS.length))
    .replace(/\{\{FEATURED_ARTICLE\}\}/g, featuredHtml(articles[0]))
    .replace(/\{\{ARTICLE_FILTERS\}\}/g, topicFiltersHtml(articles))
    .replace(/\{\{ARTICLE_CARDS\}\}/g, cards);
}

function buildArticle(a, template, articles) {
  const slug = fileSlug(a.slug);
  const canonical = `/articles/${slug}.html`;
  const desc = truncate(a.excerpt || a.title, 160);
  const ogImage = a.thumb
    ? `<meta property="og:image" content="/${a.thumb}">`
    : '';
  const json = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    datePublished: toIso(a.date),
    description: desc,
    author: { '@type': 'Organization', name: 'Бето+' },
    publisher: { '@type': 'Organization', name: 'Бето+' },
    mainEntityOfPage: canonical,
  });
  const lead = a.excerpt
    ? `<p class="lead article-page__lead">${esc(a.excerpt)}</p>`
    : '';

  return template
    .replace(/\{\{TITLE\}\}/g, esc(`${a.title} | Бето+`))
    .replace(/\{\{DESCRIPTION\}\}/g, esc(desc))
    .replace(/\{\{CANONICAL\}\}/g, canonical)
    .replace(/\{\{OG_TITLE\}\}/g, esc(a.title))
    .replace(/\{\{OG_IMAGE\}\}/g, ogImage)
    .replace(/\{\{JSON_ARTICLE\}\}/g, json)
    .replace(/\{\{CRUMB\}\}/g, esc(truncate(a.title, 48)))
    .replace(/\{\{DATE\}\}/g, esc(a.date))
    .replace(/\{\{DATE_ISO\}\}/g, esc(toIso(a.date)))
    .replace(/\{\{READING_TIME\}\}/g, String(readingTime(a)))
    .replace(/\{\{HEADLINE\}\}/g, esc(a.title))
    .replace(/\{\{LEAD_BLOCK\}\}/g, lead)
    .replace(/\{\{BODY\}\}/g, versionBodyImages(a.bodyHtml))
    .replace(/\{\{RELATED_ARTICLES\}\}/g, relatedHtml(a, articles));
}

function main() {
  if (!fs.existsSync(dataPath)) {
    console.error('Missing', dataPath, '— run: node scripts/fetch-articles.mjs');
    process.exit(1);
  }
  const { articles } = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const indexTpl = fs.readFileSync(tplIndex, 'utf8');
  const articleTpl = fs.readFileSync(tplArticle, 'utf8');
  fs.mkdirSync(outDir, { recursive: true });

  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith('.html')) fs.unlinkSync(path.join(outDir, f));
  }

  fs.writeFileSync(path.join(outDir, 'index.html'), buildIndex(articles, indexTpl));
  const slugs = [];
  for (const a of articles) {
    const slug = fileSlug(a.slug);
    slugs.push(slug);
    fs.writeFileSync(path.join(outDir, `${slug}.html`), buildArticle(a, articleTpl, articles));
  }
  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify({ count: slugs.length, slugs }, null, 2)
  );
  console.log(`OK: ${slugs.length} articles → articles/`);
}

main();
