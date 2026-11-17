#!/usr/bin/env node
'use strict';

/**
 * Servidor estático mínimo para la página aislada de filtros faciales.
 * Sin dependencias: sólo `node servidor.js`. Escucha en 127.0.0.1 porque
 * `getUserMedia` exige contexto seguro: localhost cuenta como tal, file:// no.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PUERTO = Number(process.env.PORT || 3200);
const RAIZ = __dirname;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';

  // Normaliza y encierra la ruta dentro de esta carpeta.
  const destino = path.resolve(RAIZ, `.${path.posix.normalize(rel)}`);
  if (!destino.startsWith(RAIZ + path.sep) && destino !== path.join(RAIZ, 'index.html')) {
    res.writeHead(403).end('Prohibido');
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

servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`lente en http://localhost:${PUERTO}`);
});
