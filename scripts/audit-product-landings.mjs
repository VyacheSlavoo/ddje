#!/usr/bin/env node
/**
 * Проверка всех p/*.html после загрузки JS (desktop + mobile).
 * node scripts/audit-product-landings.mjs [baseUrl]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium, devices } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const useFile = process.argv.includes('--file') || !process.argv[2];
const base = process.argv.find((a) => a.startsWith('http')) || 'http://localhost:8765';
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'p/manifest.json'), 'utf8'));
const slugs = manifest.slugs;

function pageUrl(slug) {
  if (useFile) return `file://${path.join(root, 'p', `${slug}.html`)}`;
  return `${base}/p/${slug}.html`;
}

async function auditPage(page, slug, viewportLabel) {
  const url = pageUrl(slug);
  const res = await page.goto(url, { waitUntil: 'load', timeout: 15000 });
  if (!useFile && (!res || res.status() >= 400)) return [`http-${res?.status() || 'fail'}`];
  await page.waitForSelector('[data-yandex-reviews]', { timeout: 5000 }).catch(() => {});

  return page.evaluate((isMobile) => {
    const problems = [];
    const tbody = document.querySelector('[data-lp-section-table] tbody');
    if (!tbody || !tbody.children.length) problems.push('empty-table');
    const h1 = document.querySelector('h1');
    if (!h1 || !h1.textContent.trim()) problems.push('empty-h1');
    document.querySelectorAll('[data-lp-price]').forEach((el, i) => {
      const t = el.textContent.trim();
      if (!t || t === '—') problems.push(`empty-price-${i}`);
    });
    const seo = document.querySelector('[data-lp-seo-text]');
    if (!seo || seo.textContent.trim().length < 30) problems.push('short-seo');
    const img = document.querySelector('.lp-hero__photo img');
    if (img && (!img.complete || img.naturalWidth === 0)) problems.push('broken-image');
    const specs = document.querySelector('[data-lp-specs]');
    if (specs && !specs.textContent.trim()) problems.push('empty-specs');
    const reviews = document.querySelector('[data-yandex-reviews]');
    if (!reviews) problems.push('missing-reviews');
    document.querySelectorAll('.lp-section').forEach((sec, i) => {
      if (sec.getBoundingClientRect().height < 48) problems.push(`collapsed-section-${i}`);
    });
    const hero = document.querySelector('.lp-hero__grid');
    if (hero && hero.getBoundingClientRect().height < 120) problems.push('collapsed-hero');
    if (isMobile && document.documentElement.scrollWidth > document.documentElement.clientWidth + 2) {
      problems.push('horizontal-overflow');
    }
    return problems;
  }, viewportLabel === 'mobile');
}

const browser = await chromium.launch({ headless: true });
const issues = [];
const concurrency = 8;

async function runViewport(label, contextOptions) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.route('**/*', (route) => {
    const t = route.request().resourceType();
    if (t === 'font' || t === 'media') route.abort();
    else route.continue();
  });
  let idx = 0;
  let done = 0;
  async function worker() {
    const page = await ctx.newPage();
    while (idx < slugs.length) {
      const i = idx++;
      const slug = slugs[i];
      try {
        const problems = await auditPage(page, slug, label);
        if (problems.length) issues.push({ slug, viewport: label, problems });
      } catch (e) {
        issues.push({ slug, viewport: label, problems: [`error: ${e.message.slice(0, 100)}`] });
      }
      done++;
      if (done % 50 === 0) process.stderr.write(`${label}: ${done}/${slugs.length}\n`);
    }
    await page.close();
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  await ctx.close();
}

await runViewport('mobile', { ...devices['iPhone 13'] });
await runViewport('desktop', { viewport: { width: 1280, height: 800 } });

await browser.close();

const counts = {};
for (const i of issues) for (const p of i.problems) counts[p] = (counts[p] || 0) + 1;

console.log(`Checked ${slugs.length} pages × 2 viewports`);
console.log(`Issues: ${issues.length} page-viewport pairs`);
console.log('By type:', counts);
if (issues.length) {
  console.log('\nSample:');
  console.log(JSON.stringify(issues.slice(0, 20), null, 2));
  process.exit(1);
}
console.log('OK — all pages passed');
