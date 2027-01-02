/* =====================================================================
   OFFICINA · geometria dei pezzi.
   I solidi si combinano con Manifold (WebAssembly): somme, sottrazioni e
   intersezioni escono chiuse per costruzione, qualunque misura si scelga.
   Il filetto è costruito qui, vertice per vertice sull'elica: le creste sono
   spigoli veri della mesh, non una scaletta approssimata.
   Z in alto, pezzo appoggiato a z = 0. Nessun DOM: gira nel Worker e nei test.
   ===================================================================== */
import { BORDO, FAMIGLIE, PIATTO, SOLIDI, altezzaTesta, haFori, norma, nuovoStato, profiloFiletto,
         raggioBombata, svasoD, verifica, titolo, it, sigla } from './catalogo.js';

const TAU = Math.PI * 2;
const MARGINE = 5, SPAZIO = 6;
export const TRIANGOLI_MAX = 1_500_000;

/** Lati di un cerchio: multiplo di 8, freccia sotto i 5 centesimi. */
const lati = r => Math.min(160, Math.max(40, Math.ceil(TAU / Math.acos(1 - Math.min(.5, .02 / Math.max(r, .05))) / 8) * 8));

/**
 * Mesh di un'asta filettata che copre almeno z ∈ [0, L], chiusa agli estremi.
 * Per ogni passo ci sono quattro linee d'elica (inizio e fine del fondo,
 * inizio e fine della cresta); i tappi sono ventagli verso l'asse. Va poi
 * tagliata alle quote giuste da chi la usa.
 */
export function meshFiletto(f, passo, L, N){
  const giri = Math.ceil(L / passo) + 3, S = N * giri, z0 = -1.5 * passo;
  const fr = [0, f.fondo, f.fondo + f.fianco, f.fondo + f.fianco + f.cresta];
  const raggi = [f.rMin, f.rMin, f.rMax, f.rMax], B = 4;
  /* la linea 0 prosegue di un giro oltre le altre: è lo stesso punto che
     chiude l'ultimo passo, quindi i suoi vertici sono S+N+1 */
  const n0 = S + N + 1, n = n0 + (B - 1) * (S + 1);
  const pos = new Float32Array((n + 2) * 3);
  const id = (s, b) => b === B ? s + N : b === 0 ? s : n0 + (b - 1) * (S + 1) + s;
  const metti = (i, s, b) => {
    const a = (s % N) / N * TAU;
    pos[i*3] = raggi[b] * Math.cos(a); pos[i*3+1] = raggi[b] * Math.sin(a);
    pos[i*3+2] = z0 + passo * s / N + fr[b];
  };
  for (let s = 0; s < n0; s++) metti(s, s, 0);
  for (let b = 1; b < B; b++) for (let s = 0; s <= S; s++) metti(id(s, b), s, b);
  const giu = n, su = n + 1;
  pos[giu*3+2] = z0 - passo;
  pos[su*3+2] = z0 + passo * (giri + 2);
  const t = [];
  for (let s = 0; s < S; s++) for (let b = 0; b < B; b++){
    const a = id(s, b), c = id(s+1, b), d = id(s+1, b+1), e = id(s, b+1);
    t.push(a, c, e, c, d, e);
  }
  for (let s = 0; s < N; s++) t.push(giu, id(s+1, 0), id(s, 0), su, id(S+s, 0), id(S+s+1, 0));
  /* lo scalino del primo e dell'ultimo giro: nucleo verso l'asse, più il
     trapezio del dente. Un ventaglio unico si ripiegherebbe sulla cresta. */
  const scalino = (s, apice, verso) => {
    const v = [id(s, 0), id(s, 1), id(s, 2), id(s, 3), id(s, 4)];
    for (const [a, b, c] of [[apice, v[0], v[1]], [apice, v[1], v[4]], [v[1], v[2], v[3]], [v[1], v[3], v[4]]])
      verso ? t.push(a, b, c) : t.push(a, c, b);
  };
  scalino(0, giu, true);
  scalino(S, su, false);
  return { pos, ind: new Uint32Array(t) };
}

