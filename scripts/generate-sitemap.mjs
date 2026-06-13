#!/usr/bin/env node
/**
 * Генерация sitemap.xml и строки Sitemap в robots.txt
 * SITE_URL=https://ваш-домен.ru node scripts/generate-sitemap.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const paths = [
  { loc: '/', changefreq: 'weekly', priority: '1.0' },
  { loc: '/catalog.html', changefreq: 'weekly', priority: '0.9' },
  { loc: '/catalog.html?cat=beton', changefreq: 'weekly', priority: '0.85' },
  { loc: '/catalog.html?cat=special', changefreq: 'weekly', priority: '0.85' },
  { loc: '/catalog.html?cat=rastvor', changefreq: 'weekly', priority: '0.8' },
  { loc: '/catalog.html?cat=armatura', changefreq: 'weekly', priority: '0.8' },
  { loc: '/catalog.html?cat=pesok', changefreq: 'weekly', priority: '0.75' },
  { loc: '/beton-m300.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/beton-m200.html', changefreq: 'monthly', priority: '0.8' },
  { loc: '/arenda-tehniki.html', changefreq: 'monthly', priority: '0.75' },
  { loc: '/o-kompanii.html', changefreq: 'monthly', priority: '0.7' },
  { loc: '/articles/index.html', changefreq: 'weekly', priority: '0.75' },
];

const articlesManifest = path.join(root, 'articles/manifest.json');
if (fs.existsSync(articlesManifest)) {
  try {
    const am = JSON.parse(fs.readFileSync(articlesManifest, 'utf8'));
    for (const slug of am.slugs || []) {
      paths.push({ loc: `/articles/${slug}.html`, changefreq: 'yearly', priority: '0.55' });
    }
  } catch (e) {
    console.warn('articles/manifest.json:', e.message);
  }
}

const manifestPath = path.join(root, 'p/manifest.json');
if (fs.existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const slugs = manifest.indexableSlugs || manifest.slugs || [];
    for (const slug of slugs) {
      paths.push({ loc: `/p/${slug}.html`, changefreq: 'monthly', priority: '0.65' });
    }
  } catch (e) {
    console.warn('p/manifest.json:', e.message);
  }
}

const DEFAULT_SITE_URL = 'https://beton-vkrasnogorske.ru';

function normalizeSiteUrl(raw) {
  let siteUrl = (raw || '').trim().replace(/\/$/, '');
  if (!siteUrl) siteUrl = DEFAULT_SITE_URL;
  if (!/^https?:\/\//i.test(siteUrl)) siteUrl = 'https://' + siteUrl.replace(/^\/\//, '');
  return siteUrl;
}

let siteUrl = process.env.SITE_URL || '';

if (!siteUrl) {
  const cfgPath = path.join(root, 'assets/js/site-config.js');
  const cfg = fs.readFileSync(cfgPath, 'utf8');
  const m = cfg.match(/siteUrl:\s*['"]([^'"]+)['"]/);
  if (m && m[1]) siteUrl = m[1];
}

siteUrl = normalizeSiteUrl(siteUrl);
const lastmod = new Date().toISOString().slice(0, 10);

const urls = paths
  .map(
    (p) =>
      `  <url><loc>${siteUrl}${p.loc}</loc><lastmod>${lastmod}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`
  )
  .join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

fs.writeFileSync(path.join(root, 'sitemap.xml'), xml);

let robots = fs.readFileSync(path.join(root, 'robots.txt'), 'utf8');
robots = robots.replace(/^Sitemap:.*$/m, `Sitemap: ${siteUrl}/sitemap.xml`);
if (!/^Sitemap:/m.test(robots)) {
  robots = robots.trim() + `\nSitemap: ${siteUrl}/sitemap.xml\n`;
}
fs.writeFileSync(path.join(root, 'robots.txt'), robots);

console.log('OK:', siteUrl + '/sitemap.xml');
