#!/usr/bin/env node
/**
 * generate.mjs — animated GitHub profile README cards for iways29.
 *
 * Everything is drawn from GitHub contribution squares. Each card is a
 * standalone SVG with internal SMIL animation (GitHub READMEs cannot run
 * JS): cards build themselves, hold, clear, and rebuild on a loop.
 * A dark and a light version of every card is written to assets/;
 * README.md picks between them with <picture> + prefers-color-scheme.
 *
 * Zero npm dependencies. Node 22+.
 *
 * Data:
 *   - Stats + languages: fetched live from the GitHub API when
 *     GITHUB_TOKEN is set (the Actions workflow provides it); otherwise
 *     the SNAPSHOT values below are used.
 *   - Contributions: fetched from the public contributions page (no
 *     token needed); falls back to the embedded snapshot if offline.
 *   - Photo: read from photo.pixels.json (64x64 hex grid). Regenerate
 *     it from photo.jpg with `python3 make-pixels.py`. If the JSON is
 *     missing, a placeholder monogram grid is drawn instead.
 *
 * Usage:
 *   node generate.mjs              # write assets/*.svg
 *   node generate.mjs --static DIR # also write final-state (unanimated)
 *                                  # copies to DIR, for preview rendering
 *   OFFLINE=1 node generate.mjs    # force snapshot data (testing)
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const USER = 'iways29';
const W = 860; // every card is this wide; heights vary

/* ------------------------------------------------------------------ */
/* Content — verified facts only. Edit freely.                         */
/* ------------------------------------------------------------------ */

const SUBTITLES = [
  'Ishan Panchaal · GenAI Engineer @ Vanguard',
  'Founder, The Unreal Lab',
  'Building Pantheon — one shared brain for all your AIs',
];

const ABOUT_COMMITS = [
  'GenAI Engineer at Vanguard',
  'Founder of The Unreal Lab',
  'Building Pantheon — a shared brain for AIs (MCP)',
  'MS in Information Technology, UMass Boston ’24',
  'Mumbai → Philadelphia',
];

const STACK = ['Python', 'TypeScript', 'JavaScript', 'MCP', 'Claude Code', 'GitHub Actions'];

const PROJECTS = [
  { name: 'theunrealbrain', desc: 'Shared brain for your AIs, via MCP', url: 'https://github.com/iways29/theunrealbrain' },
  { name: 'THEUNREALLAB', desc: 'AI venture studio', url: 'https://github.com/iways29/THEUNREALLAB' },
  { name: 'MUMBAAI', desc: 'Branching AI canvas', url: 'https://github.com/iways29/MUMBAAI' },
  { name: 'ASHVAA', desc: 'Open-source codebase intelligence', url: 'https://github.com/iways29/ASHVAA' },
];

const LINKS = [
  { label: 'GitHub', sub: 'github.com/iways29', url: 'https://github.com/iways29' },
  { label: 'Instagram', sub: '@ishan__panchaal', url: 'https://instagram.com/ishan__panchaal' },
  { label: 'The Unreal Lab', sub: 'theunreallab.com', url: 'https://theunreallab.com' },
  { label: 'Pantheon', sub: 'pantheon.theunreallab.ai', url: 'https://pantheon.theunreallab.ai' },
];

/* Snapshot data (captured 2026-12-15). Used when the API is unreachable
 * or no GITHUB_TOKEN is set. The Actions workflow refreshes these daily. */
const SNAPSHOT_STATS = { commits: 377, prs: 92, stars: 3, repos: 9 };

/* Language bytes across public repos. Note: ASHVAA's HTML is largely
 * generated output, which inflates HTML's share. Add repo names to
 * EXCLUDE_REPOS to leave them out of the language totals. */
const EXCLUDE_REPOS = [];
const SNAPSHOT_LANGUAGES = {
  HTML: 1766403, Python: 1702350, TypeScript: 1079343,
  JavaScript: 374716, PLpgSQL: 326390, CSS: 112650,
};

/* Contributions fallback, parsed from the public contributions page on
 * 2026-12-15: start date, one intensity digit (0-4) per day, and the
 * exact count for every non-zero day (index -> count). */
const SNAPSHOT_CONTRIBUTIONS = {
  start: '2025-12-14',
  levels: '0000000000000000000000000001100000000000001000000000000000000001110000100000010000000000010000000000000000000000000000000000000000000100001100000000000000000000000000002010000011111100000000000000000000000000011000000000000000000000000000100000000000000000000000000000000014000000210013442000001100011000000000000000000000000000000000000000000000000000010000000000000',
  counts: { 27: 2, 28: 3, 42: 7, 63: 9, 64: 10, 65: 3, 70: 9, 77: 10, 89: 8, 133: 2, 138: 4, 139: 1, 168: 12, 170: 2, 176: 9, 177: 1, 178: 1, 179: 2, 180: 4, 181: 3, 209: 1, 210: 9, 238: 2, 272: 6, 273: 56, 280: 16, 281: 9, 284: 8, 285: 34, 286: 62, 287: 46, 288: 13, 294: 6, 295: 4, 299: 7, 300: 3, 353: 1 },
};

