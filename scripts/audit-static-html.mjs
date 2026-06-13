#!/usr/bin/env node
/** Быстрая проверка HTML без браузера */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'p/manifest.json'), 'utf8'));
const issues = [];

function checkLanding(file, slug) {
  const html = fs.readFileSync(file, 'utf8');
  const problems = [];
  if (/\{\{[A-Z_]+\}\}/.test(html)) problems.push('unreplaced-placeholder');
  if (!/<h1[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/.test(html)) problems.push('empty-h1');
  if (!/<tbody>[\s\S]*?<tr/.test(html)) problems.push('empty-table');
  if (!/data-lp-price[^>]*>[^<—\s]/.test(html)) problems.push('empty-price');
  if (!/data-lp-specs[^>]*>[\s\S]*?<span/.test(html)) problems.push('empty-specs');
  if (!/data-yandex-reviews/.test(html)) problems.push('missing-reviews');
  const seo = html.match(/data-lp-seo-text[^>]*>([\s\S]*?)<\/p>/);
  if (!seo || seo[1].replace(/<[^>]+>/g, '').trim().length < 30) problems.push('short-seo');
  if (problems.length) issues.push({ file: path.relative(root, file), slug, problems });
}

for (const slug of manifest.slugs) {
  const file = path.join(root, 'p', `${slug}.html`);
  if (!fs.existsSync(file)) {
    issues.push({ file: `p/${slug}.html`, slug, problems: ['missing-file'] });
    continue;
  }
  checkLanding(file, slug);
}

const mainPages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
for (const f of mainPages) {
  const file = path.join(root, f);
  const html = fs.readFileSync(file, 'utf8');
  const problems = [];
  if (/\{\{[A-Z_]+\}\}/.test(html)) problems.push('unreplaced-placeholder');
  if (!/<h1[^>]*>[\s\S]*?\S/.test(html) && !/<title>[\s\S]+\S/.test(html)) problems.push('no-title-h1');
  if (problems.length) issues.push({ file: f, problems });
}

console.log(`Checked ${manifest.slugs.length} landings + ${mainPages.length} main pages`);
if (!issues.length) {
  console.log('OK — static HTML passed');
  process.exit(0);
}
const counts = {};
for (const i of issues) for (const p of i.problems) counts[p] = (counts[p] || 0) + 1;
console.log(`Issues: ${issues.length}`);
console.log('By type:', counts);
console.log(JSON.stringify(issues.slice(0, 15), null, 2));
process.exit(1);
