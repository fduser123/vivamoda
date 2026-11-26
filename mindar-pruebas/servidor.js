#!/usr/bin/env node
'use strict';

/**
 * Servidor estático mínimo para el banco de pruebas de MindAR.
 * Sin dependencias: sólo `node servidor.js`.
 *
 * Escucha en 127.0.0.1 porque `getUserMedia` exige contexto seguro: localhost
 * cuenta como tal, `file://` no. Para probar desde un móvil hay que usar un
 * túnel HTTPS (por ejemplo `cloudflared tunnel --url http://localhost:3300`).
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// `Number(...) || 3300` en vez de `Number(env || 3300)`: un PORT vacío o «0»
// en el entorno dejaba el servidor en un puerto aleatorio.
const PUERTO = Number(process.env.PORT) || 3300;
const HOST = process.env.HOST || '127.0.0.1';
const RAIZ = __dirname;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mind': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';

  const destino = path.resolve(RAIZ, `.${path.posix.normalize(rel)}`);
  if (destino !== RAIZ && !destino.startsWith(RAIZ + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Prohibido');
    return;
  }

  fs.stat(destino, (err, info) => {
    if (err || !info.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TIPOS[path.extname(destino).toLowerCase()] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(destino).pipe(res);
  });
});

servidor.listen(PUERTO, HOST, () => {
  console.log(`mindar · banco de pruebas en http://localhost:${PUERTO}`);
  console.log(`rostro  → http://localhost:${PUERTO}/rostro/`);
  console.log(`imagen  → http://localhost:${PUERTO}/imagen/`);
});
