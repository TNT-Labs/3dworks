/* =====================================================================
   OFFICINA · catalogo, geometria dei pezzi, export e permessi del Worker.
   La geometria è misurata sulla mesh che finisce nel file, non su ciò che
   il motore dichiara.
   ===================================================================== */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Module from 'manifold-3d';

const dir = mkdtempSync(join(tmpdir(), 'vortice-off-'));
process.env.VORTICE_DB = join(dir, 'off.db');
process.env.NODE_ENV = 'test';
after(() => rmSync(dir, { recursive:true, force:true }));

globalThis.self = globalThis;
await import('../public/js/vcore.js');
const V = globalThis.VCore;
const C = await import('../public/js/officina/catalogo.js');
const G = await import('../public/js/officina/geometria.js');
const { ricetta } = await import('../public/js/officina/ricetta.js');

const wasm = await Module();
wasm.setup();
const officina = G.creaOfficina(wasm);

const con = (fam, valori = {}) => Object.entries(valori).reduce((s, [k, v]) => C.imposta(s, k, v), C.nuovoStato(fam));
function costruisci(s, opt){
  const r = officina.costruisci(s, opt);
  assert.ok(r.ok, `${C.codifica(s)} → ${r.errori}`);
  for (const p of r.parti){
    const c = V.validateMesh(p.pos, p.ind, p.volume);
    assert.ok(c.ok, `${p.nome}: ${c.errors} (${C.codifica(s)})`);
    assert.ok(c.volErr < 1e-3, `${p.nome}: volume della mesh diverso da quello del solido`);
    let z0 = Infinity; for (let i = 2; i < p.pos.length; i += 3) z0 = Math.min(z0, p.pos[i]);
    assert.ok(Math.abs(z0) < 1e-4, `${p.nome} non appoggia sul piatto`);
  }
  return r;
}
const vicino = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≠ ${b} ± ${tol}`);

/* ================= catalogo ================= */

test('le misure M danno le quote di norma, le altre stanno in mezzo', () => {
  const m8 = C.norma(8);
  assert.deepEqual([m8.passo, m8.chiave, m8.dadoH, m8.brugola, m8.ronForo], [1.25, 13, 6.8, 6, 8.4]);
  const nove = C.norma(9);
  assert.ok(nove.chiave > 13 && nove.chiave < 16 && nove.passo > 1.25 && nove.passo < 1.5);
  assert.ok(C.norma(1).chiave < 3.2 && C.norma(100).chiave > 95);
});

test('le quote derivate seguono il diametro, quelle scritte a mano no', () => {
  let s = C.imposta(C.nuovoStato('vite'), 'testaH', 9);
  s = C.imposta(s, 'd', 12);
  assert.equal(s.p.testaD, 18);
  assert.equal(s.p.passo, 1.75);
  assert.equal(s.p.testaH, 9, 'la quota scritta a mano resta');
  /* scegliere una testa a brugola porta con sé impronta, chiave e profondità */
  s = con('vite', { testa:'cilindrica' });
  assert.deepEqual([s.p.impronta, s.p.chiave, s.p.testaD, s.p.testaH], ['esagono', 6, 13, 8]);
  assert.equal(con('vite', { L:55 }).p.Lf, 55, 'filettata tutta finché non si dice altro');
  assert.equal(C.impostaMisura(con('vite', { Lf:10 }), 10).p.Lf, 10);
});

test('ogni stato sopravvive al link, e un link storpiato non rompe nulla', () => {
  for (const f of C.FAMIGLIA_KEYS){
    const s = C.nuovoStato(f);
    assert.deepEqual(C.decodifica('#' + C.codifica(s)), s, f);
  }
  for (const l of ['', 'o=2&f=vite', 'o=1&f=constructor', 'o=1&f=__proto__', 'v=1&h=185']) assert.equal(C.decodifica(l), null, l);
  const s = C.decodifica('o=1&f=vite&d=1e9&L=-4&passo=ciao&testa=boh&copie=2.6');
  assert.deepEqual([s.p.d, s.p.L, s.p.passo, s.p.testa, s.p.copie], [100, .5, 1.25, 'esagonale', 3]);
  const l = C.decodifica('o=1&f=libero&s=constructor_x_9&s=cil_meno_1e9' + '&s=box'.repeat(60));
  assert.equal(l.solidi.length, C.SOLIDI_MAX);
  assert.deepEqual([l.solidi[0].tipo, l.solidi[0].op, l.solidi[1].a], ['box', 'piu', 250]);
});

test('i pezzi impossibili vengono rifiutati con un motivo', () => {
  const no = (fam, v, re) => assert.match(C.verifica(con(fam, v)).errori.join(' '), re);
  no('vite', { testaD:7 }, /più larga del gambo/);
  no('vite', { passo:8 }, /Passo troppo grande/);
  no('vite', { d:100, passo:.4 }, /Passo troppo fine/);
  no('vite', { L:240, d:20 }, /stampante arriva/);
  no('vite', { testa:'cilindrica', chiave:12.9 }, /attorno alla brugola|fra brugola/);
  no('dado', { s:8 }, /troppo stretto.*più di 8,3 mm/);
  no('vite', { conDado:true, dadoS:8 }, /troppo stretto/);
  no('rondella', { foro:20 }, /fra foro/);
  no('piastra', { nx:20 }, /fra un foro/);
  no('ingranaggio', { foroD:60 }, /fondo dei denti/);
  no('scatola', { t:20, Y:30 }, /pareti riempiono/);
  assert.match(C.verifica({ ...C.nuovoStato('libero'), solidi:[] }).errori.join(), /almeno un solido/);
  assert.match(officina.costruisci(con('vite', { d:30, copie:20 })).errori.join(), /Sul piatto servono/);
});

/* ================= geometria ================= */

test('ogni famiglia e ogni variante escono chiuse e appoggiate sul piatto', () => {
  for (const f of C.FAMIGLIA_KEYS){
    costruisci(C.nuovoStato(f), { taglio:true });
    for (const c of C.campiDi(f)){
      if (c.t === 'sel') for (const [v] of c.opts) costruisci(con(f, { [c.k]:v }));
      if (c.t === 'si') costruisci(con(f, { [c.k]:!c.def }));
    }
  }
});

test('dalla M1,6 alla M64 vite e dado hanno le misure chieste', () => {
  for (const d of C.MISURE){
    const r = costruisci(C.impostaMisura(con('vite', { L:Math.min(180, d * 3), conDado:true }), d));
    const n = C.norma(d);
    vicino(r.parti[0].Y, n.chiave, .02, `chiave M${d}`);
    vicino(r.parti[0].Z, Math.min(180, d * 3) + n.testaH, .01, `altezza M${d}`);
    vicino(r.parti[1].Z, n.dadoH, .01, `dado M${d}`);
  }
});

test('un diametro qualsiasi va bene quanto una misura M', () => {
  const r = costruisci(con('vite', { d:9.3, L:41.5, Lf:20, testa:'nessuna' }));
  vicino(r.parti[0].X, 9.3 - .2, .02, 'diametro meno il gioco sui due lati');
  vicino(r.parti[0].Z, 41.5, .001, 'lunghezza');
});

test('un dado si può fare piccolo quanto si vuole, fino a mezzo millimetro', () => {
  for (const d of [.5, .8, 1, 1.6, 2, 3, 5]) for (const tipo of ['esagonale', 'quadro', 'flangiato', 'cieco', 'zigrinato', 'farfalla']){
    const r = costruisci(con('dado', { d, tipo }));
    if (tipo === 'esagonale' && d < 5) assert.ok(r.parti[0].X < 10);
  }
  const mini = costruisci(con('dado', { d:.5, m:.5 }));
  vicino(mini.parti[0].Z, .5, 1e-4, 'altezza');
  assert.match(mini.avvisi.join(), /ugello più piccolo/);
  /* un dado M8 alto mezzo millimetro ha ancora un filetto, non un foro svasato */
  const s = con('dado', { m:.5 }), f = C.profiloFiletto(s.p, true), { pos } = costruisci(s).parti[0];
  let rMin = Infinity; for (let i = 0; i < pos.length; i += 3) rMin = Math.min(rMin, Math.hypot(pos[i], pos[i+1]));
  vicino(rMin, f.rMin, .02, 'cresta del filetto interno');
  for (const d of [.5, 1, 2]) for (const testa of ['esagonale', 'cilindrica', 'svasata', 'nessuna'])
    costruisci(con('vite', { d, L:3 * d, testa, gioco:.02 }));
});

test('ogni dado si può fare alto da mezzo millimetro in su, qualunque sia il diametro', () => {
  for (const d of [3, 6.35, 8, 20, 48]) for (const m of [.5, 1, 3, 9.5])
    for (const tipo of ['esagonale', 'quadro', 'flangiato', 'zigrinato', 'cieco', 'farfalla']){
      const r = costruisci(con('dado', { d, tipo, m }));
      if (!['cieco', 'farfalla'].includes(tipo)) vicino(r.parti[0].Z, m, 1e-3, `${tipo} Ø${d}`);
    }
  /* anche il dado abbinato alla vite */
  const v = con('vite', { d:6.35, conDado:true });
  assert.equal(v.p.dadoH, 5.56);
  vicino(costruisci(C.imposta(v, 'dadoH', .5)).parti[1].Z, .5, 1e-3);
  assert.equal(C.decodifica('o=1&f=vite&d=20&conDado=1').p.dadoH, 18, 'i link senza altezza prendono la norma');
});

test('larghezza, altezza e filetto del dado si decidono uno per uno', () => {
  for (const tipo of ['esagonale', 'quadro', 'zigrinato']){
    let s = con('dado', { tipo, s:25, m:4 });
    for (const [d, passo] of [[6, 1], [10, 1.5], [6.35, 1.27]]){
      s = C.impostaMisura(s, d, passo);
      assert.deepEqual([s.p.d, s.p.passo, s.p.s, s.p.m], [d, passo, 25, 4], 'il filetto non tocca le misure scelte');
      const { Y, Z } = costruisci(s).parti[0];
      vicino(Y, 25, .1, tipo); vicino(Z, 4, 1e-3);
    }
    assert.equal(C.fuoriNorma(s), true);
    const n = C.ripristina(s);
    assert.equal(C.fuoriNorma(n), false);
    assert.equal(n.p.m, 5.56);
  }
  const v = costruisci(C.impostaMisura(con('vite', { conDado:true, dadoS:30, dadoH:3 }), 12));
  vicino(v.parti[1].Y, 30, .02, 'dado abbinato'); vicino(v.parti[1].Z, 3, 1e-3);
});

test('gli O-ring hanno interno e sezione chiesti, pieni e in flessibile', () => {
  for (const { v } of C.ORING.flatMap(([, l]) => l)) for (const forma of ['tonda', 'quadra']){
    const s = con('oring', { ...v, forma }), { X, Z, pos } = costruisci(s).parti[0];
    vicino(X, v.di + 2 * v.s, .05, 'esterno');
    vicino(Z, v.s - (forma === 'tonda' ? s.p.base : 0), .02, 'altezza');
    let r = Infinity; for (let i = 0; i < pos.length; i += 3) r = Math.min(r, Math.hypot(pos[i], pos[i+1]));
    vicino(2 * r, v.di, .05, 'interno');
  }
  const voci = C.ORING.flatMap(([, l]) => l.map(q => q.t));
  for (const t of ['014 · 12,42 × 1,78', '112 · 12,37 × 2,62', '214 · 24,99 × 3,53', '028 · 34,65 × 1,78', '222 · 37,69 × 3,53']) assert.ok(voci.includes(t), t);
  for (const q of [{ di:.5, s:1 }, { di:180, s:20 }, { base:0 }]) costruisci(con('oring', q), { taglio:true });
  assert.match(C.verifica(con('oring', { base:2 })).errori.join(), /spianatura/);
  const R = ricetta(V.RECIPE, costruisci(con('oring')).parti[0]);
  assert.deepEqual([R.infill, R.pattern, R.seam], [100, 'concentric', 'random']);
  assert.ok(R.walls * 2 * R.width >= 3);
  assert.equal(C.materiale(con('oring', { mat:'tpa' })).nome, 'TPA');
  assert.equal(C.materiale(con('dado')).nome, 'PETG');
});

test('i copriscatola hanno placca e interassi della scatola scelta', () => {
  for (const [scatola, q] of Object.entries(C.SCATOLE)) for (const extra of [{}, { incastro:true }, { viti:'0', incastro:true, nCavi:1, c1d:20 }, { viti:'4' }]){
    const s = con('placca', { scatola, ...extra });
    const r = costruisci(s, { taglio:true });
    vicino(r.parti[0].X, q.X, .02, scatola); vicino(r.parti[0].Y, q.Y, .02, scatola);
    vicino(r.parti[0].Z, s.p.incastro ? 11 : 3, 1e-3, scatola);
    assert.deepEqual(C.decodifica(C.codifica(s)), s);
    assert.equal(r.avvisi.some(a => /stima/.test(a)), !q.certo && s.p.viti !== '0', scatola);
  }
  assert.deepEqual(['s503', 's504', 'tonda'].map(k => C.SCATOLE[k].ix), [83.5, 108.5, 60]);
  assert.deepEqual(C.vitiPlacca(con('placca', { scatola:'s506' }).p)[0], [50, 30]);
  /* un link salvato con le viti sbagliate della 506L si corregge da solo */
  const v = C.decodifica('o=1&f=placca&scatola=s506&X=205&Y=105&viti=2&ix=163.5&iy=80').p;
  assert.deepEqual([v.viti, v.ix, v.iy, v.X], ['4', 100, 60, 205]);
  assert.equal(C.titolo(con('placca', { scatola:'libera', X:90, Y:70 })), 'Copriscatola 90 × 70');
  /* i fori stanno davvero all'interasse: sul retro ogni foro è tondo e centrato lì */
  const { pos } = costruisci(con('placca', { asola:0, svaso:false })).parti[0];
  const xs = []; for (let i = 0; i < pos.length; i += 3) if (pos[i] > 30 && Math.hypot(pos[i] - 41.75, pos[i+1]) < 2.01) xs.push(pos[i]);
  vicino((Math.min(...xs) + Math.max(...xs)) / 2, 41.75, .01, 'mezzo interasse');
  vicino(Math.max(...xs) - Math.min(...xs), 4, .01, 'diametro');
  /* cambiare scatola riparte dalle sue quote, non da quelle scritte per l'altra */
  assert.equal(C.imposta(con('placca', { X:130 }), 'scatola', 's504').p.X, 145);
  assert.match(C.verifica(con('placca', { X:90 })).errori.join(), /viti e bordo/);
  assert.match(C.verifica(con('placca', { incastro:true, lx:125 })).errori.join(), /sporge/);
});

test('i fori dei cavi: quanti se ne vuole, dove si vuole, visti dal davanti', () => {
  /* le posizioni proposte stanno in piedi da sole, su ogni scatola */
  for (const scatola of Object.keys(C.SCATOLE)) for (const disp of ['riga', 'colonna', 'griglia']) for (const incastro of [false, true])
    for (let n = 1; n <= 4; n++){
      const s = con('placca', { scatola, incastro, nCavi:n, disp, ...Object.fromEntries([1, 2, 3, 4].map(i => [`c${i}d`, 8])) });
      const pieno = costruisci(con('placca', { scatola, incastro })).volume;
      vicino(pieno - costruisci(s).volume, n * Math.PI * 16 * 3, 3, `${scatola} ${disp} ${n}`);
      assert.deepEqual(C.decodifica(C.codifica(s)), s);
    }
  /* destra e sinistra: nel file la placca è a faccia in giù, quindi X specchiata */
  const s = con('placca', { nCavi:2, c1x:20, c1y:15, c1d:12, c2x:-10, c2y:-20, c2d:6 });
  const { pos } = costruisci(s).parti[0];
  const bordo = (x, y, r) => { let n = 0; for (let i = 0; i < pos.length; i += 3) n += Math.abs(Math.hypot(pos[i] - x, pos[i+1] - y) - r) < .01; return n; };
  assert.ok(bordo(-20, 15, 6) > 40 && bordo(10, -20, 3) > 40);
  assert.equal(bordo(20, 15, 6), 0);
  /* una posizione scritta a mano resta, finché non si chiede di ridisporre */
  const t = C.imposta(s, 'nCavi', 3);
  assert.deepEqual([t.p.c1x, t.p.c2y], [20, -20]);
  assert.equal(C.imposta(t, 'disp', 'riga').p.c2y, 0);
  for (const [q, re] of [[{ c1x:58 }, /taglia il bordo.*X 60, Y 0/], [{ c1x:54 }, /foro cavo 1 e bordo/], [{ R:0, c1x:60, c1y:37 }, /foro cavo 1 e angolo/], [{ c1x:40 }, /foro cavo 1 e vite/],
    [{ nCavi:2, c1x:0, c2x:5 }, /fori cavo 1 e 2/], [{ incastro:true, c1y:30 }, /taglia il bordo a incastro/], [{ R:40, c1x:53, c1y:35 }, /taglia il bordo/]])
    assert.match(C.verifica(con('placca', { nCavi:1, ...q })).errori.join(), re);
  /* i link di prima: un foro solo, al centro */
  const v = C.decodifica('o=1&f=placca&scatola=s503&cavo=20');
  assert.deepEqual(C.foriCavo(v.p), [{ i:1, d:20, x:0, y:0 }]);
  assert.equal(C.decodifica('o=1&f=placca&scatola=s503&cavo=0').p.nCavi, 0);
});

test('un foro con il centro sul bordo diventa un semicerchio sul lato', () => {
  const mezzo = Math.PI * 100 / 2 * 3;
  for (const scatola of Object.keys(C.SCATOLE)) for (const incastro of [false, true]) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7]]){
    const s0 = con('placca', { scatola, incastro, smusso:0, viti:'0' }), b = C.alBordo(s0.p, x * 300, y * 300);
    const s = [['nCavi', 1], ['c1d', 20], ['c1x', b.x], ['c1y', b.y]].reduce((q, [k, v]) => C.imposta(q, k, v), s0);
    assert.ok(C.sulBordo(s.p, C.foriCavo(s.p)[0]), `${scatola} ${b.x} ${b.y}`);
    const r = costruisci(s), tolto = costruisci(s0).volume - r.volume;
    /* su un bordo curvo il ritaglio è un po' meno di mezzo cerchio */
    if (!incastro && !b.tondo && !C.SCATOLE[scatola].tondo) vicino(tolto, mezzo, 2, scatola);
    assert.ok(tolto > mezzo * .4, scatola);
    assert.deepEqual(C.decodifica(C.codifica(s)), s);
  }
  /* a destra sul muro = a sinistra nel file; con il bordo a incastro il varco è aperto fino in cima */
  const s = con('placca', { nCavi:1, c1d:30, c1x:60, incastro:true, viti:'0' }), { pos } = costruisci(s).parti[0];
  let alto = 0;
  for (let i = 0; i < pos.length; i += 3) if (pos[i] < -45.1 && Math.abs(pos[i+1]) < 10) alto = Math.max(alto, pos[i+2]);
  assert.ok(alto <= 3.01, 'nessun pezzo di bordo sospeso sopra il varco');
  /* resta sul lato se la placca si allarga, e se si aggiungono fori */
  let t = C.imposta(s, 'X', 130);
  assert.deepEqual([t.p.c1x, t.p.c1y], [65, 0]);
  t = C.imposta(C.imposta(t, 'nCavi', 2), 'disp', 'griglia');
  const tondo = ['c1x', 'nCavi', 'X'].reduce((q, k, i) => C.imposta(q, k, [42.5, 2, 90][i]), con('placca', { scatola:'tonda', nCavi:1 }));
  assert.ok(C.sulBordo(tondo.p, C.foriCavo(tondo.p)[0]));
  /* la placca copre il muro attorno alla scatola: se il varco non arriva al vano lo dice */
  assert.match(C.verifica(con('placca', { nCavi:1, c1x:60 })).avvisi.join(), /si apre sul muro.*9 mm.*oltre 18 mm/);
  assert.doesNotMatch(C.verifica(con('placca', { nCavi:1, c1d:24, c1x:60, viti:'0' })).avvisi.join(), /si apre sul muro/);
});

test('le misure in pollici UNC e UNF hanno quote americane, non metriche arrotondate', () => {
  const quarto = C.impostaMisura(con('vite', { conDado:true, conRondella:true, L:25.4 }), 6.35, 1.27);
  assert.deepEqual([quarto.p.passo, quarto.p.testaD, quarto.p.testaH], [1.27, 11.11, 3.97]);
  assert.equal(C.titolo(quarto), 'Vite 1/4"-20 UNC × 25,4');
  const r = costruisci(quarto);
  vicino(r.parti[0].Y, 11.11, .02, 'chiave da 7/16"');
  vicino(r.parti[1].Z, 5.56, .01, 'dado da 7/32"');
  assert.deepEqual(r.parti.map(p => p.nome).slice(1), ['Dado 1/4"-20 UNC', 'Rondella 1/4"-20 UNC']);
  assert.equal(C.nomeFile(quarto, 'stl'), 'officina-vite-1-4-20-uncx25.4.stl');
  /* scrivere a mano 6,35 porta alle stesse quote */
  assert.equal(C.titolo(con('vite', { d:6.35 })), 'Vite 1/4"-20 UNC × 30');
  assert.equal(C.titolo(con('vite', { d:6.35, passo:1 })), 'Vite Ø6,35 × 30');
  assert.deepEqual([25.4, 31.75, 12.7, 30].map(C.frazione), ['1"', '1 1/4"', '1/2"', null]);
  for (const q of C.POLLICI) for (const s of q.serie) for (const testa of ['esagonale', 'cilindrica', 'svasata']){
    const v = C.impostaMisura(con('vite', { testa, L:40, conDado:testa === 'esagonale' }), q.d, s.passo);
    assert.deepEqual(C.decodifica(C.codifica(v)), v);
    assert.equal(C.titolo(v), `Vite ${q.nome}-${s.tpi} ${s.tipo} × 40`);
    costruisci(v);
  }
});

test('il filetto ha passo, diametri e verso richiesti', () => {
  for (const verso of ['dx', 'sx']){
    const p = { ...con('vite', { testa:'nessuna', d:10, L:30, gioco:0, verso }).p };
    const { pos } = costruisci({ fam:'vite', p, solidi:[] }).parti[0];
    const { rMax, rMin } = C.profiloFiletto(p, false);
    vicino(2 * rMax, 10, 1e-9); vicino(2 * rMin, 10 - 1.22687 * 1.5, 1e-3, 'nocciolo ISO');
    /* creste lontane dalle punte: z modulo passo cresce con l'angolo (destro)
       di un passo a giro, o cala (sinistro). Per ogni vertice la fase residua
       deve valere uno dei due bordi della cresta */
    const s = verso === 'dx' ? 1 : -1, fasi = new Set();
    let n = 0;
    for (let i = 0; i < pos.length; i += 3){
      if (pos[i+2] < 5 || pos[i+2] > 25 || Math.hypot(pos[i], pos[i+1]) < rMax - .001) continue;
      const giro = Math.atan2(pos[i+1], pos[i]) / (2 * Math.PI);
      const f = ((pos[i+2] / 1.5 - s * giro) % 1 + 1) % 1;
      fasi.add(Math.round(f * 100) % 100); n++;
    }
    assert.ok(n > 500, 'creste trovate');
    assert.ok(fasi.size <= 4, `${verso}: le creste stanno su un'elica sola (${[...fasi]})`);
  }
});

