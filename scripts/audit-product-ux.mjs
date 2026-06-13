#!/usr/bin/env node
/**
 * UX-аудит всех посадочных: как пользователь (HTTP, mobile + desktop).
 * node scripts/audit-product-ux.mjs [baseUrl]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium, devices } from 'playwright';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv.find((a) => a.startsWith('http')) || 'http://localhost:8765';
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'p/manifest.json'), 'utf8'));
const slugs = manifest.slugs;
const issues = [];
const concurrency = 10;

async function auditPage(page, slug, viewport) {
  const url = `${base}/p/${slug}.html`;
  const problems = [];
  const consoleErrors = [];
  const onConsole = (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 120));
  };
  page.on('console', onConsole);

  let res;
  try {
    res = await page.goto(url, { waitUntil: 'load', timeout: 20000 });
  } catch (e) {
    return [`nav-error: ${e.message.slice(0, 80)}`];
  }
  if (!res || res.status() >= 400) problems.push(`http-${res?.status() || 'fail'}`);

  await page.waitForTimeout(2500);

  const data = await page.evaluate(() => {
    const out = { problems: [], info: {} };
    const slug = document.getElementById('main')?.dataset?.productSlug;
    const h1 = document.querySelector('h1')?.textContent?.trim() || '';
    const lead = document.querySelector('[data-lp-lead]')?.textContent?.trim() || '';
    const tbody = document.querySelector('[data-lp-section-table] tbody');
    const reviews = document.querySelectorAll('[data-yandex-reviews] .review').length;
    const map = document.getElementById('yandexMap');
    const mapHasContent = map && (map.querySelector('iframe') || map.children.length > 0);
    const prices = [...document.querySelectorAll('[data-lp-price]')].map((el) => el.textContent.trim());
    const brokenImg = [...document.querySelectorAll('.lp-hero__photo img')].some(
      (img) => !img.complete || img.naturalWidth === 0
    );
    const tableLinks = [...document.querySelectorAll('[data-lp-section-table] a')];
    const badLinks = tableLinks.filter((a) => {
      const h = a.getAttribute('href') || '';
      return h.includes('..') || h.startsWith('http') || !h.endsWith('.html');
    });
    const accent = document.querySelector('[data-lp-section-table] tr.tr--accent');
    const seo = document.querySelector('[data-lp-seo-text]')?.textContent?.trim() || '';
    const orderBtn = document.querySelector('[data-order]');
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;
    const kicker = document.querySelector('[data-lp-kicker-text]')?.textContent?.trim() || '';
    const specs = document.querySelector('[data-lp-specs]')?.textContent?.trim() || '';

    if (!slug) out.problems.push('no-product-slug');
    if (!h1) out.problems.push('empty-h1');
    if (!lead) out.problems.push('empty-lead');
    if (lead.includes('…')) out.problems.push('truncated-lead');
    if (!tbody?.children.length) out.problems.push('empty-table');
    if (!accent) out.problems.push('no-accent-row');
    if (prices.some((p) => !p || p === '—')) out.problems.push('empty-price');
    if (reviews < 1) out.problems.push('reviews-not-loaded');
    if (!map) out.problems.push('missing-map');
    else if (!mapHasContent) out.problems.push('map-empty');
    if (brokenImg) out.problems.push('broken-hero-image');
    if (badLinks.length) out.problems.push(`bad-table-links-${badLinks.length}`);
    if (seo.length < 50) out.problems.push('short-seo');
    if (!orderBtn) out.problems.push('no-order-btn');
    if (overflow) out.problems.push('horizontal-overflow');
    if (kicker.length > 80) out.problems.push('long-kicker');
    if (!specs) out.problems.push('empty-specs');

    const hero = document.querySelector('.lp-hero__grid');
    if (hero && hero.getBoundingClientRect().height < 100) out.problems.push('collapsed-hero');

    out.info = { leadLen: lead.length, reviews, mapOk: !!mapHasContent, tableLinks: tableLinks.length };
    return out;
  });

  page.off('console', onConsole);
  problems.push(...data.problems);
  if (consoleErrors.length) problems.push(`console-errors-${consoleErrors.length}`);

  if (problems.length) {
    issues.push({ slug, viewport, problems, ...data.info, consoleErrors: consoleErrors.slice(0, 2) });
  }
  return problems;
}

const browser = await chromium.launch({ headless: true });

for (const [label, ctxOpts] of [
  ['mobile', devices['iPhone 13']],
  ['desktop', { viewport: { width: 1280, height: 800 } }],
]) {
  const ctx = await browser.newContext(ctxOpts);
  let idx = 0;
  let done = 0;
  async function worker() {
    const page = await ctx.newPage();
    while (idx < slugs.length) {
      const i = idx++;
      await auditPage(page, slugs[i], label);
      done++;
      if (done % 50 === 0) process.stderr.write(`${label}: ${done}/${slugs.length}\n`);
    }
    await page.close();
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  await ctx.close();
}

await browser.close();

const counts = {};
for (const i of issues) for (const p of i.problems) counts[p] = (counts[p] || 0) + 1;

console.log(`UX audit: ${slugs.length} pages × 2 viewports @ ${base}`);
console.log(`Issues: ${issues.length} page-viewport pairs`);
console.log('By type:', JSON.stringify(counts, null, 2));

const uniqueSlugs = [...new Set(issues.map((i) => i.slug))];
if (uniqueSlugs.length) {
  console.log('\nAffected slugs:', uniqueSlugs.length);
  console.log(JSON.stringify(issues.slice(0, 25), null, 2));
}

process.exit(issues.length ? 1 : 0);