/** Contorno di una ruota a evolvente con testa e piede normali. */
export function profiloIngranaggio({ mod, z, gioco }){
  const alfa = Math.PI / 9, rp = mod * z / 2, rb = rp * Math.cos(alfa);
  const ra = rp + mod, rf = rp - 1.25 * mod;
  const inv = a => Math.tan(a) - a;
  const meta = Math.PI / (2 * z) - gioco / (2 * rp) + inv(alfa);
  const psi = r => meta - (r > rb ? inv(Math.acos(rb / r)) : 0);
  const r0 = Math.max(rb, rf), K = 8, fianco = [];
  for (let i = 0; i <= K; i++){
    const r = r0 + (ra - r0) * i / K, a = psi(r);
    if (a <= .002) break;                              // dente a punta: si ferma prima di incrociarsi
    fianco.push([r, a]);
  }
  if (rf < r0 - 1e-6) fianco.unshift([rf, psi(r0)]);
  const out = [];
  for (let k = 0; k < z; k++){
    const c = k * TAU / z, metti = (r, a) => out.push([r * Math.cos(c + a), r * Math.sin(c + a)]);
    for (const [r, a] of fianco) metti(r, -a);
    for (const [r, a] of [...fianco].reverse()) metti(r, a);
    metti(rf, Math.PI / z);
  }
  return out;
}

const poligono = (n, r, fase = 0) => Array.from({ length:n }, (_, i) => {
  const a = fase + i / n * TAU; return [r * Math.cos(a), r * Math.sin(a)]; });

