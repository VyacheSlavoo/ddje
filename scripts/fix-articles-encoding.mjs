#!/usr/bin/env node
/**
 * Перезагружает тексты статей с битой кодировкой (U+FFFD) с betonneva.ru
 * node scripts/fix-articles-encoding.mjs
 */
import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'assets/data/articles.json');

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'BetoSiteBot/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        fetchText(new URL(res.headers.location, url).href).then(resolve, reject);
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');
}

function stripTags(s) {
  return decodeEntities(String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function parseArticleBody(html) {
  const block = html.match(/<div class="info_page">([\s\S]*?)<\/div>\s*<!-- turbo :: finish -->/i);
  if (!block) return { title: '', body: '' };
  let inner = block[1];
  const h1 = inner.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = stripTags(h1?.[1] || '');
  inner = inner.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, '');
  return { title, body: inner.trim() };
}

function normalizeBodyHtml(html, slug) {
  let out = html;
  out = out.replace(/\sstyle="[^"]*"/gi, '');
  out = out.replace(/src="\/(info|img)\/([^"]+)"/gi, (_, dir, file) => {
    const local = `${slug}/${file}`;
    return `src="../assets/img/articles/${local}"`;
  });
  out = out.replace(/href="\/dlya_pokupatelya\/([^"]+)\/"/gi, (_, p) =>
    `href="${p.replace(/_/g, '-')}.html"`
  );
  out = out.replace(/href="\/([^"]+)"/gi, 'href="https://betonneva.ru/$1" rel="nofollow noopener"');
  return out.trim();
}

function hasBadText(article) {
  const text = `${article.title || ''}${article.excerpt || ''}${article.bodyHtml || ''}`;
  return text.includes('\uFFFD');
}

async function main() {
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const broken = data.articles.filter(hasBadText);
  if (!broken.length) {
    console.log('No broken encoding found.');
    return;
  }

  console.log(`Fixing ${broken.length} articles...`);
  let fixed = 0;

  for (const article of broken) {
    const url = article.sourceUrl;
    if (!url) {
      console.warn(`skip (no sourceUrl): ${article.slug}`);
      continue;
    }

    const html = await fetchText(url);
    const parsed = parseArticleBody(html);
    const title = parsed.title || article.title;
    const bodyHtml = normalizeBodyHtml(parsed.body, article.slug);

    if (bodyHtml.includes('\uFFFD') || title.includes('\uFFFD')) {
      console.warn(`still broken after fetch: ${article.slug}`);
      continue;
    }

    article.title = title;
    article.bodyHtml = bodyHtml;
    if (article.excerpt && article.excerpt.includes('\uFFFD')) {
      article.excerpt = stripTags(parsed.body).slice(0, 280);
    }

    fixed++;
    process.stdout.write('.');
  }

  fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));
  console.log(`\nOK: fixed ${fixed}/${broken.length} articles`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