/* ------------------------------------------------------------------ */
/* Themes                                                              */
/* ------------------------------------------------------------------ */

const LANG_COLORS = {
  HTML: '#e34c26', Python: '#3572a5', TypeScript: '#3178c6',
  JavaScript: '#d4b106', PLpgSQL: '#336790', CSS: '#663399',
};
const langColor = (name) => LANG_COLORS[name] || '#8b949e';

const THEMES = {
  dark: {
    bg: '#0d1117', panel: '#161b22', border: '#30363d',
    text: '#e6edf3', sub: '#8b949e', empty: '#161b22', texture: '#1c2128',
    greens: ['#0e4429', '#006d32', '#26a641', '#39d353'],
  },
  light: {
    bg: '#ffffff', panel: '#f6f8fa', border: '#d0d7de',
    text: '#1f2328', sub: '#59636e', empty: '#ebedf0', texture: '#e8ecf0',
    greens: ['#9be9a8', '#40c463', '#30a14e', '#216e39'],
  },
};

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

/* 5x7 pixel font (only the letters the header needs) */
const FONT = {
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
};

/* Deterministic PRNG so SVGs only change when the data does. */
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const r2 = (n) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ */
/* Animation helpers (SMIL). Every card loops: build -> hold -> clear. */
/* In static mode (preview rendering) no animation is emitted and      */
/* everything is simply visible.                                       */
/* ------------------------------------------------------------------ */

let STATIC = false;

/** keyTimes for: hidden, appear at t0 over dur, hold, clear, blank. */
function phase(t0, dur, cycle, clearStart, clearDur = 0.7) {
  const pts = [0, t0, t0 + dur, clearStart, clearStart + clearDur, cycle];
  return pts.map((p) => r2(Math.min(Math.max(p / cycle, 0), 1))).join(';');
}

function fadeAnim(t0, dur, cycle, clearStart) {
  if (STATIC) return '';
  return `<animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="${phase(t0, dur, cycle, clearStart)}" dur="${cycle}s" repeatCount="indefinite"/>`;
}

function riseAnim(t0, dur, cycle, clearStart, dy = 10) {
  if (STATIC) return '';
  const kt = phase(t0, dur, cycle, clearStart);
  return fadeAnim(t0, dur, cycle, clearStart) +
    `<animateTransform attributeName="transform" type="translate" values="0 ${dy};0 ${dy};0 0;0 0;0 0;0 ${dy}" keyTimes="${kt}" dur="${cycle}s" repeatCount="indefinite"/>`;
}

function dropAnim(t0, dur, cycle, clearStart) {
  if (STATIC) return '';
  const kt = phase(t0, dur, cycle, clearStart);
  return fadeAnim(t0, dur, cycle, clearStart) +
    `<animateTransform attributeName="transform" type="translate" values="0 -30;0 -30;0 0;0 0;0 0;0 -30" keyTimes="${kt}" dur="${cycle}s" repeatCount="indefinite" calcMode="spline" keySplines="0 0 1 1;0.2 0.9 0.3 1.15;0 0 1 1;0 0 1 1;0 0 1 1"/>`;
}

/** Wrap content in a group that fades/rises/drops in at t0. */
function group(content, anim) {
  return `<g${STATIC ? '' : ' opacity="0"'}>${anim}${content}</g>`;
}

/** Group items into delay buckets so we emit one <animate> per bucket. */
function bucketed(items, delayOf, render, animOf) {
  const buckets = new Map();
  for (const item of items) {
    const key = Math.round(delayOf(item) / 0.05);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([key, groupItems]) => group(groupItems.map(render).join(''), animOf(key * 0.05)))
    .join('');
}