function rettangolo(X, Y, R){
  const r = Math.min(R, X / 2 - .01, Y / 2 - .01), x = X / 2, y = Y / 2;
  if (r < .05) return [[-x, -y], [x, -y], [x, y], [-x, y]];
  const n = Math.max(4, lati(r) / 4), out = [];
  [[x - r, y - r], [r - x, y - r], [r - x, r - y], [x - r, r - y]].forEach(([cx, cy], q) => {
    for (let i = 0; i <= n; i++){
      const a = (q + i / n) * Math.PI / 2;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  });
  return out;
}

/**
 * @param {object} wasm  modulo Manifold già inizializzato (dopo setup())
 * @returns costruttore di pezzi; ogni chiamata libera la memoria che ha usato
 */
export function creaOfficina(wasm){
  const { Manifold, Mesh } = wasm;
  /* gli oggetti di Manifold vivono nella memoria WebAssembly e il garbage
     collector non li vede: si annotano tutti e si liberano a fine lavoro */
  let vivi = [];
  const K = m => (vivi.push(m), m);

  const cil = (r, h, z = 0, r2 = r, n = lati(Math.max(r, r2))) => K(K(Manifold.cylinder(h, r, r2, n)).translate(0, 0, z));
  const estrudi = (poli, h, z = 0) => K(K(Manifold.extrude([poli], h)).translate(0, 0, z));
  const tornito = (poli, n) => K(Manifold.revolve([poli], n));
  const unisci = l => l.length === 1 ? l[0] : K(Manifold.union(l));
  const meno = (a, ...b) => K(a.subtract(unisci(b)));
  const comune = (a, b) => K(a.intersect(b));
  const sposta = (m, x, y, z = 0) => K(m.translate(x, y, z));
  /* prisma esagonale dato fra i piani, con i piani paralleli a X */
  const esagono = (s, h, z = 0) => estrudi(poligono(6, s / Math.sqrt(3)), h, z);

  /** Asta filettata esatta fra z e z+L; `interno` = utensile per un foro. */
  function filetto(p, L, z = 0, interno = false){
    const f = profiloFiletto(p, interno), g = meshFiletto(f, p.passo, L, lati(f.rMax));
    let m = K(new Manifold(new Mesh({ numProp:3, vertProperties:g.pos, triVerts:g.ind })));
    m = K(K(m.trimByPlane([0, 0, 1], 0)).trimByPlane([0, 0, -1], -L));
    if (p.verso === 'sx') m = K(m.mirror([1, 0, 0]));
    return { m: sposta(m, 0, 0, z), f };
  }

  /** Foro filettato da z=0 a h, con invito a 45° alle estremità aperte. */
  function foroFiletto(p, h, cieco = false){
    const { m, f } = filetto(p, cieco ? h + 1 : h + 2, -1, true);
    /* su un dado sottile gli inviti non devono mangiarsi il filetto: insieme
       prendono al massimo metà dell'altezza */
    const prof = f.rMax - f.rMin, inv = Math.min(prof + Math.min(.2, prof * .3), h / 4), R = f.rMin + inv;
    const pezzi = [m, cil(R + 1, inv + 1, -1, R - inv)];
    if (cieco) pezzi.push(cil(f.rMax, f.rMax * .95, h - .01, f.rMax * .05));
    else pezzi.push(cil(R - inv, inv + 1, h - inv, R + 1));
    return unisci(pezzi);
  }

  /** Smusso a 45° sugli spigoli di un corpo prismatico, sopra e/o sotto. */
  function smussa(m, r, rFuori, h, sotto = true, sopra = true){
    const c = rFuori - r;
    if (c <= .01 || h < 2.2 * c) return m;
    const poli = [[0, 0], ...(sotto ? [[r, 0], [rFuori + .01, c + .01]] : [[rFuori + 1, 0]]),
      ...(sopra ? [[rFuori + .01, h - c - .01], [r, h]] : [[rFuori + 1, h]]), [0, h]];
    return comune(m, tornito(poli, lati(rFuori)));
  }

  function zigrinato(D, h){
    const n = Math.max(12, Math.round(Math.PI * D / Math.max(1.6, D * .08)));
    const a = Math.min(.9, Math.PI * D / n * .4), R = D / 2;
    const poli = Array.from({ length: n * 2 }, (_, i) => {
      const t = i / (2 * n) * TAU, r = i % 2 ? R - a : R; return [r * Math.cos(t), r * Math.sin(t)]; });
    return smussa(estrudi(poli, h), R - a, R, h);
  }

  function impronta(p){
    const P = p.improntaP, k = p.chiave;
    if (p.impronta === 'esagono'){
      const R = k / Math.sqrt(3);
      /* il fondo è un cono a 45°: la vite si stampa a testa in giù e un fondo
         piatto sarebbe un ponte sospeso */
      return unisci([estrudi(poligono(6, R), P + 1, -1), cil(R, R * .95, P - .001, R * .05, 6)]);
    }
    const D = p.testa === 'nessuna' ? p.d : p.testaD;
    const barra = (x, y) => K(K(Manifold.cube([x, y, P + 1], true)).translate(0, 0, (P - 1) / 2));
    return p.impronta === 'taglio' ? barra(D * 1.3, k) : unisci([barra(D * .62, k), barra(k, D * .62)]);
  }

  function testa(p){
    const h = altezzaTesta(p), R = p.testaD / 2;
    switch (p.testa){
      case 'esagonale': return smussa(esagono(p.testaD, h), R * .98, p.testaD / Math.sqrt(3), h);
      case 'cilindrica': { const c = Math.min(.06 * p.testaD, h * .2); return smussa(cil(R, h), R - c, R, h, true, false); }
      case 'svasata': return cil(R, h, 0, p.d / 2);
      case 'zigrinata': return zigrinato(p.testaD, h);
      case 'bombata': {
        const n = 16, poli = [[0, 0]];
        for (let i = 0; i <= n; i++) poli.push([raggioBombata(p, h * i / n), h * i / n]);
        poli.push([0, h]);
        return tornito(poli, lati(R));
      }
    }
  }

  /* ================= famiglie ================= */

  function vite(p){
    const senza = p.testa === 'nessuna', h = altezzaTesta(p);
    const gambo = p.L - (p.testa === 'svasata' ? h : 0), top = h + gambo;
    const Lf = Math.min(p.Lf, gambo), liscio = gambo - Lf;
    const pezzi = [];
    /* il gambo entra nella testa: le due parti si fondono in un volume solo
       invece di toccarsi lungo una faccia */
    const morso = senza ? 0 : Math.min(h * .5, 1);
    const giu = liscio > .01 ? 0 : morso;
    let { m, f } = filetto(p, Lf + giu, top - Lf - giu);
    /* invito di punta a 45°, e anche al piede quando non c'è testa */
    const c = Math.min(f.rMax - f.rMin, Lf * .4), R = f.rMax, R1 = R + 1;
    const z0 = top - Lf - giu - (liscio > .01 ? 0 : .5);
    const punta = [[0, z0], [R1, z0], [R1, top - c - 1], [R - c, top], [0, top]];
    if (senza && liscio <= .01) punta.splice(0, 2, [0, 0], [R - c, 0], [R1, c + 1]);
    m = comune(m, tornito(punta, lati(R)));
    pezzi.push(m);
    if (liscio > .01) pezzi.push(cil(R, liscio + morso + .001, h - morso));
    if (!senza) pezzi.push(testa(p));
    let s = unisci(pezzi);
    if (p.impronta !== 'nessuna') s = meno(s, impronta(p));
    return s;
  }

  function dado(p){
    const { s, m } = p, R = s / 2;
    const esa = (sotto, sopra) => smussa(esagono(s, m), R * .98, s / Math.sqrt(3), m, sotto, sopra);
    if (p.tipo === 'cieco'){
      const rd = R * .96;
      const cupola = comune(sposta(K(Manifold.sphere(rd, lati(rd))), 0, 0, m), cil(rd + 1, rd + 2, m - 1));
      return meno(unisci([esa(true, false), cupola]), foroFiletto(p, m, true));
    }
    let corpo;
    if (p.tipo === 'quadro') corpo = estrudi(rettangolo(s, s, Math.min(1, s * .05)), m);
    else if (p.tipo === 'zigrinato') corpo = zigrinato(s, m);
    else if (p.tipo === 'flangiato') corpo = unisci([esa(false, true), cil(p.flangiaD / 2, p.flangiaH)]);
    else if (p.tipo === 'farfalla'){
      const t = Math.max(Math.min(1.6, .5 * p.d), .32 * p.d), l = 1.15 * p.d, H = m * 1.7, r = Math.min(l, H) * .4;
      const xi = R * .7, xe = R + l;
      const ala = seg => {
        const asse = K(K(Manifold.cylinder(t, r, r, 48, true)).rotate(90, 0, 0));
        const base = K(K(Manifold.cube([xe - xi, t, H * .5], true)).translate((xi + xe) / 2, 0, H * .25));
        const a = K(Manifold.hull([base, sposta(asse, xe - r, 0, H - r)]));
        return seg > 0 ? a : K(a.mirror([1, 0, 0]));
      };
      /* le ali stanno fuori dal foro: il taglio del filetto le attraversa solo
         nella parte che entra nel corpo, più alta di lui */
      const libero = cil(p.d / 2 + p.gioco + .3, H + 1, m);
      corpo = meno(unisci([cil(R, m), ala(1), ala(-1)]), libero);
    }
    else corpo = esa(true, true);
    return meno(corpo, foroFiletto(p, m));
  }

  const rondella = p => meno(cil(p.esterno / 2, p.h), cil(p.foro / 2, p.h + 2, -1));

  function distanziale(p){
    let c = p.forma === 'tondo' ? cil(p.esterno / 2, p.h) : esagono(p.esterno, p.h);
    if (p.flangiaD > 0) c = unisci([c, cil(p.flangiaD / 2, p.flangiaH)]);
    return meno(c, p.foro === 'filettato' ? foroFiletto(p, p.h) : cil(p.foroD / 2, p.h + 2, -1));
  }

  const fila = (n, l, margine) => n === 1 ? [0]
    : Array.from({ length:n }, (_, i) => margine - l / 2 + i * (l - 2 * margine) / (n - 1));

  function piastra(p){
    const corpo = estrudi(rettangolo(p.X, p.Y, p.R), p.h);
    if (!haFori(p)) return corpo;
    const r = p.foroD / 2, utensili = [cil(r, p.h + 2, -1)];
    if (p.svaso){
      const R = svasoD(p) / 2;
      utensili.push(cil(r, R - r + 1, p.h - (R - r), R + 1));
    }
    const u = unisci(utensili);
    return meno(corpo, ...fila(p.nx, p.X, p.margine).flatMap(x => fila(p.ny, p.Y, p.margine).map(y => sposta(u, x, y))));
  }

  /* la L si stampa coricata sul fianco: gli strati seguono la piega e la
     staffa lavora lungo il filo, non fra uno strato e l'altro */
  function staffa(p){
    const { A, B, W, t } = p;
    let c = estrudi([[0, 0], [A, 0], [A, t], [t, t], [t, B], [0, B]], W);
    if (p.rinforzo) c = unisci([c, estrudi([[t / 2, t / 2], [A, t / 2], [A, t], [t, B], [t / 2, B]], t)]);
    if (p.n > 0){
      const z = (W + (p.rinforzo ? t : 0)) / 2, fori = [];
      const asseY = K(K(Manifold.cylinder(t + 2, p.foroD / 2, p.foroD / 2, lati(p.foroD / 2), true)).rotate(90, 0, 0));
      const asseX = K(asseY.rotate(0, 0, 90));
      for (let i = 0; i < p.n; i++){
        fori.push(sposta(asseY, t + (A - t) * (i + .5) / p.n, t / 2, z));
        fori.push(sposta(asseX, t / 2, t + (B - t) * (i + .5) / p.n, z));
      }
      c = meno(c, ...fori);
    }
    return c;
  }

  function ingranaggio(p){
    let c = estrudi(profiloIngranaggio(p), p.h);
    const mozzo = p.mozzoD > 0, H = p.h + (mozzo ? p.mozzoH : 0);
    if (mozzo) c = unisci([c, cil(p.mozzoD / 2, H - .5, .5)]);
    if (p.foroD > 0){
      const r = p.foroD / 2;
      let f = cil(r, H + 2, -1);
      /* albero a D: spianatura a un decimo del diametro dal bordo, come i 5,5/6 comuni */
      if (p.piatto) f = K(f.trimByPlane([-1, 0, 0], -(r - p.foroD * .1)));
      c = meno(c, f);
    }
    return c;
  }

  function scatola(p){
    const dentro = o => rettangolo(p.X - 2 * o, p.Y - 2 * o, Math.max(0, p.R - o));
    const out = [{ nome:'Scatola', m: meno(estrudi(dentro(0), p.Z), estrudi(dentro(p.t), p.Z, p.fondo)) }];
    if (p.coperchio){
      const o = p.t + p.gioco, h = Math.min(4, Math.max(1, (p.Z - p.fondo) * .5));
      const bordo = meno(estrudi(dentro(o), h + .5, p.fondo - .5), estrudi(dentro(o + p.t), h + 2, p.fondo - 1));
      out.push({ nome:'Coperchio', m: unisci([estrudi(dentro(0), p.fondo), bordo]) });
    }
    return out;
  }

  /* faccia a vista sul piatto: esce liscia, e smusso e svasature si stringono
     verso l'alto a 45°, senza supporti */
  function placca(p){
    const tonda = p.scatola === 'tonda', c = p.smusso, v4 = p.viti === '4';
    const sagoma = (X, Y, R, h, z) => tonda ? cil(X / 2, h, z) : estrudi(rettangolo(X, Y, R), h, z);
    let corpo = sagoma(p.X, p.Y, p.R, p.h - c, c);
    if (c > .01) corpo = K(Manifold.hull([corpo, sagoma(p.X - 2 * c, p.Y - 2 * c, Math.max(0, p.R - c), .001, 0)]));
    if (p.incastro){
      const X = p.lx - 2 * p.gioco, Y = p.ly - 2 * p.gioco;
      corpo = unisci([corpo, meno(sagoma(X, Y, 3, p.lh + .5, p.h - .5),
        sagoma(X - 2 * BORDO, Y - 2 * BORDO, 3 - BORDO, p.lh + 2, p.h - 1))]);
    }
    const fori = p.cavo > 0 ? [cil(p.cavo / 2, p.h + 2, -1)] : [];
    if (p.viti !== '0'){
      const r = p.foroD / 2, asola = m => p.asola > .01
        ? K(Manifold.hull([sposta(m, -p.asola / 2, 0), sposta(m, p.asola / 2, 0)])) : m;
      const pezzi = [asola(cil(r, p.h + 2, -1))];
      if (p.svaso){ const R = svasoD(p) / 2; pezzi.push(asola(cil(R + 1, R - r + 1, -1, r))); }
      /* il bordo a incastro lascia posto alle torrette delle viti */
      if (p.incastro) pezzi.push(asola(cil(r + 3.5, p.lh + 1, p.h)));
      const u = unisci(pezzi);
      const x = p.ix / 2, y = p.iy / 2;
      /* su una placca tonda le quattro viti stanno a croce, tutte sullo stesso cerchio */
      const posti = !v4 ? [[x, 0], [-x, 0]] : tonda ? [[x, 0], [-x, 0], [0, x], [0, -x]] : [[x, y], [-x, y], [x, -y], [-x, -y]];
      for (const [a, b] of posti) fori.push(sposta(u, a, b));
    }
    return fori.length ? meno(corpo, ...fori) : corpo;
  }

  function oring(p){
    const R = (p.di + p.s) / 2, r = p.s / 2, tonda = p.forma === 'tonda', giu = tonda ? p.base : 0;
    const sezione = tonda ? poligono(lati(r), r) : rettangolo(p.s, p.s, Math.min(.3, p.s * .1));
    const m = sposta(tornito(sezione.map(([x, y]) => [x + R, y]), lati(R + r)), 0, 0, r - giu);
    return giu > 0 ? K(m.trimByPlane([0, 0, 1], 0)) : m;
  }

  function solido(s, filettoLiscio){
    const c = s.c ?? s.a;
    let m, h = c;
    switch (s.tipo){
      case 'box': m = K(Manifold.cube([s.a, s.b, c], true)); break;
      case 'cil': m = K(Manifold.cylinder(c, s.a / 2, s.a / 2, lati(s.a / 2), true)); break;
      case 'cono': m = K(Manifold.cylinder(c, s.a / 2, s.b / 2, lati(Math.max(s.a, s.b) / 2), true)); break;
      case 'prisma': m = sposta(estrudi(poligono(s.n, s.a / 2 / Math.cos(Math.PI / s.n), Math.PI / s.n), c), 0, 0, -c / 2); break;
      case 'sfera': m = K(Manifold.sphere(s.a / 2, lati(s.a / 2))); break;
      case 'toro': m = tornito(poligono(lati(s.b / 2), s.b / 2).map(([x, y]) => [x + s.a / 2, y]), lati((s.a + s.b) / 2)); h = s.b; break;
      case 'filetto': {
        const interno = s.op === 'meno', q = { d:s.a, passo:s.b, filetto:'iso', verso:'dx', gioco:.1 };
        m = filettoLiscio ? cil(s.a / 2, c, -c / 2) : filetto(q, c, -c / 2, interno).m;
        break;
      }
    }
    if (s.rx || s.ry || s.rz) m = K(m.rotate(s.rx, s.ry, s.rz));
    return sposta(m, s.x, s.y, s.z + h / 2);
  }

  function libero(solidi, filettoLiscio = false){
    let m = null;
    for (const s of solidi){
      const q = solido(s, filettoLiscio);
      m = !m ? q : s.op === 'piu' ? K(m.add(q)) : s.op === 'meno' ? K(m.subtract(q)) : K(m.intersect(q));
    }
    if (m.isEmpty()) return m;
    /* si appoggia sul piatto e si centra: le quote restano relative fra loro */
    const { min, max } = m.boundingBox();
    return sposta(m, -(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]);
  }

  /** Area (mm²) che guarda in basso oltre 45° senza appoggiare sul piatto. */
  function sbalzi(m){
    const { vertProperties: v, triVerts: t, numProp: np } = m.getMesh();
    let area = 0;
    for (let i = 0; i < t.length; i += 3){
      const a = t[i] * np, b = t[i+1] * np, c = t[i+2] * np;
      if (Math.max(v[a+2], v[b+2], v[c+2]) < .05) continue;
      const ux = v[b]-v[a], uy = v[b+1]-v[a+1], uz = v[b+2]-v[a+2], wx = v[c]-v[a], wy = v[c+1]-v[a+1], wz = v[c+2]-v[a+2];
      const nx = uy*wz-uz*wy, ny = uz*wx-ux*wz, nz = ux*wy-uy*wx, l = Math.hypot(nx, ny, nz);
      if (l > 0 && nz / l < -.72) area += l / 2;
    }
    return area;
  }

  /** Le parti distinte che compongono il pezzo, prima di metterle sul piatto. */
  function parti(stato){
    const { fam, p, solidi } = stato;
    const uno = m => [{ nome: titolo(stato), m, stato }];
    switch (fam){
      case 'vite': {
        const out = uno(vite(p));
        const insieme = (f, extra) => {
          const s = nuovoStato(f);
          s.p.d = p.d;
          for (let i = 0; i < 2; i++) Object.assign(s.p, FAMIGLIE[f].auto(s.p));
          Object.assign(s.p, extra);
          return s;
        };
        if (p.conDado){
          /* il dado prende dalla vite tutto ciò che deve combaciare */
          const s = insieme('dado', { passo:p.passo, filetto:p.filetto, verso:p.verso, gioco:p.gioco, m:p.dadoH, s:p.dadoS });
          out.push({ nome: titolo(s), m: dado(s.p), stato: s });
        }
        if (p.conRondella){ const s = insieme('rondella', {}); out.push({ nome:`Rondella ${sigla(p)}`, m: rondella(s.p), stato: s }); }
        return out;
      }
      case 'dado': return uno(dado(p));
      case 'rondella': return uno(rondella(p));
      case 'distanziale': return uno(distanziale(p));
      case 'piastra': return uno(piastra(p));
      case 'staffa': return uno(staffa(p));
      case 'ingranaggio': return uno(ingranaggio(p));
      case 'scatola': return scatola(p);
      case 'placca': return uno(placca(p));
      case 'oring': return uno(oring(p));
      case 'libero': return uno(libero(solidi));
    }
    throw new Error('famiglia sconosciuta: ' + fam);
  }

  /** Mesh indicizzata centrata in pianta sul proprio ingombro. */
  function estrai(m){
    const { min, max } = m.boundingBox();
    const cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2;
    const g = m.getMesh(), np = g.numProp, n = g.vertProperties.length / np, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++){
      pos[i*3] = g.vertProperties[i*np] - cx; pos[i*3+1] = g.vertProperties[i*np+1] - cy; pos[i*3+2] = g.vertProperties[i*np+2] - min[2];
    }
    return { pos, ind: new Uint32Array(g.triVerts), X: max[0]-min[0], Y: max[1]-min[1], Z: max[2]-min[2] };
  }

  /**
   * Costruisce tutto ciò che va sul piatto.
   * @param {object}  stato
   * @param {boolean} taglio  aggiunge a ogni parte la mesh in sezione, piena
   */
  function costruisci(stato, { taglio = false } = {}){
    const esito = verifica(stato);
    if (esito.errori.length) return { ok:false, ...esito };
    try{
      const avvisi = [...esito.avvisi], errori = [], out = [];
      let supporti = false;
      for (const { nome, m, stato: s } of parti(stato)){
        if (m.status() !== 'NoError') throw new Error('geometria non valida (' + m.status() + ')');
        if (m.isEmpty()) return { ok:false, avvisi, errori:['Non resta nulla: le sottrazioni cancellano tutto il pezzo.'] };
        const g = estrai(m);
        const parte = { nome, ...g, volume: m.volume(), stato: s ?? stato };
        if (stato.fam === 'libero'){
          const corpi = m.decompose();
          corpi.forEach(K);
          if (corpi.length > 1) avvisi.push(`${corpi.length} corpi separati: non si toccano, si stamperanno staccati.`);
          const area = sbalzi(stato.solidi.some(q => q.tipo === 'filetto') ? libero(stato.solidi, true) : m);
          if (area > 12){ supporti = true; avvisi.push(`Sbalzi oltre 45° per ${it(Math.round(area))} mm²: servono i supporti (attivati nel 3MF).`); }
        }
        if (taglio){
          const { min, max } = m.boundingBox(), cx = (min[0] + max[0]) / 2;
          const meta = K(m.trimByPlane([-1, 0, 0], -cx - .003));
          const { pos, ind } = estrai(meta);
          /* estrai() ricentra sulla metà: si riporta sull'asse del pezzo intero */
          const b = meta.boundingBox(), dx = (b.min[0] + b.max[0]) / 2 - cx, dy = (b.min[1] + b.max[1] - min[1] - max[1]) / 2, dz = b.min[2] - min[2];
          for (let i = 0; i < pos.length; i += 3){ pos[i] += dx; pos[i+1] += dy; pos[i+2] += dz; }
          parte.sezione = { pos, ind };
        }
        out.push(parte);
      }
      const piatto = disponi(out, stato.p.copie ?? 1);
      const alto = Math.max(...out.map(q => q.Z));
      if (alto > 250) errori.push(`Alto ${it(alto)} mm: la stampante arriva a 250.`);
      if (!piatto.entra) errori.push(piatto.posti.length > 1
        ? `Sul piatto servono ${Math.ceil(piatto.X)} × ${Math.ceil(piatto.Y)} mm: riduci copie o misure.`
        : `Il pezzo misura ${it(piatto.X)} × ${it(piatto.Y)} mm: il piatto è ${PIATTO} × ${PIATTO}.`);
      const tri = piatto.posti.reduce((n, q) => n + out[q.i].ind.length / 3, 0);
      if (tri > TRIANGOLI_MAX) errori.push('Troppi triangoli per un solo file: riduci le copie.');
      return { ok: errori.length === 0, errori, avvisi, supporti, parti: out, piatto, tri,
               volume: piatto.posti.reduce((n, q) => n + out[q.i].volume, 0), Z: alto };
    } finally {
      for (const m of vivi) m.delete();
      vivi = [];
    }
  }

  return { costruisci };
}

