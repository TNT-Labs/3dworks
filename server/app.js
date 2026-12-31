/* Applicazione Express: intestazioni di sicurezza, API, file statici, rotte
   leggibili (/p/VRT-7K3QX). Esportata separata dall'avvio così i test la
   possono montare senza aprire una porta. */
import express from 'express';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { config, ROOT } from './lib/config.js';
import { attachSession, requireCsrf } from './lib/http.js';
import { authRouter } from './routes/auth.js';
import { designsRouter } from './routes/designs.js';
import { publicRouter } from './routes/public.js';
import { legalRouter } from './routes/legal.js';
import { normCode } from '../public/js/design-spec.js';

const PUBLIC_DIR = join(ROOT, 'public');
const THREE_CORE = join(PUBLIC_DIR, 'vendor', 'three', 'build', 'three.module.js');
/* l'unico file che compila WebAssembly: vedi setHeaders più sotto */
const OFFICINA_WORKER = join(PUBLIC_DIR, 'js', 'officina', 'worker.js');
const FONTS_CSS = join(PUBLIC_DIR, 'vendor', 'fonts', 'fonts.css');

/** I caratteri sono vendorizzati come Three.js, ma la loro assenza non è
    fatale: senza, la pagina usa quelli di sistema — e soprattutto continua a
    non chiedere nulla a nessuno, che è il motivo per cui stanno lì. */
export const fontsVendored = () => existsSync(FONTS_CSS);

/* Three.js è vendorizzato da `npm install` (scripts/vendor-three.js). Se manca,
   fermarsi qui con un messaggio chiaro è meglio di una pagina bianca. */
export function assertAssets(){
  if (!existsSync(THREE_CORE))
    throw new Error('Three.js non vendorizzato: esegui `npm install` (o `node scripts/vendor-three.js`).');
}

/** Impronta di tutti i js e css del sito: cambia se ne cambia anche uno solo. */
function improntaAsset(){
  const h = createHash('sha256');
  for (const dir of ['js', 'css'])
    for (const f of readdirSync(join(PUBLIC_DIR, dir), { recursive: true }).sort())
      if (/\.(js|css)$/.test(f)) h.update(`${dir}/${f}\0`).update(readFileSync(join(PUBLIC_DIR, dir, f)));
  return h.digest('hex').slice(0, 12);
}