function cardShell(height, theme, label, body, defs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(label)}">
<defs>${defs}</defs>
<rect x="1" y="1" width="${W - 2}" height="${height - 2}" rx="16" fill="${theme.bg}" stroke="${theme.border}"/>
${body}
</svg>
`;
}

function kicker(theme, text, x = 48, y = 52) {
  return `<rect x="${x}" y="${y - 11}" width="11" height="11" rx="2.5" fill="${theme.greens[3]}"/>` +
    `<text x="${x + 20}" y="${y}" font-family="${MONO}" font-size="15" letter-spacing="2" fill="${theme.sub}">${esc(text.toUpperCase())}</text>`;
}

function texture(theme, height, seed = 7) {
  const rng = mulberry32(seed);
  let out = '';
  for (let gx = 24; gx < W - 24; gx += 22) {
    for (let gy = 24; gy < height - 24; gy += 22) {
      if (rng() < 0.3) out += `<rect x="${gx}" y="${gy}" width="12" height="12" rx="3" fill="${theme.texture}" opacity="0.55"/>`;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Card 1 — Header: pixel photo + name resolving out of a random graph */
/* ------------------------------------------------------------------ */

function headerCard(theme, photoRows) {
  const cycle = 11, clear = 9.6, H = 360;
  const rng = mulberry32(29);
  let body = texture(theme, H, 11);

  // Photo: 64x64 squares, diagonal wave.
  const cell = 4.2, pitch = 5, px0 = 36, py0 = 20;
  const photoCells = [];
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    photoCells.push({ x: px0 + x * pitch, y: py0 + y * pitch, fill: photoRows[y][x], d: 0.15 + (x + y) * 0.011 });
  }
  body += bucketed(photoCells, (c) => c.d,
    (c) => `<use href="#px" x="${c.x}" y="${c.y}" fill="${c.fill}"/>`,
    (t0) => fadeAnim(t0, 0.5, cycle, clear));

  // Name: starts as a random contribution graph, columns resolve L->R.
  const name = 'ISHAN', nc = 11, npitch = 14, letterPitch = 82, nx0 = 408, ny0 = 64;
  const shades = [theme.empty, theme.greens[0], theme.greens[1], theme.greens[2]];
  let nameSvg = '';
  [...name].forEach((ch, li) => {
    FONT[ch].forEach((row, ry) => {
      [...row].forEach((bit, cx) => {
        const x = nx0 + li * letterPitch + cx * npitch;
        const y = ny0 + ry * npitch;
        const start = shades[Math.floor(rng() * shades.length)];
        const end = bit === '1'
          ? (rng() < 0.75 ? theme.greens[3] : theme.greens[2])
          : theme.empty;
        const resolveAt = 1.25 + (li * 5 + cx) * 0.05;
        const anim = STATIC ? '' :
          `<animate attributeName="fill" values="${start};${start};${end};${end};${start};${start}" ` +
          `keyTimes="${phase(resolveAt, 0.35, cycle, clear)}" dur="${cycle}s" repeatCount="indefinite"/>`;
        nameSvg += `<rect x="${x}" y="${y}" width="${nc}" height="${nc}" rx="2.5" fill="${STATIC ? end : start}">${anim}</rect>`;
      });
    });
  });
  body += group(nameSvg, fadeAnim(0.2, 0.6, cycle, clear));

  // Divider row of squares under the name.
  const divCells = Array.from({ length: 24 }, (_, i) => ({
    x: nx0 + i * 16.5, fill: theme.greens[i % 4], d: 2.5 + i * 0.03,
  }));
  body += bucketed(divCells, (c) => c.d,
    (c) => `<rect x="${r2(c.x)}" y="186" width="11" height="11" rx="2.5" fill="${c.fill}"/>`,
    (t0) => fadeAnim(t0, 0.35, cycle, clear));

  // Subtitles.
  const sizes = [16.5, 15.5, 15], weights = [600, 400, 400];
  SUBTITLES.forEach((line, i) => {
    const fill = i === 0 ? theme.text : theme.sub;
    body += group(
      `<text x="${nx0 - 8}" y="${230 + i * 38}" font-family="${SANS}" font-size="${sizes[i]}" font-weight="${weights[i]}" fill="${fill}">${esc(line)}</text>`,
      riseAnim(2.9 + i * 0.35, 0.55, cycle, clear));
  });

  const defs = `<rect id="px" width="${cell}" height="${cell}" rx="1"/>`;
  return cardShell(H, theme, 'Ishan Panchaal — GenAI Engineer at Vanguard, founder of The Unreal Lab', body, defs);
}

/* Placeholder photo grid (monogram) if photo.pixels.json is missing. */
function monogramRows(theme) {
  const rows = Array.from({ length: 64 }, () => Array(64).fill(theme.empty));
  FONT.I.forEach((row, ry) => {
    [...row].forEach((bit, cx) => {
      if (bit !== '1') return;
      for (let dy = 0; dy < 6; dy++) for (let dx = 0; dx < 6; dx++) {
        rows[10 + ry * 6 + dy][17 + cx * 6 + dx] = theme.greens[2];
      }
    });
  });
  return rows;
}

/* ------------------------------------------------------------------ */
/* Card 2 — About as a git log                                         */
/* ------------------------------------------------------------------ */

function aboutCard(theme) {
  const cycle = 11, clear = 9.6, H = 320;
  let body = texture(theme, H, 13);
  body += group(
    `<text x="48" y="54" font-family="${MONO}" font-size="17" fill="${theme.sub}">` +
    `<tspan fill="${theme.greens[3]}">$</tspan> git log --oneline ishan</text>`,
    fadeAnim(0.15, 0.5, cycle, clear));

  const lineX = 72, top = 88, step = 44;
  const lineLen = step * (ABOUT_COMMITS.length - 1) + 8;
  const drawAnim = STATIC ? '' :
    `<animate attributeName="stroke-dashoffset" values="${lineLen};${lineLen};0;0;0;${lineLen}" ` +
    `keyTimes="${phase(0.45, 2.0, cycle, clear)}" dur="${cycle}s" repeatCount="indefinite"/>`;
  body += group(
    `<line x1="${lineX}" y1="${top}" x2="${lineX}" y2="${top + lineLen}" stroke="${theme.greens[1]}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${lineLen}" stroke-dashoffset="${STATIC ? 0 : lineLen}">${drawAnim}</line>`,
    fadeAnim(0.4, 0.4, cycle, clear));

  ABOUT_COMMITS.forEach((line, i) => {
    const y = top + 8 + i * step;
    body += group(
      `<rect x="${lineX - 7}" y="${y - 13}" width="14" height="14" rx="3.5" fill="${theme.greens[3]}" stroke="${theme.bg}" stroke-width="2.5"/>` +
      `<text x="104" y="${y}" font-family="${SANS}" font-size="18" fill="${theme.text}">${esc(line)}</text>`,
      riseAnim(0.65 + i * 0.45, 0.5, cycle, clear, 8));
  });
  return cardShell(H, theme, 'About Ishan: ' + ABOUT_COMMITS.join('; '), body);
}

/* ------------------------------------------------------------------ */
/* Card 3 — Stack blocks flipping in                                   */
/* ------------------------------------------------------------------ */

function stackCard(theme) {
  const cycle = 10, clear = 8.6, H = 240;
  let body = texture(theme, H, 17) + kicker(theme, 'stack');
  const bw = 252, bh = 58, gapX = 18, gapY = 18, x0 = 48, y0 = 76;
  STACK.forEach((label, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = x0 + col * (bw + gapX), y = y0 + row * (bh + gapY);
    const cx = x + bw / 2, cy = y + bh / 2;
    const t0 = 0.35 + i * 0.28;
    const flip = STATIC ? '' :
      `<animateTransform attributeName="transform" type="scale" values="0 1;0 1;1 1;1 1;1 1;0 1" ` +
      `keyTimes="${phase(t0, 0.45, cycle, clear)}" dur="${cycle}s" repeatCount="indefinite"/>`;
    const mini = [0, 1, 2, 3].map((k) =>
      `<rect x="${-bw / 2 + 20 + (k % 2) * 13}" y="${-13 + Math.floor(k / 2) * 13}" width="10" height="10" rx="2.5" fill="${theme.greens[k]}"/>`).join('');
    body += `<g transform="translate(${cx} ${cy})"><g${STATIC ? '' : ' opacity="0"'}>` +
      fadeAnim(t0, 0.3, cycle, clear) + flip +
      `<rect x="${-bw / 2}" y="${-bh / 2}" width="${bw}" height="${bh}" rx="12" fill="${theme.panel}" stroke="${theme.border}"/>` +
      mini +
      `<text x="${-bw / 2 + 56}" y="7" font-family="${SANS}" font-size="19" font-weight="600" fill="${theme.text}">${esc(label)}</text>` +
      `</g></g>`;
  });
  return cardShell(H, theme, 'Stack: ' + STACK.join(', '), body);
}

/* ------------------------------------------------------------------ */
/* Card 4 — Stats towers                                               */
/* ------------------------------------------------------------------ */

function statsCard(theme, stats) {
  const cycle = 11, clear = 9.6, H = 340;
  let body = texture(theme, H, 19) + kicker(theme, 'stats');
  const items = [
    { label: 'commits', value: stats.commits },
    { label: 'pull requests', value: stats.prs },
    { label: 'stars', value: stats.stars },
    { label: 'public repos', value: stats.repos },
  ];
  const max = Math.max(...items.map((i) => i.value), 1);
  const bw = 64, bh = 10, pitch = 13, baseY = 278;
  items.forEach((item, ti) => {
    const cx = 160 + ti * 180;
    const blocks = Math.max(1, Math.round(14 * Math.sqrt(item.value / max)));
    const cells = Array.from({ length: blocks }, (_, bi) => ({
      x: cx - bw / 2, y: baseY - (bi + 1) * pitch + (pitch - bh),
      fill: theme.greens[Math.min(3, Math.floor(bi / Math.max(1, blocks / 4)))],
      d: 0.35 + ti * 0.25 + bi * 0.09,
    }));
    body += bucketed(cells, (c) => c.d,
      (c) => `<rect x="${c.x}" y="${c.y}" width="${bw}" height="${bh}" rx="2.5" fill="${c.fill}"/>`,
      (t0) => dropAnim(t0, 0.45, cycle, clear));
    const numY = baseY - blocks * pitch - 16;
    body += group(
      `<text x="${cx}" y="${numY}" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" fill="${theme.text}">${item.value}</text>`,
      fadeAnim(0.6 + ti * 0.25 + blocks * 0.09, 0.5, cycle, clear));
    body += group(
      `<text x="${cx}" y="${baseY + 30}" text-anchor="middle" font-family="${MONO}" font-size="14" fill="${theme.sub}">${item.label}</text>`,
      fadeAnim(0.5 + ti * 0.25, 0.5, cycle, clear));
  });
  return cardShell(H, theme, `GitHub stats: ${items.map((i) => `${i.value} ${i.label}`).join(', ')}`, body);
}