/** Dispone le copie a scaffali, centrate sul piatto. */
export function disponi(parti, copie){
  const larghezza = PIATTO - 2 * MARGINE, file = [];
  parti.forEach((q, i) => {
    for (let k = 0; k < copie; k++){
      let f = file.at(-1);
      if (!f || f.X + SPAZIO + q.X > larghezza) file.push(f = { X:-SPAZIO, Y:0, posti:[] });
      f.posti.push({ i, k, x: f.X + SPAZIO + q.X / 2 });
      f.X += SPAZIO + q.X;
      f.Y = Math.max(f.Y, q.Y);
    }
  });
  const X = Math.max(...file.map(f => f.X)), Y = file.reduce((s, f) => s + f.Y, 0) + SPAZIO * (file.length - 1);
  const posti = [];
  let y = Y / 2;
  for (const f of file){
    for (const q of f.posti) posti.push({ i:q.i, k:q.k, x: q.x - f.X / 2, y: y - f.Y / 2 });
    y -= f.Y + SPAZIO;
  }
  /* un pezzo solo può arrivare al bordo del piatto; più pezzi tengono il margine */
  const lim = posti.length > 1 ? larghezza : PIATTO;
  return { posti, X, Y, entra: X <= lim + .01 && Y <= lim + .01 };
}
