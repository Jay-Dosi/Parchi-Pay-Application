#!/usr/bin/env node
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const ASSETS_DIR = join(ROOT, 'apps', 'mobile', 'assets');
mkdirSync(ASSETS_DIR, { recursive: true });

const PAPER = '#F2EDE3';
const SHEET = '#FFFCF6';
const INK = '#24231F';
const STAMP = '#A62B1F';
const RULE = '#D8CEBC';

function buildIconSvg(size, { padding = 0, withCornerMark = true } = {}) {
  const inner = size - padding * 2;
  const cx = size / 2;
  const cy = size / 2;
  const fontSize = Math.round(inner * 0.56);
  const stampSize = Math.round(inner * 0.14);
  const stampX = padding + Math.round(inner * 0.72);
  const stampY = padding + Math.round(inner * 0.14);
  const ruleY1 = padding + Math.round(inner * 0.18);
  const ruleY2 = padding + Math.round(inner * 0.84);

  return `
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="${PAPER}" />
  <rect x="${padding + Math.round(inner * 0.08)}" y="${padding + Math.round(inner * 0.08)}" width="${Math.round(inner * 0.84)}" height="${Math.round(inner * 0.84)}" rx="${Math.round(inner * 0.04)}" fill="${SHEET}" stroke="${RULE}" stroke-width="${Math.max(2, Math.round(size * 0.008))}" />
  <line x1="${padding + Math.round(inner * 0.14)}" y1="${ruleY1}" x2="${padding + Math.round(inner * 0.86)}" y2="${ruleY1}" stroke="${RULE}" stroke-width="${Math.max(2, Math.round(size * 0.005))}" />
  <line x1="${padding + Math.round(inner * 0.14)}" y1="${ruleY2}" x2="${padding + Math.round(inner * 0.86)}" y2="${ruleY2}" stroke="${RULE}" stroke-width="${Math.max(2, Math.round(size * 0.005))}" />
  <text x="${cx}" y="${cy + Math.round(fontSize * 0.28)}" text-anchor="middle" font-family="Noto Sans Devanagari, IBM Plex Sans Devanagari, sans-serif" font-size="${fontSize}" font-weight="700" fill="${INK}">प</text>
  ${
    withCornerMark
      ? `<rect x="${stampX}" y="${stampY}" width="${stampSize}" height="${stampSize}" rx="${Math.round(stampSize * 0.18)}" fill="${STAMP}" />`
      : ''
  }
</svg>`.trim();
}

function buildSplashSvg(width, height) {
  const box = Math.round(Math.min(width, height) * 0.28);
  const bx = Math.round((width - box) / 2);
  const by = Math.round((height - box) / 2) - 40;
  const fontSize = Math.round(box * 0.56);
  const stampSize = Math.round(box * 0.16);
  return `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${width}" height="${height}" fill="${PAPER}" />
  <rect x="${bx}" y="${by}" width="${box}" height="${box}" rx="18" fill="${SHEET}" stroke="${RULE}" stroke-width="4" />
  <rect x="${bx + Math.round(box * 0.74)}" y="${by + Math.round(box * 0.12)}" width="${stampSize}" height="${stampSize}" rx="6" fill="${STAMP}" />
  <text x="${Math.round(width / 2)}" y="${by + Math.round(box * 0.68)}" text-anchor="middle" font-family="Noto Sans Devanagari, IBM Plex Sans Devanagari, sans-serif" font-size="${fontSize}" font-weight="700" fill="${INK}">प</text>
  <text x="${Math.round(width / 2)}" y="${by + box + 76}" text-anchor="middle" font-family="IBM Plex Sans Devanagari, sans-serif" font-size="44" font-weight="600" fill="${INK}">पर्ची-पे · Parchi-Pay</text>
</svg>`.trim();
}

await sharp(Buffer.from(buildIconSvg(1024)))
  .png()
  .toFile(join(ASSETS_DIR, 'icon.png'));

await sharp(Buffer.from(buildIconSvg(1024, { padding: 180 })))
  .png()
  .toFile(join(ASSETS_DIR, 'adaptive-icon.png'));

await sharp(Buffer.from(buildSplashSvg(1284, 2778)))
  .png()
  .toFile(join(ASSETS_DIR, 'splash.png'));

console.log('Generated icon.png, adaptive-icon.png, and splash.png in apps/mobile/assets/');