test('vite e dado si avvitano con il gioco dichiarato', () => {
  const { Manifold, Mesh } = wasm;
  for (const [d, passo, filetto, gioco] of [[8, 1.25, 'iso', .1], [20, 2.5, 'iso', .2], [20, 4, 'trap', .15]]){
    const p = { d, passo, filetto, gioco };
    const asta = interno => {
      const f = C.profiloFiletto(p, interno), g = G.meshFiletto(f, passo, passo * 4, 64);
      return { m:new Manifold(new Mesh({ numProp:3, vertProperties:g.pos, triVerts:g.ind })), centro: f.fondo + f.fianco + f.cresta / 2 };
    };
    const v = asta(false), n = asta(true);
    const vite = v.m.translate(0, 0, n.centro - v.centro).trimByPlane([0, 0, 1], 0).trimByPlane([0, 0, -1], -passo * 3);
    const dado = Manifold.cylinder(passo * 3, d, d, 64).subtract(n.m);
    vicino(vite.intersect(dado).volume(), 0, 1e-6, 'interferenza');
    vicino(dado.minGap(vite, 2), 2 * gioco, .012, `gioco Ø${d}`);
  }
});

test('la sezione è un mezzo pezzo pieno, non un guscio aperto', () => {
  const { parti: [q] } = costruisci(con('vite', { testa:'cilindrica' }), { taglio:true });
  const c = V.validateMesh(q.sezione.pos, q.sezione.ind);
  assert.ok(c.ok, c.errors.join());
  vicino(c.vol / q.volume, .5, .01);
  let x = -Infinity; for (let i = 0; i < q.sezione.pos.length; i += 3) x = Math.max(x, q.sezione.pos[i]);
  vicino(x, 0, .01, 'taglio sull\'asse');
});