/* ------------------------------------------------------------------ */
/* Card 5 — Languages: 100 squares, each = 1% of code                 */
/* ------------------------------------------------------------------ */

function languageShares(bytes) {
  const entries = Object.entries(bytes).filter(([, b]) => b > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, b]) => s + b, 0);
  // Largest-remainder rounding so squares sum to exactly 100.
  const raw = entries.map(([name, b]) => ({ name, bytes: b, exact: (b / total) * 100 }));
  raw.forEach((e) => { e.squares = Math.floor(e.exact); });
  let left = 100 - raw.reduce((s, e) => s + e.squares, 0);
  [...raw].sort((a, b) => (b.exact - b.squares) - (a.exact - a.squares))
    .forEach((e) => { if (left > 0) { e.squares++; left--; } });
  return raw;
}

function languagesCard(theme, bytes) {
  const cycle = 11, clear = 9.6, H = 396;
  const shares = languageShares(bytes);
  let body = texture(theme, H, 23) + kicker(theme, 'languages');
  body += `<text x="48" y="80" font-family="${SANS}" font-size="14" fill="${theme.sub}">every square is 1% of code</text>`;

  const cell = 22, pitch = 26, gx = 48, gy = 104;
  const cells = [];
  let idx = 0;
  for (const share of shares) {
    for (let k = 0; k < share.squares; k++, idx++) {
      cells.push({
        x: gx + (idx % 10) * pitch, y: gy + Math.floor(idx / 10) * pitch,
        fill: langColor(share.name), d: 0.3 + idx * 0.02,
      });
    }
  }
  body += bucketed(cells, (c) => c.d,
    (c) => `<use href="#lsq" x="${c.x}" y="${c.y}" fill="${c.fill}"/>`,
    (t0) => fadeAnim(t0, 0.35, cycle, clear));

  shares.forEach((share, i) => {
    const y = 140 + i * 42;
    body += group(
      `<rect x="420" y="${y - 15}" width="16" height="16" rx="4" fill="${langColor(share.name)}"/>` +
      `<text x="448" y="${y}" font-family="${SANS}" font-size="18" fill="${theme.text}">${esc(share.name)}</text>` +
      `<text x="812" y="${y}" text-anchor="end" font-family="${MONO}" font-size="17" fill="${theme.sub}">${share.squares}%</text>`,
      riseAnim(0.7 + i * 0.3, 0.5, cycle, clear, 8));
  });

  const defs = `<rect id="lsq" width="${cell}" height="${cell}" rx="5"/>`;
  return cardShell(H, theme,
    'Languages: ' + shares.map((s) => `${s.name} ${s.squares}%`).join(', '), body, defs);
}

