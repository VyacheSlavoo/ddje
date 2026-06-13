#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium, devices } from 'playwright';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = [
  'index.html',
  'catalog.html',
  'beton-m200.html',
  'beton-m300.html',
  'arenda-tehniki.html',
  'o-kompanii.html',
];

async function audit(page, file, viewport) {
  await page.goto(`file://${path.join(root, file)}`, { waitUntil: 'load', timeout: 15000 });
  return page.evaluate((f) => {
    const problems = [];
    if (!document.title.trim()) problems.push('no-title');
    const main = document.getElementById('main') || document.body;
    if (main.getBoundingClientRect().height < 200) problems.push('collapsed-main');
    if (f === 'catalog.html') {
      const grid = document.querySelector('[data-catalog], .catalog, #catalog');
      const cards = document.querySelectorAll('.card, .catalog-row, [data-product]');
      if (!cards.length) problems.push('empty-catalog');
    }
    if (f.startsWith('beton-') || f === 'arenda-tehniki.html') {
      const tbody = document.querySelector('table tbody');
      if (!tbody?.children.length) problems.push('empty-table');
    }
    document.querySelectorAll('section, .lp-section').forEach((sec, i) => {
      const r = sec.getBoundingClientRect();
      if (r.height > 0 && r.height < 32 && sec.textContent.trim()) problems.push(`thin-section-${i}`);
    });
    return problems;
  }, file);
}

const browser = await chromium.launch({ headless: true });
const issues = [];
for (const label of ['mobile', 'desktop']) {
  const ctx = await browser.newContext(
    label === 'mobile' ? devices['iPhone 13'] : { viewport: { width: 1280, height: 800 } }
  );
  const page = await ctx.newPage();
  for (const file of pages) {
    if (!fs.existsSync(path.join(root, file))) {
      issues.push({ file, viewport: label, problems: ['missing'] });
      continue;
    }
    const problems = await audit(page, file, label);
    if (problems.length) issues.push({ file, viewport: label, problems });
  }
  await ctx.close();
}
await browser.close();

console.log(`Checked ${pages.length} main pages × 2 viewports`);
if (!issues.length) {
  console.log('OK — main pages passed');
  process.exit(0);
}
console.log(JSON.stringify(issues, null, 2));
process.exit(1);
