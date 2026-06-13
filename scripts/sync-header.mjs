#!/usr/bin/env node
/** Копирует assets/partials/header.html во все страницы сайта */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const header = fs.readFileSync(path.join(root, 'assets/partials/header.html'), 'utf8').trimEnd();
const pages = [
  'index.html',
  'catalog.html',
  'arenda-tehniki.html',
  'beton-m200.html',
  'beton-m300.html',
  'o-kompanii.html',
  'ai-konsultant.html',
];

const re = /<header class="header">[\s\S]*?<\/header>/;

for (const file of pages) {
  const fp = path.join(root, file);
  let html = fs.readFileSync(fp, 'utf8');
  if (!re.test(html)) {
    console.error(`skip (no header): ${file}`);
    continue;
  }
  html = html.replace(re, header);
  fs.writeFileSync(fp, html);
  console.log(`updated ${file}`);
}