/* ------------------------------------------------------------------ */
/* Card 6 — Contributions grid + longest streak                        */
/* ------------------------------------------------------------------ */

function contributionsCard(theme, days) {
  const cycle = 12, clear = 10.4, H = 300;
  const total = days.reduce((s, d) => s + d.count, 0);
  // Longest streak (consecutive days with count > 0).
  let best = { len: 0, start: 0, end: 0 }, cur = 0, curStart = 0;
  days.forEach((d, i) => {
    if (d.count > 0) {
      if (cur === 0) curStart = i;
      cur++;
      if (cur > best.len) best = { len: cur, start: curStart, end: i };
    } else cur = 0;
  });

  let body = texture(theme, H, 29) + kicker(theme, 'contributions');
  body += group(
    `<text x="812" y="52" text-anchor="end" font-family="${SANS}" font-size="16" fill="${theme.sub}">` +
    `<tspan font-weight="700" fill="${theme.text}">${total}</tspan> contributions · longest streak ` +
    `<tspan font-weight="700" fill="${theme.text}">${best.len} days</tspan></text>`,
    fadeAnim(0.3, 0.5, cycle, clear));

  const cell = 11, pitch = 14, gx = 59, gy = 100;
  // Grid position: column = week, row = weekday (0 = Sunday).
  const first = new Date(days[0].date + 'T00:00:00Z');
  const offset = first.getUTCDay();
  const pos = days.map((d, i) => {
    const slot = i + offset;
    return { ...d, col: Math.floor(slot / 7), row: slot % 7, i };
  });

  // Month labels where the month changes.
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let lastMonth = -1;
  for (const d of pos) {
    const m = new Date(d.date + 'T00:00:00Z').getUTCMonth();
    if (d.row === 0 && m !== lastMonth) {
      lastMonth = m;
      body += `<text x="${gx + d.col * pitch}" y="${gy - 10}" font-family="${MONO}" font-size="11" fill="${theme.sub}">${months[m]}</text>`;
    }
  }

  const cells = pos.map((d) => ({
    x: gx + d.col * pitch, y: gy + d.row * pitch,
    fill: d.level === 0 ? theme.empty : theme.greens[d.level - 1],
    d: 0.35 + d.col * 0.02,
  }));
  body += bucketed(cells, (c) => c.d,
    (c) => `<use href="#csq" x="${c.x}" y="${c.y}" fill="${c.fill}"/>`,
    (t0) => fadeAnim(t0, 0.4, cycle, clear));

  // Streak days light up one by one with a ring.
  for (let i = best.start; i <= best.end; i++) {
    const d = pos[i];
    const x = gx + d.col * pitch, y = gy + d.row * pitch;
    const t0 = 2.3 + (i - best.start) * 0.35;
    const pulse = STATIC ? '' :
      `<animate attributeName="opacity" values="0;0;1;0.55;1;1;0;0" ` +
      `keyTimes="${[0, t0, t0 + 0.25, t0 + 0.55, t0 + 0.85, clear, clear + 0.7, cycle].map((p) => r2(p / cycle)).join(';')}" ` +
      `dur="${cycle}s" repeatCount="indefinite"/>`;
    body += `<g${STATIC ? '' : ' opacity="0"'}>${pulse}` +
      `<rect x="${x - 2.5}" y="${y - 2.5}" width="${cell + 5}" height="${cell + 5}" rx="4" fill="none" stroke="${theme.greens[3]}" stroke-width="2"/>` +
      `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${theme.greens[3]}"/></g>`;
  }

  const fmt = (iso) => {
    const d = new Date(iso + 'T00:00:00Z');
    return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
  };
  body += group(
    `<text x="${gx}" y="244" font-family="${SANS}" font-size="15" fill="${theme.sub}">longest streak: ` +
    `<tspan fill="${theme.text}" font-weight="600">${fmt(days[best.start].date)} – ${fmt(days[best.end].date)}</tspan></text>`,
    fadeAnim(2.5, 0.5, cycle, clear));

  // Less/More legend.
  let legend = `<text x="648" y="244" font-family="${MONO}" font-size="11" fill="${theme.sub}">Less</text>`;
  [theme.empty, ...theme.greens].forEach((fill, i) => {
    legend += `<rect x="${684 + i * 15}" y="234" width="11" height="11" rx="2.5" fill="${fill}"/>`;
  });
  legend += `<text x="766" y="244" font-family="${MONO}" font-size="11" fill="${theme.sub}">More</text>`;
  body += group(legend, fadeAnim(1.6, 0.5, cycle, clear));

  const defs = `<rect id="csq" width="${cell}" height="${cell}" rx="2.5"/>`;
  return cardShell(H, theme,
    `${total} contributions in the last year, longest streak ${best.len} days`, body, defs);
}