test('le copie stanno sul piatto senza toccarsi', () => {
  const r = costruisci(con('vite', { conDado:true, conRondella:true, copie:8 }));
  assert.equal(r.piatto.posti.length, 24);
  const box = r.piatto.posti.map(q => ({ ...q, X:r.parti[q.i].X / 2, Y:r.parti[q.i].Y / 2 }));
  for (const [i, a] of box.entries()){
    assert.ok(Math.abs(a.x) + a.X <= 105.01 && Math.abs(a.y) + a.Y <= 105.01, 'dentro il piatto');
    for (const b of box.slice(i + 1))
      assert.ok(Math.abs(a.x - b.x) >= a.X + b.X + 5.9 || Math.abs(a.y - b.y) >= a.Y + b.Y + 5.9, 'pezzi separati');
  }
});

test('pezzo libero: volume esatto, ordine delle operazioni, supporti e corpi staccati', () => {
  const lib = (...solidi) => ({ fam:'libero', p:{}, solidi:solidi.map(C.sanaSolido) });
  const box = { tipo:'box', op:'piu', a:20, b:20, c:10 };
  vicino(costruisci(lib(box, { tipo:'box', op:'meno', a:10, b:10, c:10 })).volume, 3000, .01);
  /* togliere e poi aggiungere non è aggiungere e poi togliere */
  vicino(costruisci(lib(box, { tipo:'box', op:'meno', a:10, b:10, c:10 }, { tipo:'box', op:'piu', a:4, b:4, c:10 })).volume, 3160, .01);
  assert.equal(costruisci(lib(box)).supporti, false);
  const fungo = costruisci(lib({ tipo:'cil', op:'piu', a:8, c:20 }, { ...box, z:20 }));
  assert.equal(fungo.supporti, true, 'una testa piatta su un gambo vuole i supporti');
  assert.equal(costruisci(lib(box, { tipo:'filetto', op:'piu', a:12, b:1.75, c:20, z:10 })).supporti, false, 'un filetto no');
  assert.match(costruisci(lib(box, { ...box, x:50 })).avvisi.join(), /2 corpi separati/);
  assert.match(officina.costruisci(lib(box, { ...box, op:'meno' })).errori.join(), /Non resta nulla/);
  assert.equal(C.verifica(lib({ ...box, op:'meno' })).errori.length, 1);
});

