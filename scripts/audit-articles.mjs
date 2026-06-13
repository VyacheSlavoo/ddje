#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'assets/data/articles.json');
const articlesDir = path.join(root, 'articles');
const baseArg = process.argv.find((arg) => arg.startsWith('--base='));
const base = baseArg ? baseArg.slice('--base='.length).replace(/\/$/, '') : '';

function fileSlug(raw) {
  return String(raw || '').replace(/_/g, '-');
}

function extractImgSrc(html) {
  const result = [];
  const re = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) result.push(m[1]);
  return result;
}

function fsPathFromSrc(src, articleSlug = '') {
  if (!src || /^https?:\/\//i.test(src) || src.startsWith('data:')) return null;
  src = src.split('#')[0].split('?')[0];
  if (src.startsWith('/')) return path.join(root, src);
  if (src.startsWith('assets/')) return path.join(root, src);
  return path.normalize(path.join(articlesDir, `${articleSlug}.html`, '..', src));
}

function isImageBuffer(buf) {
  if (!buf || buf.length < 12) return false;
  const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const gif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  const webp = Buffer.from(buf.subarray(0, 4)).toString('ascii') === 'RIFF' &&
    Buffer.from(buf.subarray(8, 12)).toString('ascii') === 'WEBP';
  return jpg || png || gif || webp;
}

function fileLooksLikeImage(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  return isImageBuffer(fs.readFileSync(filePath));
}

async function checkHttpImage(url) {
  const res = await fetch(url, { redirect: 'follow' });
  const buf = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, image: isImageBuffer(buf), type: res.headers.get('content-type') || '' };
}

function printProblems(title, items) {
  if (!items.length) return;
  console.log(`\n${title}`);
  for (const item of items) console.log(`- ${item}`);
}

if (!fs.existsSync(dataPath)) {
  console.error(`Missing ${dataPath}`);
  process.exit(1);
}

const { articles } = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const missingFiles = [];
const invalidFiles = [];
const badEncoding = [];
const noBodyImages = [];
const referencedFiles = new Set();

for (const article of articles) {
  const slug = fileSlug(article.slug);
  const text = `${article.title || ''}${article.excerpt || ''}${article.bodyHtml || ''}`;
  if (text.includes('\uFFFD')) badEncoding.push(slug);
  if (!article.thumb) {
    missingFiles.push(`${slug}: missing thumb in data`);
  } else {
    const thumbPath = fsPathFromSrc(article.thumb, slug);
    referencedFiles.add(thumbPath);
    if (!fs.existsSync(thumbPath)) missingFiles.push(`${slug}: thumb file not found: ${article.thumb}`);
    else if (!fileLooksLikeImage(thumbPath)) invalidFiles.push(`${slug}: thumb is not a valid image: ${article.thumb}`);
  }

  const bodyImages = extractImgSrc(article.bodyHtml);
  if (!bodyImages.length) noBodyImages.push(slug);

  for (const src of bodyImages) {
    const imgPath = fsPathFromSrc(src, slug);
    if (!imgPath) continue;
    referencedFiles.add(imgPath);
    if (!fs.existsSync(imgPath)) missingFiles.push(`${slug}: body image not found: ${src}`);
    else if (!fileLooksLikeImage(imgPath)) invalidFiles.push(`${slug}: body image is not a valid image: ${src}`);
  }
}

console.log(`Articles: ${articles.length}`);
console.log(`Referenced image files: ${referencedFiles.size}`);
console.log(`Missing image files: ${missingFiles.length}`);
console.log(`Invalid image files: ${invalidFiles.length}`);
console.log(`Articles without body image: ${noBodyImages.length}`);
console.log(`Articles with broken encoding: ${badEncoding.length}`);

printProblems('Missing files', missingFiles);
printProblems('Invalid files', invalidFiles);
printProblems('Broken encoding', badEncoding);
printProblems('No body image', noBodyImages);

let httpFailures = [];
if (base) {
  const pagePaths = ['/articles/index.html'];
  for (const article of articles) pagePaths.push(`/articles/${fileSlug(article.slug)}.html`);

  const imageUrls = new Set();
  const pageFailures = [];
  for (const pagePath of pagePaths) {
    const pageUrl = `${base}${pagePath}`;
    let html = '';
    let status = 0;
    try {
      const res = await fetch(pageUrl, { redirect: 'follow' });
      status = res.status;
      html = await res.text();
    } catch (err) {
      pageFailures.push(`${pagePath}: ${err.message}`);
      continue;
    }
    if (status !== 200) pageFailures.push(`${pagePath}: HTTP ${status}`);
    for (const src of extractImgSrc(html)) {
      imageUrls.add(new URL(src, pageUrl).href);
    }
  }

  for (const url of imageUrls) {
    try {
      const result = await checkHttpImage(url);
      if (result.status !== 200) httpFailures.push(`${result.status} ${url}`);
      else if (!result.image) httpFailures.push(`invalid image (${result.type}) ${url}`);
    } catch (err) {
      httpFailures.push(`${url}: ${err.message}`);
    }
  }

  console.log(`\nHTTP pages checked: ${pagePaths.length}`);
  console.log(`HTTP image URLs checked: ${imageUrls.size}`);
  console.log(`HTTP page failures: ${pageFailures.length}`);
  console.log(`HTTP image failures: ${httpFailures.length}`);
  printProblems('HTTP page failures', pageFailures);
  printProblems('HTTP image failures', httpFailures);
}

const failed = missingFiles.length || invalidFiles.length || badEncoding.length || noBodyImages.length || httpFailures.length;
process.exit(failed ? 1 : 0);
