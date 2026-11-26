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

// `PORT=0` (lo deja puesto algún runner) significaría "puerto aleatorio": se
// cae al 3200 para que la URL sea siempre la misma.
const PUERTO = Number(process.env.PORT) || 3200;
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
  '.mp4': 'video/mp4',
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
    const tipo = TIPOS[path.extname(destino).toLowerCase()] || 'application/octet-stream';
    const cabeceras = {
      'Content-Type': tipo,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      // Chrome pide rangos para reproducir vídeo: sin 206, `video.currentTime`
      // no se puede mover y los .webm de prueba se quedan en el primer fotograma.
      'Accept-Ranges': 'bytes',
    };

    const rango = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (rango && info.size > 0) {
      let inicio = rango[1] === '' ? null : Number(rango[1]);
      let fin = rango[2] === '' ? null : Number(rango[2]);
      if (inicio === null) {          // "bytes=-N": los N últimos bytes
        inicio = Math.max(0, info.size - (fin ?? 0));
        fin = info.size - 1;
      } else if (fin === null) {
        fin = info.size - 1;
      }
      fin = Math.min(fin, info.size - 1);
      if (inicio > fin || inicio >= info.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end();
        return;
      }
      res.writeHead(206, {
        ...cabeceras,
        'Content-Range': `bytes ${inicio}-${fin}/${info.size}`,
        'Content-Length': fin - inicio + 1,
      });
      fs.createReadStream(destino, { start: inicio, end: fin }).pipe(res);
      return;
    }

    res.writeHead(200, { ...cabeceras, 'Content-Length': info.size });
    fs.createReadStream(destino).pipe(res);
  });
});

servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`lente en http://localhost:${PUERTO}`);
});