/* ================= export e permessi ================= */

test('il 3MF porta la ricetta del pezzo e i supporti solo quando servono', () => {
  const r = costruisci(C.nuovoStato('vite'));
  const R = ricetta(V.RECIPE, r.parti[0], false);
  assert.equal(R.layer, .12, 'strato fine sul passo fine');
  assert.ok(R.walls >= 6 && R.infill >= 50);
  assert.equal(ricetta(V.RECIPE, costruisci(con('vite', { d:20 })).parti[0]).layer, V.RECIPE.layer);
  assert.equal(R.support, false);
  assert.equal(V.RECIPE.support, undefined, 'la ricetta del vaso non cambia');
});

test('solo il Worker dell\'Officina può compilare WebAssembly', async () => {
  const { createApp } = await import('../server/app.js');
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try{
    const csp = async p => {
      const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`);
      assert.equal(r.status, 200, p);
      return r.headers.get('content-security-policy');
    };
    const w = await csp('/js/officina/worker.js');
    assert.match(w, /script-src 'self' 'wasm-unsafe-eval'/);
    assert.ok(!/'unsafe-eval'|unsafe-inline|https?:/.test(w));
    for (const p of ['/officina.html', '/officina', '/studio.html', '/js/officina.js', '/vendor/manifold/manifold.wasm'])
      assert.ok(!(await csp(p)).includes('wasm-unsafe-eval'), p);
  } finally { server.close(); }
});

test('un aggiornamento di js e css si vede subito, senza riscaricare ciò che non cambia', async () => {
  const { createApp } = await import('../server/app.js');
  const server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  try{
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const p of ['/js/officina.js', '/js/officina/catalogo.js', '/js/officina/worker.js', '/css/officina.css']){
      const r = await fetch(base + p);
      assert.equal(r.headers.get('cache-control'), 'public, no-cache', p);
      const etag = r.headers.get('etag');
      assert.equal((await fetch(base + p, { headers:{ 'if-none-match':etag, 'cache-control':'max-age=0' } })).status, 304, p);
    }
    assert.match((await fetch(base + '/vendor/manifold/manifold.js')).headers.get('cache-control'), /immutable/);
    /* le pagine chiedono i file sotto l'impronta della versione */
    const { config } = await import('../server/lib/config.js');
    const cc = async p => { const r = await fetch(base + p); assert.equal(r.status, 200, p);
      assert.deepEqual(r.headers.getSetCookie(), [], p); return r.headers.get('cache-control'); };
    for (const p of ['/', '/officina', '/officina.html', '/studio.html', '/p/VRT-00000', '/non-esiste']){
      const h = await (await fetch(base + p, { headers:{ accept:'text/html' } })).text();
      assert.match(h, /"\/v\/[0-9a-f]{12}\/css\/base\.css"/, p);
      assert.doesNotMatch(h, /"\/(js|css)\//, p);
    }
    const v = (await (await fetch(base + '/officina')).text()).match(/\/v\/[0-9a-f]{12}/)[0];
    assert.equal(await cc(v + '/js/officina/worker.js'), config.isProd ? 'public, max-age=31536000, immutable' : 'public, no-cache');
    assert.match((await fetch(base + v + '/js/officina/worker.js')).headers.get('content-security-policy'), /wasm-unsafe-eval/);
    assert.equal(await cc('/v/000000000000/js/officina.js'), 'no-store', "l'impronta di un'altra versione non si conserva");
    assert.equal((await fetch(base + v + '/officina.html')).status, 404);
    assert.equal((await fetch(base + v + '/js/../../../package.json')).status, 404);
    /* un indirizzo assoluto in un modulo salterebbe l'impronta */
    const { readdirSync, readFileSync } = await import('node:fs');
    for (const d of ['js', 'css']) for (const f of readdirSync('public/' + d, { recursive:true }).filter(f => /\.(js|css)$/.test(f)))
      assert.doesNotMatch(readFileSync(`public/${d}/${f}`, 'utf8'), /['"`]\/(js|css)\//, f);
  } finally { server.close(); }
});