/* ------------------------------------------------------------------ */
/* Card 7 — Projects                                                   */
/* ------------------------------------------------------------------ */

function projectsCard(theme) {
  const cycle = 11, clear = 9.6, H = 400;
  const rng = mulberry32(31);
  let body = texture(theme, H, 31) + kicker(theme, 'projects');
  const cw = 380, ch = 138, gap = 20, x0 = 40, y0 = 76;
  PROJECTS.forEach((p, i) => {
    const x = x0 + (i % 2) * (cw + gap), y = y0 + Math.floor(i / 2) * (ch + gap);
    let mini = '';
    for (let k = 0; k < 9; k++) {
      mini += `<rect x="${x + cw - 62 + (k % 3) * 15}" y="${y + 22 + Math.floor(k / 3) * 15}" width="11" height="11" rx="2.5" fill="${rng() < 0.45 ? theme.empty : theme.greens[Math.floor(rng() * 4)]}"/>`;
    }
    body += group(
      `<a href="${p.url}">` +
      `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="14" fill="${theme.panel}" stroke="${theme.border}"/>` +
      mini +
      `<text x="${x + 24}" y="${y + 48}" font-family="${MONO}" font-size="21" font-weight="700" fill="${theme.greens[3]}">${esc(p.name)}</text>` +
      `<text x="${x + 24}" y="${y + 80}" font-family="${SANS}" font-size="16" fill="${theme.sub}">${esc(p.desc)}</text>` +
      `<text x="${x + 24}" y="${y + 114}" font-family="${MONO}" font-size="13" fill="${theme.sub}">github.com/${USER}/${esc(p.name)}</text>` +
      `</a>`,
      riseAnim(0.35 + i * 0.3, 0.55, cycle, clear, 14));
  });
  return cardShell(H, theme, 'Projects: ' + PROJECTS.map((p) => p.name).join(', '), body);
}

