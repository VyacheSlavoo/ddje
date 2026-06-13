#!/usr/bin/env node
/**
 * Переводит slug в data.js и catalog-prompts.json на латиницу.
 * node scripts/migrate-slugs-latin.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { slugifyLatin, hasCyrillic } from './slugify-latin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'assets/js/data.js');
const promptsPath = path.join(root, 'scripts/catalog-prompts.json');
const outDir = path.join(root, 'p');

function loadProducts(src) {
  const m = src.match(/const PRODUCTS = (\[[\s\S]*?\n\]);/);
  if (!m) throw new Error('PRODUCTS not found');
  return Function(`"use strict"; return (${m[1]});`)();
}

function serializeProduct(p) {
  const pop = p.popular ? ',popular:true' : '';
  const specs = JSON.stringify(p.specs);
  return (
    `  {slug:${JSON.stringify(p.slug)},imgKey:${JSON.stringify(p.imgKey)},cat:${JSON.stringify(p.cat)},` +
    `yandexSection:${JSON.stringify(p.yandexSection)},` +
    `mark:${JSON.stringify(p.mark)},cls:${JSON.stringify(p.cls)},` +
    `specs:${specs},price:${p.price},unit:${JSON.stringify(p.unit)},` +
    `use:${JSON.stringify(p.use)}${pop}},`
  );
}

function uniqueSlug(base, used) {
  let slug = base;
  let n = 2;
  while (used.has(slug)) {
    slug = `${base}-${n++}`;
  }
  used.add(slug);
  return slug;
}

// --- data.js ---
const dataSrc = fs.readFileSync(dataPath, 'utf8');
const products = loadProducts(dataSrc);
const used = new Set();
const changes = [];

for (const p of products) {
  const old = p.slug;
  const next = uniqueSlug(slugifyLatin(old), used);
  if (old !== next) changes.push({ old, new: next });
  p.slug = next;
}

const productsBlock = `const PRODUCTS = [\n${products.map(serializeProduct).join('\n')}\n];`;
const newDataSrc = dataSrc.replace(/const PRODUCTS = \[[\s\S]*?\n\];/, productsBlock);
fs.writeFileSync(dataPath, newDataSrc);
console.log(`data.js: ${changes.length} slugs → latin`);

// --- catalog-prompts.json ---
if (fs.existsSync(promptsPath)) {
  const prompts = JSON.parse(fs.readFileSync(promptsPath, 'utf8'));
  let n = 0;
  for (const item of prompts.items || []) {
    const old = item.slug;
    item.slug = slugifyLatin(old);
    if (old !== item.slug) n++;
  }
  fs.writeFileSync(promptsPath, JSON.stringify(prompts, null, 2) + '\n');
  console.log(`catalog-prompts.json: ${n} slugs updated`);
}

// --- remove old cyrillic landing files ---
if (fs.existsSync(outDir)) {
  let removed = 0;
  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith('.html') && hasCyrillic(f.replace(/\.html$/, ''))) {
      fs.unlinkSync(path.join(outDir, f));
      removed++;
    }
  }
  console.log(`p/: removed ${removed} old cyrillic html files`);
}

if (changes.length) {
  console.log('Examples:');
  for (const c of changes.slice(0, 5)) console.log(`  ${c.old} → ${c.new}`);
}
