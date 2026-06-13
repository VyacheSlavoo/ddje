#!/usr/bin/env node
/** Нормализация опечаток в mark/use в data.js */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const dataPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets/js/data.js');

function normalizeText(s) {
  if (!s) return s;
  return String(s)
    .replace(/сПМД/g, 'с ПМД')
    .replace(/с\s+ПМД\s+-(\d+)/gi, 'с ПМД-$1')
    .replace(/ПМД\s+-(\d+)/gi, 'ПМД-$1')
    .replace(/(\d{2})-(\d{2})м\./g, '$1–$2 м')
    .replace(/(\d{2})-(\d{2})м(\s|»|,|\)|$)/gi, '$1–$2 м$3')
    .replace(/\s+/g, (m, offset, str) => (str[offset - 1] === ' ' ? ' ' : m))
    .replace(/  +/g, ' ')
    .trim();
}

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

const src = fs.readFileSync(dataPath, 'utf8');
const products = loadProducts(src);
let n = 0;

for (const p of products) {
  const mark = normalizeText(p.mark);
  const use = normalizeText(p.use);
  if (mark !== p.mark || use !== p.use) {
    p.mark = mark;
    p.use = use;
    n++;
  }
}

const block = `const PRODUCTS = [\n${products.map(serializeProduct).join('\n')}\n];`;
fs.writeFileSync(dataPath, src.replace(/const PRODUCTS = \[[\s\S]*?\n\];/, block));
console.log(`Fixed ${n} products in data.js`);