/* ------------------------------------------------------------------ */
/* Card 8 — Links                                                      */
/* ------------------------------------------------------------------ */

function linksCard(theme) {
  const cycle = 10, clear = 8.6, H = 160;
  let body = texture(theme, H, 37) + kicker(theme, 'links', 40, 44);
  const bw = 186, bh = 64, gap = 16, x0 = 34, y = 64;
  LINKS.forEach((link, i) => {
    const x = x0 + i * (bw + gap), cx = x + bw / 2;
    body += group(
      `<a href="${link.url}">` +
      `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="14" fill="${theme.panel}" stroke="${theme.border}"/>` +
      `<rect x="${x + 16}" y="${y + 16}" width="11" height="11" rx="2.5" fill="${theme.greens[3]}"/>` +
      `<text x="${cx + 9}" y="${y + 31}" text-anchor="middle" font-family="${SANS}" font-size="16.5" font-weight="600" fill="${theme.text}">${esc(link.label)}</text>` +
      `<text x="${cx}" y="${y + 52}" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${theme.sub}">${esc(link.sub)}</text>` +
      `</a>`,
      riseAnim(0.3 + i * 0.25, 0.5, cycle, clear, 12));
  });
  return cardShell(H, theme, 'Links: ' + LINKS.map((l) => l.label).join(', '), body);
}

/* ------------------------------------------------------------------ */
/* Card 9 — Footer: git push                                           */
/* ------------------------------------------------------------------ */

function footerCard(theme) {
  const cycle = 9, clear = 7.8, H = 180;
  let body = texture(theme, H, 41);
  body += group(
    `<text x="48" y="58" font-family="${MONO}" font-size="18" fill="${theme.sub}">` +
    `<tspan fill="${theme.greens[3]}">$</tspan> git push origin main</text>`,
    fadeAnim(0.15, 0.5, cycle, clear));
  const cells = Array.from({ length: 40 }, (_, i) => ({
    x: 30 + i * 20, fill: theme.greens[Math.min(3, Math.floor(i / 11))], d: 0.7 + i * 0.045,
  }));
  body += bucketed(cells, (c) => c.d,
    (c) => `<rect x="${c.x}" y="84" width="16" height="16" rx="3.5" fill="${c.fill}"/>`,
    (t0) => fadeAnim(t0, 0.3, cycle, clear));
  body += group(
    `<text x="48" y="142" font-family="${MONO}" font-size="17" fill="${theme.greens[3]}">Everything up-to-date ✓</text>`,
    fadeAnim(2.75, 0.5, cycle, clear));
  return cardShell(H, theme, 'git push origin main — Everything up-to-date', body);
}

/* ------------------------------------------------------------------ */
/* Data fetching                                                       */
/* ------------------------------------------------------------------ */

async function fetchJson(url, token) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': `${USER}-profile-readme`,
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function fetchLiveStats(token) {
  const stats = { ...SNAPSHOT_STATS };
  let languages = null;
  const user = await fetchJson(`https://api.github.com/users/${USER}`, token);
  stats.repos = user.public_repos;
  const repos = await fetchJson(`https://api.github.com/users/${USER}/repos?per_page=100&type=owner`, token);
  stats.stars = repos.reduce((s, r) => s + r.stargazers_count, 0);
  const prs = await fetchJson(`https://api.github.com/search/issues?q=author:${USER}+type:pr`, token);
  stats.prs = prs.total_count;
  const commits = await fetchJson(`https://api.github.com/search/commits?q=author:${USER}`, token);
  stats.commits = commits.total_count;
  // Language bytes per repo (minus the exclude list).
  languages = {};
  await Promise.all(repos
    .filter((r) => !EXCLUDE_REPOS.includes(r.name))
    .map(async (r) => {
      const langs = await fetchJson(r.languages_url, token);
      for (const [name, bytes] of Object.entries(langs)) {
        languages[name] = (languages[name] || 0) + bytes;
      }
    }));
  return { stats, languages };
}

