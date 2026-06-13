#!/usr/bin/env node
/** Smoke-test local static server — only URLs the site actually links to */
const base = process.argv[2] || 'http://127.0.0.1:8765';

const must200 = [
  '/',
  '/index.html',
  '/index',
  '/catalog.html',
  '/catalog',
  '/articles/index.html',
  '/articles/',
  '/articles',
  '/articles/chto-takoe-klass-betona.html',
  '/p/beton-tovarnyy-b25-m350.html',
  '/arenda-tehniki.html',
  '/o-kompanii.html',
  '/assets/css/styles.css',
];

let failed = 0;

for (const path of must200) {
  const res = await fetch(base + path, { redirect: 'follow' });
  const ok = res.status === 200;
  if (!ok) failed++;
  console.log(`${ok ? 'OK' : 'FAIL'} ${res.status} ${path}`);
}

const articlesHtml = await (await fetch(`${base}/articles/index.html`)).text();
const hasCards = articlesHtml.includes('articles-card__link');
const cardHref = articlesHtml.match(/href="(\/articles\/chto-takoe-klass-betona\.html)"/)?.[1];
console.log(`${hasCards ? 'OK' : 'FAIL'} articles index has cards`);
if (!hasCards) failed++;

if (cardHref) {
  const art = await fetch(base + cardHref, { redirect: 'follow' });
  const artHtml = await art.text();
  const ok = art.status === 200 && artHtml.includes('<h1');
  console.log(`${ok ? 'OK' : 'FAIL'} article opens via card (${cardHref})`);
  if (!ok) failed++;
} else {
  console.log('FAIL card href missing');
  failed++;
}

const homeHtml = await (await fetch(`${base}/index.html`)).text();
const navOk = homeHtml.includes('href="/articles/index.html"');
console.log(`${navOk ? 'OK' : 'FAIL'} home nav → /articles/index.html`);
if (!navOk) failed++;

// articles/ must NOT be a directory listing
const articlesDir = await (await fetch(`${base}/articles/`)).text();
const listing = articlesDir.includes('Index of');
console.log(`${listing ? 'FAIL' : 'OK'} /articles/ is not a file listing`);
if (listing) failed++;

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