export function createApp(){
  /* Le pagine chiedono js e css sotto /v/<impronta>/: gli import fra moduli e i
     Worker sono relativi, quindi ereditano il prefisso. Ogni versione ha i suoi
     indirizzi, e nessuna cache — browser o Cloudflare, qualunque durata applichi —
     può mescolare file di versioni diverse. */
  const impronta = improntaAsset();
  const pagina = nome => readFileSync(join(PUBLIC_DIR, nome + '.html'), 'utf8')
    .replace(/((?:src|href)=")\/(?=(?:js|css)\/)/g, `$1/v/${impronta}/`);
  const inviaPagina = (res, nome) => res.set('Cache-Control', 'no-cache').type('html').send(pagina(nome));

  const app = express();
  app.disable('x-powered-by');
  /* il valore va passato com'è: con due proxy davanti, `1` farebbe leggere
     come indirizzo del visitatore quello del primo proxy — e il limite sui
     tentativi tornerebbe a essere collettivo */
  if (config.trustProxy !== false) app.set('trust proxy', config.trustProxy);

  /* ---------------------------- sicurezza ---------------------------- */
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin',
      /* nessuna risorsa del sito è incorporabile altrove: le anteprime dei
         pezzi pubblicati fanno eccezione e lo dichiarano da sé */
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'geolocation=(), camera=(), microphone=(self)',
      /* Nessuno script inline: gli import di Three.js sono risolti in locale,
         quindi non serve né importmap né 'unsafe-inline'.
         Nessuna origine esterna, nemmeno per i font: caricarli da Google
         comunicherebbe l'indirizzo IP di ogni visitatore a un terzo fuori
         dall'Unione senza alcuna base giuridica. Sono vendorizzati in locale
         (scripts/vendor-fonts.js), e la CSP lo rende una regola, non un
         proposito: 'self' e basta. */
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self'",
        "worker-src 'self' blob:",
        "style-src 'self'",
        "font-src 'self'",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    });
    if (config.cookieSecure)
      res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(attachSession);

  /* ---------------------------- API ---------------------------- */
  /* Nessuna risposta API va in cache, né nel browser né in una CDN davanti al
     sito: contengono lo stato della sessione. L'unica eccezione è la scheda
     pubblica, che si dichiara cacheabile da sé perché è uguale per tutti. */
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', requireCsrf);
  app.use('/api/auth', authRouter);
  app.use('/api/designs',
    /* l'anteprima è un PNG grezzo: il parser JSON non la tocca */
    express.raw({ type: 'image/png', limit: config.maxPreviewBytes }),
    designsRouter);
  app.use('/api/public', publicRouter);
  /* informativa e cookie come dati: nessun dato personale, uguale per tutti */
  app.use('/api/legal', legalRouter);

  app.get('/api/health', (req, res) => res.json({
    ok: true,
    registrationOpen: config.allowRegistration,
    requiresVerification: config.requireVerification,
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint inesistente' }));

  /* ---------------------------- pagine ---------------------------- */
  /* /p/VRT-7K3QX è il link da stampare accanto al codice: leggibile e condivisibile */
  app.get('/p/:code', (req, res) => {
    if (!normCode(req.params.code)) return res.redirect('/vortice?codice=nonvalido');
    /* la pagina è un guscio identico per ogni codice, ma rivalidarla a ogni
       visita evita che una CDN serva una versione vecchia dopo un aggiornamento */
    inviaPagina(res, 'prodotto');
  });

  app.get(/^\/([a-z0-9-]*)(?:\.html)?$/, (req, res, next) => {
    const nome = req.params[0] || 'index';
    if (!existsSync(join(PUBLIC_DIR, nome + '.html'))) return next();
    inviaPagina(res, nome);
  });

  const statici = express.static(PUBLIC_DIR, {
    setHeaders(res, filePath){
      /* Three.js vendorizzato è immutabile: cambia solo cambiando versione */
      if (filePath.includes(`${sep}vendor${sep}`))
        return res.set('Cache-Control', 'public, max-age=31536000, immutable');
      /* I solidi dell'Officina si combinano in WebAssembly, che la CSP blocca.
         Un Worker segue la CSP della PROPRIA risposta, non quella della pagina:
         il permesso sta su questo solo file e autorizza la compilazione di
         WebAssembly, non eval() di JavaScript. */
      if (filePath === OFFICINA_WORKER)
        res.set('Content-Security-Policy',
          "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'");
      /* Con l'impronta giusta il contenuto non può cambiare. In sviluppo sì,
         perché i file si modificano a server acceso: lì si rivalida. */
      if (res.locals.versione === impronta && config.isProd)
        return res.set('Cache-Control', 'public, max-age=31536000, immutable');
      /* impronta di un'altra versione (una pagina rimasta aperta): si risponde
         con il file attuale, ma nessuno deve conservarlo sotto quel nome */
      if (res.locals.versione && res.locals.versione !== impronta)
        return res.set('Cache-Control', 'no-store');
      /* senza impronta: indirizzi vecchi o digitati a mano */
      if (/\.(js|css)$/.test(filePath)) return res.set('Cache-Control', 'public, no-cache');
      res.set('Cache-Control', 'public, max-age=3600, must-revalidate');
    },
  });
  app.use('/v/:versione', (req, res, next) => {
    if (!/^\/(js|css)\//.test(req.url)) return next();
    res.locals.versione = req.params.versione;
    statici(req, res, next);
  });
  app.use(statici);

  app.use((req, res) => {
    if (req.accepts('html')) return inviaPagina(res.status(404), '404');
    res.status(404).type('txt').send('Non trovato');
  });

  /* ---------------------------- errori ---------------------------- */
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.too.large')
      return res.status(413).json({ error: 'Richiesta troppo grande' });
    if (err?.type === 'entity.parse.failed')
      return res.status(400).json({ error: 'Richiesta non leggibile' });
    /* originalUrl porterebbe nel log il token di conferma o di reimpostazione
       (è una credenziale) e l'eventuale codice cercato: si registra il solo
       percorso, che basta a capire dove si è rotto qualcosa. */
    console.error('[errore]', req.method, req.path, err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Errore interno del server' });
  });

  return app;
}