function parseContributions(html) {
  const tips = new Map(
    [...html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/g)]
      .map((m) => [m[1], m[2]]));
  const days = [];
  for (const m of html.matchAll(/<td[^>]*class="ContributionCalendar-day"[^>]*>/g)) {
    const tag = m[0];
    const id = (tag.match(/id="([^"]+)"/) || [])[1];
    const date = (tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/) || [])[1];
    const level = +(tag.match(/data-level="(\d)"/) || [])[1];
    const cm = (tips.get(id) || '').match(/^(\d+) contribution/);
    if (date) days.push({ date, level, count: cm ? +cm[1] : 0 });
  }
  days.sort((a, b) => (a.date < b.date ? -1 : 1));
  return days;
}

function snapshotDays() {
  const start = new Date(SNAPSHOT_CONTRIBUTIONS.start + 'T00:00:00Z');
  return [...SNAPSHOT_CONTRIBUTIONS.levels].map((level, i) => {
    const d = new Date(start.getTime() + i * 86400000);
    return {
      date: d.toISOString().slice(0, 10),
      level: +level,
      count: SNAPSHOT_CONTRIBUTIONS.counts[i] || 0,
    };
  });
}

async function fetchContributions() {
  const res = await fetch(`https://github.com/users/${USER}/contributions`, {
    headers: { 'User-Agent': `${USER}-profile-readme` },
  });
  if (!res.ok) throw new Error(`contributions -> ${res.status}`);
  const days = parseContributions(await res.text());
  if (days.length < 300) throw new Error(`only parsed ${days.length} days`);
  return days;
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  const args = process.argv.slice(2);
  const staticIdx = args.indexOf('--static');
  const staticDir = staticIdx >= 0 ? args[staticIdx + 1] : null;
  const offline = process.env.OFFLINE === '1';
  const token = process.env.GITHUB_TOKEN;

  // Photo pixels (or placeholder monogram per theme, handled below).
  let photoRows = null;
  const pixelsPath = join(ROOT, 'photo.pixels.json');
  if (existsSync(pixelsPath)) {
    const data = JSON.parse(readFileSync(pixelsPath, 'utf8'));
    if (data.width === 64 && data.height === 64) photoRows = data.rows;
  }
  console.log(photoRows ? 'photo: photo.pixels.json (64x64)' : 'photo: placeholder monogram (no photo.pixels.json)');

  // Stats + languages.
  let stats = SNAPSHOT_STATS, languages = SNAPSHOT_LANGUAGES, statsSource = 'snapshot';
  if (!offline && token) {
    try {
      ({ stats, languages } = await fetchLiveStats(token));
      statsSource = 'live API';
    } catch (err) {
      console.warn('stats fetch failed, using snapshot:', err.message);
    }
  }
  console.log(`stats: ${statsSource}`, stats);

  // Contributions.
  let days = null, contribSource = 'snapshot';
  if (!offline) {
    try {
      days = await fetchContributions();
      contribSource = 'live page';
    } catch (err) {
      console.warn('contributions fetch failed, using snapshot:', err.message);
    }
  }
  if (!days) days = snapshotDays();
  console.log(`contributions: ${contribSource}, ${days.length} days, ` +
    `${days.reduce((s, d) => s + d.count, 0)} total`);

  const cards = {
    header: (t) => headerCard(t, photoRows || monogramRows(t)),
    about: aboutCard,
    stack: stackCard,
    stats: (t) => statsCard(t, stats),
    languages: (t) => languagesCard(t, languages),
    contributions: (t) => contributionsCard(t, days),
    projects: projectsCard,
    links: linksCard,
    footer: footerCard,
  };

  const assetsDir = join(ROOT, 'assets');
  mkdirSync(assetsDir, { recursive: true });
  for (const [name, build] of Object.entries(cards)) {
    for (const [themeName, theme] of Object.entries(THEMES)) {
      STATIC = false;
      writeFileSync(join(assetsDir, `${name}-${themeName}.svg`), build(theme));
      if (staticDir) {
        STATIC = true;
        mkdirSync(staticDir, { recursive: true });
        writeFileSync(join(staticDir, `${name}-${themeName}.svg`), build(theme));
      }
    }
    console.log(`wrote assets/${name}-dark.svg + ${name}-light.svg`);
  }
  STATIC = false;
}

main().catch((err) => { console.error(err); process.exit(1); });
