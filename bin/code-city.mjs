#!/usr/bin/env node
// code-city — collecte l'état d'un dépôt et produit un city.json pour la vue « Code city ».
// Aucune dépendance : Node ≥ 20 et git suffisent.
//
//   node code-city.mjs <dépôt> [--out city.json] [--coverage coverage/coverage-summary.json]
//                              [--window 90] [--name fuelTrack]
//
// Couverture : lancer d'abord, dans le dépôt,
//   npx vitest run --coverage --coverage.reporter=json-summary
// sinon le collecteur se rabat sur le lien statique entre tests et modules (import direct / indirect).

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, posix } from 'node:path';

// ---------- arguments ----------
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const repo = resolve(argv.find(a => !a.startsWith('--') && !argv[argv.indexOf(a) - 1]?.startsWith('--')) || '.');
const out = opt('out', 'city.json');
const windowDays = Number(opt('window', 90));
const covPath = opt('coverage', join(repo, 'coverage', 'coverage-summary.json'));

const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

// ---------- inventaire ----------
const SRC_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.svelte', '.vue']);
const RESOLVE_EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.svelte', '.vue', '/index.ts', '/index.tsx', '/index.js'];
const isTest = p => /(^|\/)(__tests__|tests?)\//.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(p);
const isGenerated = p => /\.gen\.[jt]sx?$/.test(p) || /\.d\.ts$/.test(p);
const isConfig = p => !p.includes('/') && /\.config\.[cm]?[jt]s$/.test(p);

const files = git('ls-files').split('\n').filter(Boolean).filter(p => existsSync(join(repo, p)));
const sources = [], tests = [], periphery = [];
for (const p of files) {
  const ext = extname(p);
  if (SRC_EXT.has(ext) && isTest(p)) tests.push(p);
  else if (SRC_EXT.has(ext) && !isGenerated(p) && !isConfig(p)) sources.push(p);
  else periphery.push(p);
}

// ---------- analyse d'un fichier ----------
function stripCode(text) {
  // Remplace commentaires et chaînes par des espaces, en gardant les retours à la ligne.
  let out = '', i = 0, comments = new Set(), line = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '\n') { out += c; line++; i++; continue; }
    if (c === '/' && d === '/') { comments.add(line); while (i < n && text[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && d === '*') {
      comments.add(line); out += '  '; i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) { if (text[i] === '\n') { out += '\n'; line++; comments.add(line); } else out += ' '; i++; }
      out += '  '; i += 2; continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; out += q; i++;
      while (i < n && text[i] !== q) {
        if (text[i] === '\\') { out += '  '; i += 2; continue; }
        if (text[i] === '\n') { if (q !== '`') break; out += '\n'; line++; } else out += ' ';
        i++;
      }
      out += q; i++; continue;
    }
    out += c; i++;
  }
  return { code: out, commentLines: comments };
}

