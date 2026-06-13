#!/usr/bin/env node
/**
 * Импорт статей с betonneva.ru/dlya_pokupatelya/
 * node scripts/fetch-articles.mjs
 */
import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outJson = path.join(root, 'assets/data/articles.json');
const imgDir = path.join(root, 'assets/img/articles');
const BASE = 'https://betonneva.ru';

const LIST_PAGES = [
  '/dlya_pokupatelya/',
  '/dlya_pokupatelya2/',
  '/dlya_pokupatelya3/',
  '/dlya_pokupatelya4/',
  '/dlya_pokupatelya5/',
  '/dlya_pokupatelya6/',
];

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

function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'BetoSiteBot/1.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchBuffer(new URL(res.headers.location, url).href).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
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

function parseListing(html) {
  const items = [];
  const re =
    /<article>[\s\S]*?<a href="(\/dlya_pokupatelya\/[^"]+\/)"[^>]*class="site-h4-tt"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<i>(\d{2}\.\d{2}\.\d{4})<\/i>[\s\S]*?<p>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1].replace(/^\/dlya_pokupatelya\//, '').replace(/\/$/, '');
    items.push({
      slug,
      path: m[1],
      title: stripTags(m[2]),
      date: m[3],
      excerpt: stripTags(m[4]).slice(0, 280),
    });
  }
  return items;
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

async function downloadImages(html, slug) {
  const dir = path.join(imgDir, slug);
  fs.mkdirSync(dir, { recursive: true });
  const imgs = [...html.matchAll(/src="..\/assets\/img\/articles\/([^"]+)"/g)].map((m) => m[1]);
  for (const rel of imgs) {
    const [s, ...rest] = rel.split('/');
    if (s !== slug) continue;
    const file = rest.join('/');
    const remote = file.startsWith('info/') ? `/${file}` : `/info/${file}`;
    const localPath = path.join(imgDir, rel);
    if (fs.existsSync(localPath)) continue;
    try {
      const buf = await fetchBuffer(BASE + remote.replace(/^\/info\//, '/info/').replace(/^\/img\//, '/img/'));
      fs.mkdirSync(path.dirname(localPath), { recursive: true });
      fs.writeFileSync(localPath, buf);
    } catch {
      try {
        const alt = `/img/${file}`;
        const buf = await fetchBuffer(BASE + alt);
        fs.writeFileSync(localPath, buf);
      } catch {
        /* skip missing image */
      }
    }
  }
}

async function mapPool(items, fn, n = 6) {
  const out = [];
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: n }, worker));
  return out;
}

async function main() {
  const bySlug = new Map();
  for (const p of LIST_PAGES) {
    const html = await fetchText(BASE + p);
    for (const item of parseListing(html)) {
      if (!bySlug.has(item.slug)) bySlug.set(item.slug, item);
    }
    process.stdout.write('.');
  }
  console.log(`\nListing: ${bySlug.size} articles`);

  const list = [...bySlug.values()];
  const articles = await mapPool(list, async (meta) => {
    const url = BASE + meta.path;
    const html = await fetchText(url);
    const ogTitle = html.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim();
    const parsed = parseArticleBody(html);
    const title = parsed.title || meta.title || ogTitle || meta.slug;
    let body = normalizeBodyHtml(parsed.body, meta.slug);
    await downloadImages(body, meta.slug);
    const thumbMatch = html.match(/<div class="info_page">[\s\S]*?<img[^>]+src="([^"]+)"/i);
    let thumb = '';
    if (thumbMatch) {
      const src = thumbMatch[1];
      const file = path.basename(src);
      thumb = `assets/img/articles/${meta.slug}/${file}`;
      const localPath = path.join(root, thumb);
      if (!fs.existsSync(localPath)) {
        try {
          const buf = await fetchBuffer(src.startsWith('http') ? src : BASE + src);
          fs.mkdirSync(path.dirname(localPath), { recursive: true });
          fs.writeFileSync(localPath, buf);
        } catch {
          thumb = '';
        }
      }
    }
    process.stdout.write('+');
    return {
      slug: meta.slug,
      title,
      date: meta.date,
      excerpt: meta.excerpt,
      thumb,
      bodyHtml: body,
      sourceUrl: url,
    };
  });

  articles.sort((a, b) => {
    const [da, ma, ya] = a.date.split('.').map(Number);
    const [db, mb, yb] = b.date.split('.').map(Number);
    return new Date(yb, mb - 1, db) - new Date(ya, ma - 1, da);
  });

  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify({ fetchedAt: new Date().toISOString(), articles }, null, 2));
  console.log(`\nOK: ${articles.length} articles → ${outJson}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
