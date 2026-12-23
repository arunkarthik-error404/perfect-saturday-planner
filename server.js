// Local dev server: serves public/ and routes POST /api/plan to the same
// handler Vercel runs. Usage: node server.js  (PORT defaults to 3000)

import './lib/env.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const { default: handler } = await import('./api/plan.js');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/plan')) {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    try { req.body = raw ? JSON.parse(raw) : null; } catch { req.body = null; }
    return handler(req, res);
  }
  const rel = req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '');
  const file = path.join(here, 'public', path.normalize(rel));
  if (!file.startsWith(path.join(here, 'public'))) { res.statusCode = 403; return res.end(); }
  try {
    const body = await readFile(file);
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => {
  console.log(`Saturday Planner on http://localhost:${port}  (LLM: ${process.env.ANTHROPIC_API_KEY ? 'on' : 'off, rule-based fallback'})`);
});