function analyse(path) {
  const text = readFileSync(join(repo, path), 'utf8');
  const lines = text.split('\n');
  const { code, commentLines } = stripCode(text);
  const codeLines = code.split('\n');
  let sloc = 0, blank = 0, comment = 0;
  codeLines.forEach((l, k) => {
    if (l.trim()) sloc++;
    else if (commentLines.has(k) && lines[k].trim()) comment++;
    else blank++;
  });
  // Points de décision (complexité cyclomatique approchée)
  const decisions = (code.match(/\b(if|for|while|case|catch)\b|&&|\|\||\?\?(?!=)|\?(?![.?:])(?=\s)/g) || []).length;
  // Fonctions : on mesure la portée en lignes des blocs de fonction
  const fnSizes = [];
  const re = /\bfunction\b[^{;]*\{|=>\s*\{|^\s*(?:async\s+)?[A-Za-z_$][\w$]*\s*\([^)]*\)\s*(?::[^{;]+)?\{/gm;
  let m;
  while ((m = re.exec(code))) {
    let depth = 0, j = m.index + m[0].length - 1;
    for (; j < code.length; j++) { if (code[j] === '{') depth++; else if (code[j] === '}' && --depth === 0) break; }
    const start = code.slice(0, m.index).split('\n').length, end = code.slice(0, j).split('\n').length;
    fnSizes.push(end - start + 1);
  }
  fnSizes.sort((a, b) => b - a);
  // Imports relatifs
  const imports = [];
  for (const mm of text.matchAll(/(?:from\s*|import\s*\(\s*|require\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm)) {
    const base = posix.normalize(posix.join(posix.dirname(path), mm[1].replace(/\?.*$/, '')));
    const hit = RESOLVE_EXT.map(e => base + e).find(c => files.includes(c));
    if (hit && hit !== path) imports.push(hit);
  }
  return { lines: lines.length, sloc, blank, comment, decisions, functions: fnSizes.length, fnSizes: fnSizes.slice(0, 3), imports: [...new Set(imports)] };
}

const A = new Map();
for (const p of [...sources, ...tests]) A.set(p, analyse(p));

// ---------- git ----------
const now = Date.now() / 1000;
const log = git('log', '--no-merges', '--numstat', '--format=@@%H|%ae|%an|%at');
const G = new Map(); let commits = 0;
let cur = null;
for (const l of log.split('\n')) {
  if (l.startsWith('@@')) { const [, email, name, at] = l.slice(2).split('|'); cur = { email: email.toLowerCase(), name, at: Number(at) }; commits++; continue; }
  const m = l.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
  if (!m || !cur) continue;
  let p = m[3]; const rn = p.match(/^(.*)\{(.*) => (.*)\}(.*)$/); if (rn) p = (rn[1] + rn[3] + rn[4]).replace('//', '/');
  const g = G.get(p) || { commits: 0, recent: 0, churnLines: 0, authors: new Set(), first: Infinity, last: 0 };
  g.commits++; g.authors.add(cur.email); g.first = Math.min(g.first, cur.at); g.last = Math.max(g.last, cur.at);
  if (now - cur.at < windowDays * 86400) { g.recent++; g.churnLines += (Number(m[1]) || 0) + (Number(m[2]) || 0); }
  G.set(p, g);
}
const shallow = existsSync(join(repo, '.git', 'shallow'));

// ---------- couverture ----------
let coverage = null;
if (existsSync(covPath)) {
  const raw = JSON.parse(readFileSync(covPath, 'utf8'));
  coverage = {};
  for (const [k, v] of Object.entries(raw)) { if (k === 'total') continue; coverage[relative(repo, resolve(repo, k)).split('\\').join('/')] = v.lines.pct / 100; }
}

// ---------- liens tests → modules ----------
const importedBy = new Map();
for (const [p, a] of A) for (const t of a.imports) { if (!importedBy.has(t)) importedBy.set(t, new Set()); importedBy.get(t).add(p); }
const direct = new Map();
for (const t of tests) {
  for (const target of A.get(t).imports) { if (!direct.has(target)) direct.set(target, []); direct.get(target).push(t); }
  const stem = basename(t).replace(/\.(test|spec)\.[cm]?[jt]sx?$/, '');
  for (const s of sources) if (basename(s).replace(/\.[^.]+$/, '') === stem && !(direct.get(s) || []).includes(t)) { if (!direct.has(s)) direct.set(s, []); direct.get(s).push(t); }
}
const reached = new Set(direct.keys());
const queue = [...reached];
while (queue.length) { const p = queue.shift(); for (const t of (A.get(p)?.imports || [])) if (!reached.has(t)) { reached.add(t); queue.push(t); } }

// ---------- districts ----------
// Un îlot = un dossier : jusqu'à 3 niveaux sous src/ (src/app/components), 2 ailleurs.
function districtOf(p) {
  const dir = posix.dirname(p);
  if (dir === '.') return '.';
  const parts = dir.split('/');
  return parts.slice(0, parts[0] === 'src' ? 3 : 2).join('/');
}

// ---------- modules ----------
const clamp = x => Math.max(0, Math.min(1, x));
const r2 = x => Math.round(x * 100) / 100;
const modules = sources.map(p => {
  const a = A.get(p), g = G.get(p) || { commits: 0, recent: 0, churnLines: 0, authors: new Set(), first: now, last: now };
  const testFiles = direct.get(p) || [];
  const link = testFiles.length ? 'direct' : reached.has(p) ? 'indirect' : 'none';
  const cov = coverage ? (coverage[p] ?? 0) : null;
  return {
    path: p, name: basename(p), district: districtOf(p),
    sloc: a.sloc, comments: a.comment, blank: a.blank, functions: a.functions, fnSizes: a.fnSizes,
    decisions: a.decisions,
    complexity: r2(clamp(Math.log2(1 + a.decisions) / Math.log2(1 + 80))),
    doc: r2(clamp(a.comment / Math.max(1, a.sloc) / 0.25)),
    coverage: cov === null ? null : r2(cov), coverageSource: coverage ? 'vitest' : 'static-link',
    testLink: link, tests: testFiles, testSloc: testFiles.reduce((s, t) => s + A.get(t).sloc, 0),
    commits: g.commits, commitsWindow: g.recent, churnLines: g.churnLines,
    churn: r2(clamp(1 - Math.exp(-g.recent / 4))),
    owners: g.authors.size, lastChange: new Date(g.last * 1000).toISOString(),
    age: r2(clamp((now - g.last) / 86400 / 365)),
    imports: a.imports.filter(t => sources.includes(t)), importedBy: [...(importedBy.get(p) || [])].filter(t => sources.includes(t)).length
  };
});

const KIND = p => isGenerated(p) ? 'generated' : isConfig(p) || /(^|\/)(package(-lock)?\.json|tsconfig.*\.json|\.gitignore)$/.test(p) ? 'config'
  : /\.(md|mdx|txt)$/.test(p) ? 'docs' : /\.(css|scss|svg|png|jpe?g|webp|ico|woff2?)$/.test(p) ? 'asset' : /\.(json|geojson|csv|ya?ml)$/.test(p) ? 'data' : 'other';
const peripheryOut = periphery.map(p => ({ path: p, kind: KIND(p), bytes: statSync(join(repo, p)).size, district: districtOf(p) }));

const districts = [...new Set(modules.map(m => m.district))].map(id => ({ id, modules: modules.filter(m => m.district === id).length, sloc: modules.filter(m => m.district === id).reduce((s, m) => s + m.sloc, 0) }))
  .sort((a, b) => b.sloc - a.sloc);

let head = '', branch = '';
try { head = git('rev-parse', '--short', 'HEAD').trim(); branch = git('rev-parse', '--abbrev-ref', 'HEAD').trim(); } catch {}

const city = {
  version: 1,
  repo: { name: opt('name', basename(repo)), commit: head, branch, generatedAt: new Date().toISOString(), commits, windowDays, shallow },
  notes: {
    complexity: 'Points de décision (if/for/while/case/catch/&&/||/??/ternaire), normalisés sur une échelle log où 80 décisions = 1.',
    doc: 'Lignes de commentaire / SLOC ; 25 % = 1.',
    churn: `1 − exp(−commits/4) sur les ${windowDays} derniers jours.`,
    coverage: coverage ? 'Couverture de lignes Vitest (json-summary).' : 'Pas de rapport de couverture : seul le lien statique test → module est connu (direct, indirect, aucun).'
  },
  districts, modules, tests: tests.map(t => ({ path: t, sloc: A.get(t).sloc })), periphery: peripheryOut
};
writeFileSync(out, JSON.stringify(city, null, 1));
console.log(`city.json : ${modules.length} modules, ${districts.length} îlots, ${tests.length} tests, ${peripheryOut.length} fichiers en périphérie, ${commits} commits${shallow ? ' (historique partiel)' : ''}${coverage ? ', couverture Vitest' : ', couverture : lien statique'} → ${out}`);
