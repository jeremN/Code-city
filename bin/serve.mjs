#!/usr/bin/env node
// Sert la visionneuse et un city.json en local.
//   node bin/serve.mjs [city.json] [--port 4173]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const pi = argv.indexOf('--port');
const port = Number(pi >= 0 ? argv[pi + 1] : 4173);
const cityArg = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--port');
const viewer = join(dirname(fileURLToPath(import.meta.url)), '..', 'viewer');
const city = cityArg ? resolve(cityArg) : join(viewer, 'city.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let path = decodeURIComponent(url.pathname);
  if (path === '/') path = '/index.html';
  const file = path === '/city.json' ? city : join(viewer, normalize(path).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(viewer) && file !== city) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end('introuvable');
  }
}).listen(port, () => console.log(`Code city → http://localhost:${port}  (données : ${city})`));
