import helmet from 'helmet';
import cors from 'cors';
import { config } from '../config.js';

// Orígenes que los frontends ya usan para Tailwind, Three.js, Swagger,
// MediaPipe y las fuentes. La CSP no pretende eliminar los CDN (el proyecto es
// estático y no tiene build), sino impedir que un script inyectado cargue
// código desde un origen arbitrario.
const CDN = {
  tailwind: 'https://cdn.tailwindcss.com',
  jsdelivr: 'https://cdn.jsdelivr.net',
  unpkg: 'https://unpkg.com',
  cdnjs: 'https://cdnjs.cloudflare.com',
  googleApis: 'https://ajax.googleapis.com',
  googleStorage: 'https://storage.googleapis.com',
  googleFonts: 'https://fonts.googleapis.com',
  googleFontsStatic: 'https://fonts.gstatic.com',
};

/**
 * Cabeceras de seguridad para toda la aplicación, incluidas las páginas
 * estáticas y los modelos 3D.
 *
 * `unsafe-inline` y `unsafe-eval` siguen siendo necesarios porque los mockups
 * incluyen scripts de configuración inline y Tailwind Play CDN compila en el
 * navegador. Aun así, la política restringe los orígenes de script, bloquea
 * iframes de terceros, objetos embebidos y el sniffing de tipos.
 */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'", "'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'",
        CDN.tailwind, CDN.jsdelivr, CDN.unpkg, CDN.cdnjs, CDN.googleApis,
      ],
      // Las etiquetas imprimibles y varios mockups usan onclick="…". Sin
      // esto, Helmet añade script-src-attr 'none' y esos botones mueren.
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", CDN.googleFonts, CDN.jsdelivr],
      fontSrc: ["'self'", CDN.googleFontsStatic, 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: [
        // `blob:` es imprescindible: three.js envuelve las texturas
        // embebidas de un .glb en un Blob y las pide con fetch() (o con
        // ImageBitmapLoader). Sin esto, cargar /models/mk-it.glb falla con
        // «TypeError: Failed to fetch» y la tienda cae a la base procedural
        // aunque el modelo esté servido correctamente.
        "'self'", 'blob:', CDN.jsdelivr, CDN.unpkg, CDN.cdnjs, CDN.googleApis,
        CDN.googleStorage, CDN.googleFonts, CDN.googleFontsStatic,
      ],
      mediaSrc: ["'self'", 'blob:', 'data:'],
      workerSrc: ["'self'", 'blob:'],
      childSrc: ["'self'", 'blob:'],
      frameSrc: ["'self'", 'blob:'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      manifestSrc: ["'self'"],
      upgradeInsecureRequests: config.nodeEnv === 'production' ? [] : null,
    },
  },
  // Quick Look (iOS) y Scene Viewer descargan los GLB/USDZ desde otro origen.
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  crossOriginEmbedderPolicy: false,
  xFrameOptions: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: config.nodeEnv === 'production'
    ? { maxAge: 15552000, includeSubDomains: true }
    : false,
});

/**
 * CORS cerrado por defecto: el frontend se sirve desde el mismo origen, así
 * que no necesita `Access-Control-Allow-Origin`. Solo se abre a los orígenes
 * declarados en CORS_ORIGINS (por ejemplo, una tienda externa o Postman web).
 * Las peticiones sin cabecera Origin (curl, health checks, apps móviles) no
 * pasan por CORS y siguen funcionando.
 */
export const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    return callback(null, config.corsOrigins.includes(origin));
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['Retry-After', 'X-QR-Url'],
  maxAge: 600,
  optionsSuccessStatus: 204,
};

export const corsMiddleware = cors(corsOptions);
