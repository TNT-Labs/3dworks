/* =====================================================================
   OFFICINA · catalogo dei pezzi parametrici.
   Per ogni famiglia: quali misure ha, fra quali limiti, come si ricavano
   quelle normalizzate e quando il pezzo non sta in piedi. Da questa sola
   descrizione nascono il modulo della pagina, il link e la validazione: la
   geometria (geometria.js) riceve soltanto misure già dentro i limiti.
   Nessun DOM e nessun Three.js: lo stesso file gira in pagina, nel Worker
   e nei test.
   ===================================================================== */

export const OFF_V = '1';
export const PIATTO = 220, ALTEZZA_MAX = 250;
/** Sotto questo spessore un ugello da 0,4 non chiude due perimetri per lato. */
export const PARETE_OK = 1.2;
/** Sotto questo non è più un pezzo sottile, è una mesh che si buca. */
export const PARETE_MIN = .05;
export const SOLIDI_MAX = 24;
/** Numero all'italiana, al massimo due decimali. */
export const it = n => String(+Number(n).toFixed(2)).replace('.', ',');
/** Spessore del bordo a incastro dei copriscatola. */
export const BORDO = 1.6;

/* ================= misure normalizzate =================
   d · passo grosso (ISO 261) · chiave e testa esagonale (ISO 4014/4017) ·
   altezza dado (ISO 4032) · testa cilindrica e brugola (ISO 4762) ·
   rondella piana foro/esterno/spessore (ISO 7089) */
const NORME = [
  [1.6, .35, 3.2, 1.1,  1.3,  3,   1.5, 1.7,  4,   .3 ],
  [2,  .4,   4,   1.4,  1.6,  3.8, 1.5, 2.2,  5,   .3 ],
  [2.5, .45, 5,   1.7,  2,    4.5, 2,   2.7,  6,   .5 ],
  [3,  .5,   5.5, 2,    2.4,  5.5, 2.5, 3.2,  7,   .5 ],
  [4,  .7,   7,   2.8,  3.2,  7,   3,   4.3,  9,   .8 ],
  [5,  .8,   8,   3.5,  4.7,  8.5, 4,   5.3,  10,  1  ],
  [6,  1,    10,  4,    5.2,  10,  5,   6.4,  12,  1.6],
  [8,  1.25, 13,  5.3,  6.8,  13,  6,   8.4,  16,  1.6],
  [10, 1.5,  16,  6.4,  8.4,  16,  8,   10.5, 20,  2  ],
  [12, 1.75, 18,  7.5,  10.8, 18,  10,  13,   24,  2.5],
  [14, 2,    21,  8.8,  12.8, 21,  12,  15,   28,  2.5],
  [16, 2,    24,  10,   14.8, 24,  14,  17,   30,  3  ],
  [20, 2.5,  30,  12.5, 18,   30,  17,  21,   37,  3  ],
  [24, 3,    36,  15,   21.5, 36,  19,  25,   44,  4  ],
  [30, 3.5,  46,  18.7, 25.6, 45,  22,  31,   56,  4  ],
  [36, 4,    55,  22.5, 31,   54,  27,  37,   66,  5  ],
  [42, 4.5,  65,  26,   34,   63,  32,  45,   78,  8  ],
  [48, 5,    75,  30,   38,   72,  36,  52,   92,  8  ],
  [64, 6,    95,  40,   51,   96,  46,  70,   115, 10 ],
];
const COL = ['d', 'passo', 'chiave', 'testaH', 'dadoH', 'cilD', 'brugola', 'ronForo', 'ronEst', 'ronH'];
export const MISURE = NORME.map(r => r[0]);

/* Misure in pollici. Il profilo a 60° è lo stesso del metrico; cambiano
   diametri, filetti per pollice (UNC grosso, UNF fine) e quote di testa e dado:
   viti ASME B18.2.1 · dadi B18.2.2 · brugole B18.3 · rondelle SAE.
   nome · Ø · UNC · UNF · chiave, testa · chiave e altezza dado · Ø testa cilindrica ·
   brugola per testa cilindrica, svasata o bombata, grano · rondella foro, esterno, spessore */
const POLLICI_IN = [
  ['#8',   .164,  32, 36, 1/4,     .110,  11/32,   .130,  .270,  9/64, 3/32, 5/64, 3/16,  7/16,  .049],
  ['#10',  .190,  24, 32, 5/16,    .120,  3/8,     .130,  .312,  5/32, 1/8,  3/32, 7/32,  1/2,   .049],
  ['1/4',  1/4,   20, 28, 7/16,    5/32,  7/16,    7/32,  3/8,   3/16, 5/32, 1/8,  9/32,  5/8,   .065],
  ['5/16', 5/16,  18, 24, 1/2,     13/64, 1/2,     17/64, 15/32, 1/4,  3/16, 5/32, 11/32, 11/16, .065],
  ['3/8',  3/8,   16, 24, 9/16,    15/64, 9/16,    21/64, 9/16,  5/16, 7/32, 3/16, 13/32, 13/16, .065],
  ['7/16', 7/16,  14, 20, 5/8,     9/32,  11/16,   3/8,   21/32, 3/8,  1/4,  7/32, 15/32, 59/64, .065],
  ['1/2',  1/2,   13, 20, 3/4,     5/16,  3/4,     7/16,  3/4,   3/8,  5/16, 1/4,  17/32, 17/16, .095],
  ['5/8',  5/8,   11, 18, 15/16,   25/64, 15/16,   35/64, 15/16, 1/2,  3/8,  5/16, 21/32, 21/16, .095],
  ['3/4',  3/4,   10, 16, 9/8,     15/32, 9/8,     41/64, 9/8,   5/8,  1/2,  3/8,  13/16, 47/32, .134],
  ['7/8',  7/8,   9,  14, 21/16,   35/64, 21/16,   3/4,   21/16, 3/4,  9/16, 1/2,  15/16, 7/4,   .134],
  ['1',    1,     8,  12, 3/2,     39/64, 3/2,     55/64, 3/2,   3/4,  5/8,  9/16, 17/16, 2,     .134],
];
const inMm = v => +(v * 25.4).toFixed(3), quotaMm = v => +(v * 25.4).toFixed(2);
export const POLLICI = POLLICI_IN.map(([nome, d, unc, unf, chiave, testaH, dadoS, dadoH, cilD, brugola, brugolaBassa, brugolaGrano, ronForo, ronEst, ronH]) => ({
  nome: nome[0] === '#' ? nome : nome + '"', d: inMm(d),
  serie: [['UNC', unc], ['UNF', unf]].map(([tipo, tpi]) => ({ tipo, tpi, passo: inMm(1 / tpi) })),
  quote: { d: inMm(d), passo: inMm(1 / unc),
    ...Object.fromEntries(Object.entries({ chiave, testaH, dadoS, dadoH, cilD, brugola, brugolaBassa, brugolaGrano,
      ronForo, ronEst, ronH }).map(([k, v]) => [k, quotaMm(v)])) },
}));
const pollice = d => POLLICI.find(q => q.d === d);

export const arr = (v, passo = .1) => +(Math.round(v / passo) * passo).toFixed(3);

/** Quote per un diametro qualsiasi: esatte sulle misure M, interpolate fra due
    misure, in proporzione fuori tabella. */
export function norma(d){
  const inPollici = pollice(d);
  if (inPollici) return { ...inPollici.quote };
  const n = NORME.length;
  const out = {};
  let i = 0;
  while (i < n - 2 && d > NORME[i+1][0]) i++;
  const a = NORME[i], b = NORME[i+1];
  COL.forEach((k, c) => {
    const esatta = NORME.find(r => r[0] === d);
    const v = esatta ? esatta[c]
      : d < NORME[0][0] ? NORME[0][c] * d / NORME[0][0]
      : d > NORME[n-1][0] ? NORME[n-1][c] * d / NORME[n-1][0]
      : a[c] + (b[c] - a[c]) * (d - a[0]) / (b[0] - a[0]);
    out[k] = esatta ? v : arr(v, k === 'passo' ? .05 : .1);
  });
  out.dadoS = out.chiave;
  return out;
}

/* ================= filetto =================
   Frazioni del passo: cresta piana e profondità; `mezzo` è il semiangolo. */
export const FILETTI = {
  iso:   { mezzo: Math.PI / 6,        cresta: .125, prof: .61343, profInt: .54127 },
  trap:  { mezzo: Math.PI / 12,       cresta: .366, prof: .5,     profInt: .5     },
};

/**
 * Profilo del filetto con il gioco già applicato.
 * Il gioco è una distanza PERPENDICOLARE ai fianchi, non un aumento del
 * diametro: allargare solo il raggio lascerebbe i fianchi a metà del gioco
 * chiesto, ed è lì che una vite stampata si pianta.
 * @returns {{rMax:number,rMin:number,cresta:number,fondo:number,fianco:number}} mm
 */
export function profiloFiletto({ d, passo, filetto, gioco }, interno){
  const f = FILETTI[filetto] ?? FILETTI.iso;
  const g = interno ? gioco : -gioco;
  const prof = (interno ? f.profInt : f.prof) * passo;
  const fianco = prof * Math.tan(f.mezzo);
  const largo = f.cresta * passo + 2 * g * (1 / Math.cos(f.mezzo) - Math.tan(f.mezzo));
  /* cresta e fondo non possono sparire: sui passi fini il gioco sui fianchi
     si ferma prima, e resta tutto quello radiale */
  const min = .04 * passo;
  const cresta = Math.min(passo - 2 * fianco - min, Math.max(min, largo));
  const rMax = d / 2 + g;
  return { rMax, rMin: rMax - prof, cresta, fondo: passo - 2 * fianco - cresta, fianco };
}

/* ================= descrizione dei campi ================= */
const num = (k, label, def, min, max, step, o = {}) => ({ t:'num', k, label, def, min, max, step, u:'mm', intero: o.u === '', ...o });
const sel = (k, label, def, opts, o = {}) => ({ t:'sel', k, label, def, opts, ...o });
const si  = (k, label, def, o = {}) => ({ t:'si', k, label, def, ...o });
const sez = (titolo, campi) => ({ titolo, campi });

const campiFiletto = (se = () => true) => [
  num('d', 'Diametro nominale', 8, .5, 100, .1, { misura:true, se }),
  num('passo', 'Passo', 1.25, .1, 12, .05, { se }),
  sel('filetto', 'Profilo', 'iso', [['iso', 'Metrico 60°'], ['trap', 'Trapezio 30°']], { se }),
  sel('verso', 'Verso', 'dx', [['dx', 'Destro'], ['sx', 'Sinistro']], { se }),
];
const gioco = (se) => num('gioco', 'Gioco per lato', .1, 0, .6, .01, { se,
  nota:'spazio lasciato su ogni superficie del filetto: 0,10 è un buon inizio, alza se avvita duro' });
const copie = num('copie', 'Copie sul piatto', 1, 1, 20, 1, { u:'' });

/* ================= scatole elettriche da muro =================
   Placca · interassi delle viti · luce interna indicativa per il bordo a
   incastro. `certo`: interasse letto in un catalogo. Fonti: BTicino BT00261
   (502E 60 · 503E 83,5 · 504E 108,5 · 506E 83,5 × 46 · 506L 100 × 60),
   coperchi Arnocanali (503C, 504C, 506C), AVE (2506: 100 × 57,5), placche
   inglesi 60,3 e 120,6. Per le cassette di derivazione i cataloghi danno la
   scatola e a volte il coperchio (PT1 115 × 115, PT2-PT3 142 × 122), mai le
   viti: l'interasse è una stima e la pagina chiede di misurare.
   PT7, PT8 e PT9 (294, 392 e 480 mm) non ci sono: superano il piatto. */
const DA_FRUTTO = 'Interruttori e prese', DERIVAZIONE = 'Cassette di derivazione', ALTRE = 'Altre';
export const SCATOLE = {
  s502:  { gruppo:DA_FRUTTO, nome:'502', voce:'502 · 2 moduli', X:86, Y:86, viti:'2', ix:60, iy:60, lx:65, ly:65, certo:true },
  s503:  { gruppo:DA_FRUTTO, nome:'503', voce:'503 · 3 moduli', X:120, Y:83, viti:'2', ix:83.5, iy:60, lx:102, ly:68, certo:true },
  s504:  { gruppo:DA_FRUTTO, nome:'504', voce:'504 · 4 moduli', X:145, Y:83, viti:'2', ix:108.5, iy:60, lx:116, ly:68, certo:true },
  s506e: { gruppo:DA_FRUTTO, nome:'506E', voce:'506E · 3+3 moduli, su due file', X:120, Y:133, viti:'4', ix:83.5, iy:46, lx:102, ly:114, certo:true },
  s506:  { gruppo:DA_FRUTTO, nome:'506L', voce:'506L · 6/7 moduli in linea', X:210, Y:105, viti:'4', ix:100, iy:60, lx:177, ly:84, certo:true,
           nota:'Viti della 506L: 100 × 60 mm sulle BTicino, 100 × 57,5 sulle AVE. Controlla la tua prima di stampare.' },
  tonda: { gruppo:DERIVAZIONE, tondo:true, nome:'tonda 60', voce:'Tonda Ø 60-65', X:85, Y:85, viti:'2', ix:60, iy:60, lx:60, ly:60, certo:true },
  tonda80:{ gruppo:DERIVAZIONE, tondo:true, nome:'tonda 80', voce:'Tonda Ø 80', X:100, Y:100, viti:'2', ix:70, iy:70, lx:75, ly:75 },
  d92:   { gruppo:DERIVAZIONE, nome:'92x92', voce:'PT1 · 92 × 92', X:115, Y:115, viti:'4', ix:78, iy:78, lx:87, ly:87 },
  d118:  { gruppo:DERIVAZIONE, nome:'118x96', voce:'PT2, PT3 · 118 × 96', X:142, Y:122, viti:'4', ix:104, iy:82, lx:113, ly:91 },
  d152:  { gruppo:DERIVAZIONE, nome:'152x98', voce:'PT4 · 152 × 98', X:176, Y:122, viti:'4', ix:138, iy:84, lx:147, ly:93 },
  d160:  { gruppo:DERIVAZIONE, nome:'160x130', voce:'PT5 · 160 × 130', X:184, Y:154, viti:'4', ix:146, iy:116, lx:155, ly:125 },
  d196:  { gruppo:DERIVAZIONE, nome:'196x152', voce:'PT6 · 196 × 152', X:216, Y:172, viti:'4', ix:182, iy:138, lx:191, ly:147 },
  uk1:   { gruppo:ALTRE, nome:'inglese singola', voce:'Inglese singola · 86 × 86', X:86, Y:86, viti:'2', ix:60.3, iy:60.3, lx:70, ly:70, certo:true },
  uk2:   { gruppo:ALTRE, nome:'inglese doppia', voce:'Inglese doppia · 146 × 86', X:146, Y:86, viti:'2', ix:120.6, iy:60.3, lx:130, ly:70, certo:true },
  libera:{ gruppo:ALTRE, nome:'', voce:'Su misura: scrivi le tue quote', X:100, Y:100, viti:'2', ix:60, iy:60, lx:75, ly:75, certo:true },
};
export const tonda = p => !!SCATOLE[p.scatola].tondo;
const conViti = p => p.viti !== '0';

/** Centri delle viti della placca. */
export function vitiPlacca(p){
  const x = p.ix / 2, y = p.iy / 2;
  return p.viti === '0' ? [] : p.viti === '2' ? [[x, 0], [-x, 0]]
    /* su una placca tonda le quattro viti stanno a croce, tutte sullo stesso cerchio */
    : tonda(p) ? [[x, 0], [-x, 0], [0, x], [0, -x]] : [[x, y], [-x, y], [x, -y], [-x, -y]];
}

/* Fori per i cavi: quote dal centro della placca GUARDANDOLA DAL DAVANTI, come
   sul muro. La stampa è a faccia in giù: la geometria specchia la X. */
export const CAVI_MAX = 8;
const CAVI = Array.from({ length:CAVI_MAX }, (_, i) => i + 1);
export const foriCavo = p => CAVI.slice(0, p.nCavi).map(i => ({ i, d:p[`c${i}d`], x:p[`c${i}x`], y:p[`c${i}y`] }));

/** Posizioni proposte: in fila, in colonna o su due file, centrate e strette
    quanto serve per restare fra le viti e dentro il bordo. */
function disponiCavi(p){
  const n = p.nCavi, r = Math.max(0, ...foriCavo(p).map(f => f.d)) / 2, out = {};
  const Y = tonda(p) ? p.X : p.Y, ly = tonda(p) ? p.lx : p.ly;
  const vite = (p.svaso ? svasoD(p) : p.foroD) / 2 + p.asola / 2;
  const limite = (lato, vano, viti) => Math.max(0, Math.min(lato / 2 - p.smusso,
    p.incastro ? vano / 2 - p.gioco - BORDO : Infinity, viti ? p.ix / 2 - vite : Infinity) - r - 1.5);
  const file = p.disp === 'colonna' ? n : p.disp === 'griglia' ? Math.min(2, n) : 1, perFila = Math.ceil(n / file) || 1;
  const k = tonda(p) && p.disp === 'griglia' ? .7 : 1;
  const mx = k * limite(p.X, p.lx, conViti(p)), my = k * limite(Y, ly, tonda(p) && p.viti === '4');
  const passo = (q, mezzo) => q > 1 ? Math.min(2 * r + 6, 2 * mezzo / (q - 1)) : 0;
  const px = passo(perFila, mx), py = passo(file, my);
  const mezzi = v => Math.sign(v) * arr(Math.abs(v), .5) || 0;
  for (const i of CAVI){
    const fila = Math.floor((i - 1) / perFila), inFila = Math.min(perFila, n - fila * perFila);
    out[`c${i}x`] = i > n ? 0 : mezzi(((i - 1) % perFila - (inFila - 1) / 2) * px);
    out[`c${i}y`] = i > n ? 0 : mezzi(((file - 1) / 2 - fila) * py);
  }
  return out;
}

/** Distanza di un punto dal contorno di un rettangolo ad angoli tondi (positiva dentro). */
function dalBordo(x, y, X, Y, R){
  const r = Math.min(R, X / 2, Y / 2), a = Math.abs(x) - X / 2 + r, b = Math.abs(y) - Y / 2 + r;
  return r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0);
}

const contorno = p => tonda(p) ? [p.X, p.X, p.X] : [p.X, p.Y, p.R];
/** Distanza di un foro dal bordo della placca: positiva dentro, zero sul bordo. */
export const distanzaBordo = (p, x, y) => dalBordo(x, y, ...contorno(p));
/** Un foro con il centro sul bordo ne taglia metà: è il mezzo foro sul lato. */
export const sulBordo = (p, { x, y }) => Math.abs(distanzaBordo(p, x, y)) < .05;

/** Il punto del bordo più vicino, con la direzione che esce dalla placca. */
export function alBordo(p, x, y){
  const [X, Y, R] = contorno(p), r = Math.min(R, X / 2, Y / 2);
  const a = Math.abs(x) - X / 2 + r, b = Math.abs(y) - Y / 2 + r, sx = x < 0 ? -1 : 1, sy = y < 0 ? -1 : 1;
  const tondo = a > 0 && b > 0, l = Math.hypot(a, b);
  const [nx, ny] = tondo ? [a / l, b / l] : a > b ? [1, 0] : [0, 1];
  const q = v => +v.toFixed(3) || 0;
  return { tondo, nx:nx * sx, ny:ny * sy,
    x: q(tondo ? sx * (X / 2 - r + r * nx) : nx ? sx * X / 2 : x),
    y: q(tondo ? sy * (Y / 2 - r + r * ny) : ny ? sy * Y / 2 : y) };
}

/** I mezzi fori restano sul bordo quando la placca cambia misura. */
function seguiBordo(prima, p, chiave){
  for (const f of foriCavo(prima)){
    if (f.i > p.nCavi || [`c${f.i}x`, `c${f.i}y`].includes(chiave) || !sulBordo(prima, f)) continue;
    const q = alBordo(p, f.x * p.X / prima.X, f.y * contorno(p)[1] / contorno(prima)[1]);
    p[`c${f.i}x`] = q.x; p[`c${f.i}y`] = q.y;
  }
}

function verificaCavi(p, r){
  const fori = foriCavo(p), t = tonda(p), Y = t ? p.X : p.Y, c = p.smusso, D = p.svaso ? svasoD(p) : p.foroD;
  const L = o => [p.lx - 2 * o, (t ? p.lx : p.ly) - 2 * o], [vx, vy] = L(p.gioco + BORDO);
  fori.forEach((f, k) => {
    const nome = `foro cavo ${f.i}`, mezzo = sulBordo(p, f), b = alBordo(p, f.x, f.y);
    if (mezzo){
      const inX = Math.abs(b.nx) > .5;
      if (!b.tondo) parete(r, (inX ? Y / 2 - Math.abs(f.y) : p.X / 2 - Math.abs(f.x)) - f.d / 2, `fra ${nome} e angolo`);
      parete(r, (inX ? p.X : Y) - f.d / 2, `fra ${nome} e lato opposto`);
      /* la placca sborda dalla scatola: un mezzo foro piccolo si apre sul muro */
      const manca = -dalBordo(f.x, f.y, ...L(0), t ? 1e3 : 3);
      if (f.d / 2 <= manca) r.avvisi.push(`Il mezzo ${nome} si apre sul muro: il vano della scatola comincia a circa ${it(manca)} mm dal bordo. Se il cavo esce da lì, serve un diametro oltre ${Math.ceil(2 * manca)} mm.`);
    }
    else if (distanzaBordo(p, f.x, f.y) < f.d / 2)
      r.errori.push(`Il ${nome} taglia il bordo: spostalo più dentro, oppure mettilo a X ${it(b.x)}, Y ${it(b.y)} per un mezzo foro sul lato.`);
    else parete(r, dalBordo(f.x, f.y, p.X - 2 * c, Y - 2 * c, t ? 1e3 : Math.max(0, p.R - c)) - f.d / 2, `fra ${nome} e bordo`);
    for (const q of fori.slice(k + 1)) parete(r, Math.hypot(f.x - q.x, f.y - q.y) - (f.d + q.d) / 2, `fra i fori cavo ${f.i} e ${q.i}`);
    /* la vite è un'asola orizzontale: conta la distanza dal suo asse, non dal centro */
    const v = Math.min(...vitiPlacca(p).map(([x, y]) => Math.hypot(Math.max(0, Math.abs(f.x - x) - p.asola / 2), f.y - y)));
    if (v < Infinity) parete(r, v - (f.d + D) / 2, `fra ${nome} e vite`);
    if (p.incastro && !mezzo && dalBordo(f.x, f.y, vx, vy, t ? 1e3 : 3 - BORDO) < f.d / 2)
      r.errori.push(`Il ${nome} taglia il bordo a incastro: spostalo verso il centro.`);
  });
}

/* ================= O-ring =================
   Serie in pollici AS568 (sezioni 1,78 · 2,62 · 3,53): diametro interno in
   millesimi di pollice, dal primo numero in avanti. Le metriche non seguono una
   sola norma: sono le coppie interno × sezione che si trovano nei cofanetti. */
const AS568 = [
  [6,   70,  [114, 145, 176, 208, 239, 301, 364, 426, 489, 551, 614, 676, 739, 801, 864, 926, 989, 1051, 1114, 1176, 1239, 1301, 1364]],
  [110, 103, [362, 424, 487, 549, 612, 674, 737, 799, 862, 924, 987, 1049, 1112]],
  [210, 139, [734, 796, 859, 921, 984, 1046, 1109, 1171, 1234, 1296, 1359, 1421, 1484]],
];
const METRICI = [
  [1.5, [3, 4, 5, 6, 8, 10, 12, 15]],
  [2,   [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 30]],
  [3,   [10, 12, 15, 18, 20, 22, 25, 30, 35, 40, 50]],
  [4,   [20, 25, 30, 35, 40, 50, 60, 80]],
];
/** Gruppi del menu: [nome, [{ v:{di, s}, t }]] */
export const ORING = [
  ...METRICI.map(([s, l]) => [`Metrici, sezione ${it(s)} mm`, l.map(di => ({ v:{ di, s }, t:`${it(di)} × ${it(s)}` }))]),
  ...AS568.map(([n, cs, l]) => { const s = quotaMm(cs / 1000); return [`AS568, sezione ${it(s)} mm`,
    l.map((id, i) => { const di = quotaMm(id / 1000); return { v:{ di, s }, t:`${String(n + i).padStart(3, '0')} · ${it(di)} × ${it(s)}` }; })]; }),
];
/** Densità in g/cm³: il TPA è più leggero del TPU. */
export const FLESSIBILI = { tpu:{ nome:'TPU', densita:1.21 }, tpa:{ nome:'TPA', densita:1.03 } };
const PETG = { nome:'PETG', densita:1.27 };
export const materiale = ({ fam, p }) => fam === 'oring' ? FLESSIBILI[p.mat] : PETG;

const conTesta = p => p.testa !== 'nessuna';
const conImpronta = p => p.impronta !== 'nessuna';

export const FAMIGLIE = {
  vite: {
    nome:'Vite e bullone', nota:'testa, gambo, filetto',
    sezioni: [
      sez('Filetto', campiFiletto()),
      sez('Gambo', [
        num('L', 'Lunghezza', 30, .5, 240, .5, { nota:'sotto testa; per la testa svasata è la lunghezza totale' }),
        num('Lf', 'Tratto filettato', 30, .5, 240, .5),
        gioco(),
      ]),
      sez('Testa', [
        sel('testa', 'Forma', 'esagonale', [['esagonale', 'Esagonale'], ['cilindrica', 'Cilindrica'],
          ['svasata', 'Svasata 90°'], ['bombata', 'Bombata'], ['zigrinata', 'Zigrinata'],
          ['nessuna', 'Senza (barra, grano)']]),
        num('testaD', 'Diametro testa', 13, .5, 200, .1, { se: conTesta,
          etichetta: p => p.testa === 'esagonale' ? 'Chiave (fra i piani)' : 'Diametro testa' }),
        num('testaH', 'Altezza testa', 5.3, .2, 100, .1, { se: p => conTesta(p) && p.testa !== 'svasata' }),
        sel('impronta', 'Impronta', 'nessuna', [['nessuna', 'Nessuna'], ['esagono', 'Brugola'],
          ['taglio', 'Taglio'], ['croce', 'Croce']]),
        num('chiave', 'Chiave', 6, .1, 80, .1, { se: conImpronta,
          etichetta: p => p.impronta === 'esagono' ? 'Chiave a brugola' : "Larghezza dell'intaglio" }),
        num('improntaP', "Profondità dell'impronta", 3, .1, 80, .1, { se: conImpronta }),
      ]),
      sez('Insieme', [
        si('conDado', 'Aggiungi il dado', false),
        num('dadoS', 'Larghezza del dado', 13, .5, 200, .1, { se: p => p.conDado }),
        num('dadoH', 'Altezza del dado', 6.8, .5, 150, .1, { se: p => p.conDado }),
        si('conRondella', 'Aggiungi la rondella', false),
        copie,
      ]),
    ],
    auto(p){
      const n = norma(p.d), q = { passo: n.passo, Lf: p.L, dadoS: n.dadoS, dadoH: n.dadoH };
      const T = {
        esagonale:  [n.chiave, n.testaH],
        cilindrica: [n.cilD, p.d],
        svasata:    [arr(1.92 * p.d), 0],
        bombata:    [arr(1.75 * p.d), arr(.55 * p.d)],
        zigrinata:  [arr(2 * p.d), arr(.8 * p.d)],
        nessuna:    [0, 0],
      }[p.testa];
      if (T[0]) q.testaD = T[0];
      if (T[1]) q.testaH = T[1];
      q.impronta = ['cilindrica', 'svasata', 'bombata'].includes(p.testa) ? 'esagono' : 'nessuna';
      const h = altezzaTesta({ ...p, testaD: q.testaD ?? p.testaD, testaH: q.testaH ?? p.testaH });
      const piccola = { cilindrica: 1, esagonale: 1, zigrinata: 1, svasata: .8, bombata: .8, nessuna: .66 }[p.testa];
      const inch = { svasata: n.brugolaBassa, bombata: n.brugolaBassa, nessuna: n.brugolaGrano }[p.testa];
      q.chiave = p.impronta === 'esagono' ? inch ?? arr(n.brugola * piccola, piccola === 1 ? .01 : p.d < 3 ? .1 : .5)
        : arr(Math.max(Math.min(.8, .25 * p.d), .2 * p.d));
      q.improntaP = arr(conTesta(p) ? h * (p.testa === 'svasata' ? .6 : p.impronta === 'esagono' ? .5 : .4) : .5 * p.d);
      return q;
    },
    titolo: p => `${p.testa === 'nessuna' ? 'Barra' : 'Vite'} ${sigla(p)} × ${it(p.L)}`,
    verifica: verificaVite,
  },

  dado: {
    nome:'Dado', nota:'esagonale, cieco, flangiato, a farfalla',
    sezioni: [
      sez('Dado', [
        sel('tipo', 'Forma', 'esagonale', [['esagonale', 'Esagonale'], ['quadro', 'Quadro'],
          ['flangiato', 'Flangiato'], ['cieco', 'Cieco'], ['zigrinato', 'Zigrinato'], ['farfalla', 'A farfalla']]),
        num('s', 'Larghezza del dado', 13, .5, 200, .1, {
          etichetta: p => ['zigrinato', 'farfalla'].includes(p.tipo) ? 'Diametro del dado' : 'Larghezza del dado',
          nota:'da una faccia a quella opposta: è la misura della chiave' }),
        num('m', 'Altezza del dado', 6.8, .5, 150, .1, {
          etichetta: p => p.tipo === 'cieco' ? 'Altezza senza cupola' : 'Altezza del dado' }),
        num('flangiaD', 'Diametro flangia', 18, .5, 210, .1, { se: p => p.tipo === 'flangiato' }),
        num('flangiaH', 'Spessore flangia', 1.5, .1, 30, .1, { se: p => p.tipo === 'flangiato' }),
      ]),
      sez('Filetto', [...campiFiletto(), gioco()]),
      sez('Insieme', [copie]),
    ],
    auto(p){
      const n = norma(p.d);
      return { passo: n.passo,
        s: { zigrinato: arr(2 * p.d), farfalla: arr(1.8 * p.d) }[p.tipo] ?? n.dadoS,
        m: n.dadoH, flangiaD: arr(2.2 * p.d), 
        /* la flangia resta sotto metà del dado, anche quando è una lamina */
        flangiaH: arr(Math.min(.5 * p.m, Math.max(Math.min(1.2, .3 * p.d), .16 * p.d))) };
    },
    titolo: p => `Dado ${sigla(p)}`,
    verifica: verificaDado,
  },

  rondella: {
    nome:'Rondella', nota:'piana, di ogni misura',
    sezioni: [sez('Misure', [
      num('d', 'Per vite', 8, .5, 100, .1, { misura:true }),
      num('foro', 'Foro', 8.4, .5, 150, .1),
      num('esterno', 'Diametro esterno', 16, .5, 210, .1),
      num('h', 'Spessore', 1.6, .1, 50, .1),
      copie,
    ])],
    auto(p){ const n = norma(p.d); return { foro: n.ronForo, esterno: n.ronEst, h: n.ronH }; },
    titolo: p => `Rondella ${it(p.foro)} × ${it(p.esterno)} × ${it(p.h)}`,
    verifica(p, r){ parete(r, (p.esterno - p.foro) / 2, "fra foro e bordo esterno"); },
  },

  distanziale: {
    nome:'Distanziale', nota:'boccola, colonnina, manicotto',
    sezioni: [
      sez('Corpo', [
        sel('forma', 'Forma', 'tondo', [['tondo', 'Tondo'], ['esagonale', 'Esagonale']]),
        num('esterno', 'Esterno', 16, 3, 210, .1, {
          etichetta: p => p.forma === 'tondo' ? 'Diametro esterno' : 'Chiave (fra i piani)' }),
        num('h', 'Altezza', 20, 1, 250, .5),
        num('flangiaD', 'Diametro flangia', 0, 0, 210, .5, { nota:'0 = senza flangia' }),
        num('flangiaH', 'Spessore flangia', 3, .6, 50, .1, { se: p => p.flangiaD > 0 }),
      ]),
      sez('Foro', [
        sel('foro', 'Tipo', 'liscio', [['liscio', 'Liscio passante'], ['filettato', 'Filettato']]),
        num('foroD', 'Diametro del foro', 8.4, .5, 200, .1, { se: p => p.foro === 'liscio' }),
        ...campiFiletto(p => p.foro === 'filettato'),
        gioco(p => p.foro === 'filettato'),
        copie,
      ]),
    ],
    auto(p){ return { passo: norma(p.d).passo }; },
    titolo: p => `Distanziale ${it(p.esterno)} × ${it(p.h)}`,
    verifica(p, r){
      const filo = p.foro === 'filettato';
      if (filo) filettoStampabile(p, r);
      parete(r, p.esterno / 2 - (filo ? p.d / 2 + p.gioco : p.foroD / 2), 'attorno al foro');
      if (p.flangiaD > 0 && p.flangiaH >= p.h) r.errori.push("La flangia è più alta del distanziale.");
      if (p.flangiaD > 0 && p.flangiaD <= p.esterno) r.avvisi.push('La flangia non sporge dal corpo.');
    },
  },

  piastra: {
    nome:'Piastra forata', nota:'angoli tondi, griglia di fori',
    sezioni: [
      sez('Piastra', [
        num('X', 'Lunghezza', 80, 5, 220, .5), num('Y', 'Larghezza', 50, 5, 220, .5),
        num('h', 'Spessore', 4, .6, 100, .1), num('R', 'Raggio degli angoli', 5, 0, 110, .5),
      ]),
      sez('Fori', [
        num('nx', 'Fori sulla lunghezza', 2, 0, 20, 1, { u:'' }), num('ny', 'Fori sulla larghezza', 2, 0, 20, 1, { u:'' }),
        num('foroD', 'Diametro dei fori', 5.3, .5, 100, .1, { se: haFori }),
        num('margine', 'Bordo → centro del foro', 8, 1, 110, .5, { se: haFori }),
        si('svaso', 'Svasatura a 90° per viti a filo', false, { se: haFori }),
        copie,
      ]),
    ],
    titolo: p => `Piastra ${it(p.X)} × ${it(p.Y)} × ${it(p.h)}`,
    verifica(p, r){
      if (p.R > Math.min(p.X, p.Y) / 2) r.avvisi.push('Raggio degli angoli ridotto a metà del lato corto.');
      if (!haFori(p)) return;
      const D = p.svaso ? svasoD(p) : p.foroD;
      const passi = [[p.nx, p.X], [p.ny, p.Y]].filter(([n]) => n > 1).map(([n, l]) => (l - 2 * p.margine) / (n - 1));
      if (Math.min(p.X, p.Y) < 2 * p.margine && (p.nx > 1 || p.ny > 1)) r.errori.push('Il margine supera metà della piastra: i fori si scavalcano.');
      else if (passi.length) parete(r, Math.min(...passi) - D, 'fra un foro e l\'altro');
      /* con un solo foro per lato il foro è centrato e il margine non conta */
      parete(r, Math.min(p.nx > 1 ? p.margine : p.X / 2, p.ny > 1 ? p.margine : p.Y / 2) - D / 2, 'fra foro e bordo');
    },
  },

  staffa: {
    nome:'Staffa a L', nota:'due ali forate, rinforzo',
    sezioni: [
      sez('Ali', [
        num('A', 'Ala orizzontale', 50, 8, 220, .5), num('B', 'Ala verticale', 50, 8, 220, .5),
        num('W', 'Larghezza', 25, 4, 220, .5), num('t', 'Spessore', 5, 1, 50, .1),
        si('rinforzo', 'Fazzoletto di rinforzo', true),
      ]),
      sez('Fori', [
        num('n', 'Fori per ala', 2, 0, 10, 1, { u:'' }),
        num('foroD', 'Diametro dei fori', 5.3, .5, 100, .1, { se: p => p.n > 0 }),
        copie,
      ]),
    ],
    titolo: p => `Staffa ${it(p.A)} × ${it(p.B)} × ${it(p.W)}`,
    verifica(p, r){
      if (p.t >= Math.min(p.A, p.B) - 1) { r.errori.push('Lo spessore è più grande delle ali.'); return; }
      const libera = p.W - (p.rinforzo ? p.t : 0);
      if (libera <= 1) { r.errori.push('Con il rinforzo la larghezza non basta: allarga la staffa.'); return; }
      if (p.n > 0){
        parete(r, (libera - p.foroD) / 2, 'fra foro e bordo');
        parete(r, (Math.min(p.A, p.B) - p.t) / p.n - p.foroD, "fra un foro e l'altro");
      }
    },
  },

  ingranaggio: {
    nome:'Ingranaggio', nota:'denti dritti a evolvente',
    sezioni: [
      sez('Dentatura', [
        num('mod', 'Modulo', 2, .5, 10, .1, { nota:'due ruote ingranano solo con lo stesso modulo' }),
        num('z', 'Numero di denti', 20, 6, 120, 1, { u:'' }),
        num('h', 'Spessore', 8, 1, 100, .5),
        num('gioco', 'Gioco fra i denti', .15, 0, 1, .01),
      ]),
      sez('Mozzo', [
        num('foroD', "Foro dell'albero", 8, 0, 150, .1, { nota:'0 = senza foro' }),
        si('piatto', 'Foro a D (albero con spianatura)', false, { se: p => p.foroD > 0 }),
        num('mozzoD', 'Diametro mozzo', 18, 0, 200, .5, { nota:'0 = senza mozzo' }),
        num('mozzoH', 'Sporgenza del mozzo', 5, .5, 100, .5, { se: p => p.mozzoD > 0 }),
        copie,
      ]),
    ],
    titolo: p => `Ingranaggio m${it(p.mod)} z${p.z}`,
    verifica(p, r){
      const rf = p.mod * (p.z / 2 - 1.25);
      if (p.foroD > 0) parete(r, rf - p.foroD / 2, 'fra foro e fondo dei denti');
      if (p.foroD > 0 && p.mozzoD > 0) parete(r, (p.mozzoD - p.foroD) / 2, 'del mozzo');
      if (p.mozzoD / 2 > rf) r.errori.push('Il mozzo copre i denti: riducilo o aumenta i denti.');
      if (p.z < 14) r.avvisi.push('Con meno di 14 denti il piede è indebolito: funziona, ma con carichi leggeri.');
      if (p.mod < 1) r.avvisi.push('Modulo sotto 1: denti al limite di un ugello da 0,4.');
    },
  },

  scatola: {
    nome:'Scatola', nota:'con coperchio a incastro',
    sezioni: [sez('Scatola', [
      num('X', 'Lunghezza esterna', 80, 8, 220, .5), num('Y', 'Larghezza esterna', 60, 8, 220, .5),
      num('Z', 'Altezza esterna', 40, 4, 250, .5),
      num('t', 'Parete', 2, .8, 20, .1), num('fondo', 'Fondo', 2, .6, 20, .1),
      num('R', 'Raggio degli angoli', 6, 0, 110, .5),
      si('coperchio', 'Coperchio', true),
      num('gioco', 'Gioco del coperchio', .15, 0, 1, .01, { se: p => p.coperchio }),
      copie,
    ])],
    titolo: p => `Scatola ${it(p.X)} × ${it(p.Y)} × ${it(p.Z)}`,
    verifica(p, r){
      if (2 * p.t >= Math.min(p.X, p.Y) - 2) r.errori.push('Le pareti riempiono tutta la scatola.');
      else if (p.coperchio && Math.min(p.X, p.Y) - 4 * p.t - 2 * p.gioco < 2)
        r.errori.push('Non resta spazio per il bordo del coperchio.');
      if (p.fondo >= p.Z - 1) r.errori.push('Il fondo è alto quanto la scatola.');
      if (p.t < PARETE_OK) r.avvisi.push('Parete sotto 1,2 mm: fragile.');
    },
  },

  placca: {
    nome:'Copriscatola', nota:'placca cieca per scatole elettriche',
    sezioni: [
      sez('Scatola a muro', [
        sel('scatola', 'Tipo', 's503', Object.entries(SCATOLE).map(([k, v]) => [k, v.voce, v.gruppo]), { tutto:true,
          nota:'togli corrente prima di aprire la scatola · usa un filamento autoestinguente (V-0): PLA e PETG comuni bruciano · non sostituisce un coperchio certificato' }),
      ]),
      sez('Placca', [
        num('X', 'Larghezza', 120, 20, 220, .5, { etichetta: p => tonda(p) ? 'Diametro' : 'Larghezza' }),
        num('Y', 'Altezza', 83, 20, 220, .5, { se: p => !tonda(p) }),
        num('h', 'Spessore', 3, 1, 15, .1),
        num('R', 'Raggio degli angoli', 5, 0, 60, .5, { se: p => !tonda(p) }),
        num('smusso', 'Smusso del bordo', 1, 0, 5, .1),
      ]),
      sez('Passaggio dei cavi', [
        num('nCavi', 'Numero di fori', 0, 0, CAVI_MAX, 1, { u:'', nota:'0 = placca cieca' }),
        sel('disp', 'Disposizione', 'riga', [['riga', 'In fila'], ['colonna', 'In colonna'], ['griglia', 'Su due file']],
          { se: p => p.nCavi > 1, rifa: CAVI.flatMap(i => [`c${i}x`, `c${i}y`]) }),
        ...CAVI.flatMap(i => [num(`c${i}d`, 'Ø', 10, 1, 150, .5, { foro:i }),
          num(`c${i}x`, 'X', 0, -110, 110, .5, { foro:i }), num(`c${i}y`, 'Y', 0, -110, 110, .5, { foro:i })]),
      ]),
      sez('Fissaggio', [
        sel('viti', 'Viti', '2', [['0', 'Nessuna'], ['2', '2, in orizzontale'], ['4', '4, agli angoli o a croce']]),
        num('ix', 'Interasse orizzontale', 83.5, 5, 210, .1, { se: conViti, etichetta: p => tonda(p) ? 'Interasse delle viti' : 'Interasse orizzontale', nota:'da centro a centro delle viti sulla scatola' }),
        num('iy', 'Interasse verticale', 60, 0, 210, .1, { se: p => p.viti === '4' && !tonda(p) }),
        num('foroD', 'Fori delle viti', 4, 1.5, 12, .1, { se: conViti }),
        num('asola', 'Corsa dell\'asola', 3, 0, 20, .5, { se: conViti, nota:'allunga il foro in orizzontale, per aggiustare la posizione · 0 = foro tondo' }),
        si('svaso', 'Viti a filo (svasatura 90°)', true, { se: conViti }),
        si('incastro', 'Bordo a incastro sul retro', false),
        num('lx', 'Vano della scatola, larghezza', 102, 10, 215, .5, { se: p => p.incastro,
          etichetta: p => tonda(p) ? 'Vano della scatola, diametro' : 'Vano della scatola, larghezza' }),
        num('ly', 'Vano della scatola, altezza', 68, 10, 215, .5, { se: p => p.incastro && !tonda(p) }),
        num('lh', 'Profondità del bordo', 8, 1, 40, .5, { se: p => p.incastro }),
        num('gioco', 'Gioco del bordo per lato', .2, 0, 2, .05, { se: p => p.incastro }),
        copie,
      ]),
    ],
    auto(p){ const { X, Y, viti, ix, iy, lx, ly } = SCATOLE[p.scatola]; return { X, Y, viti, ix, iy, lx, ly, ...disponiCavi(p) }; },
    segui: seguiBordo,
    /* i link di prima avevano un solo foro, al centro */
    vecchio(q, p){
      /* la 506L nasceva con due viti a 163,5 mm, che non esistono */
      if (p.scatola === 's506' && p.viti === '2' && p.ix === 163.5) Object.assign(p, { viti:'4', ix:100, iy:60 });
      if (!q.has('nCavi') && +q.get('cavo') > 0){ p.nCavi = 1; p.c1d = sanaNum({ min:1, max:150, def:10 }, q.get('cavo')); }
    },
    titolo: p => `Copriscatola ${SCATOLE[p.scatola].nome || `${it(p.X)} × ${it(p.Y)}`}`,
    verifica(p, r){
      const Y = tonda(p) ? p.X : p.Y, s = SCATOLE[p.scatola];
      if (p.smusso > p.h - .4) r.errori.push('Lo smusso consuma tutto lo spessore.');
      verificaCavi(p, r);
      if (conViti(p)){
        const D = p.svaso ? svasoD(p) : p.foroD, mx = p.ix / 2 + p.asola / 2, my = p.viti === '4' && !tonda(p) ? p.iy / 2 : 0;
        if (p.viti === '4' && !tonda(p) && p.iy < D) r.errori.push('Interasse verticale troppo piccolo: i fori si toccano.');
        /* il bordo utile è quello della faccia a vista, già ridotto dallo smusso */
        parete(r, (tonda(p) ? p.X / 2 - Math.hypot(mx, my) : Math.min(p.X / 2 - mx, Y / 2 - my)) - p.smusso - D / 2, 'fra viti e bordo');
        parete(r, p.ix - p.asola - D, 'fra le viti');
        if (!s.certo) r.avvisi.push("L'interasse delle viti per questa scatola è una stima: misuralo sulla tua e correggilo.");
        if (s.nota) r.avvisi.push(s.nota);
      }
      if (p.incastro){
        const ly = tonda(p) ? p.lx : p.ly;
        if (p.lx > p.X - 2 || ly > Y - 2) r.errori.push('Il bordo a incastro sporge dalla placca: la placca deve coprire il vano.');
        r.avvisi.push('Misura il vano interno della scatola: cambia da una marca all\'altra.');
      }
      if (!conViti(p) && !p.incastro) r.avvisi.push('Senza viti né incastro la placca va incollata.');
    },
  },

  oring: {
    nome:'O-ring', nota:'guarnizione flessibile in TPU o TPA',
    sezioni: [
      sez('Guarnizione', [
        num('di', 'Diametro interno', 20, .5, 210, .01, { serie:ORING }),
        num('s', 'Sezione', 3, 1, 20, .01, { nota:'spessore del cordone · diametro esterno = interno + 2 × sezione' }),
        sel('forma', 'Forma della sezione', 'tonda', [['tonda', 'Tonda (O-ring)'], ['quadra', 'Quadra']]),
        num('base', 'Spianatura di appoggio', .15, 0, 3, .05, { se: p => p.forma === 'tonda',
          nota:'toglie una fettina sotto, così la prima linea aderisce al piatto · 0 = sezione tutta tonda' }),
      ]),
      sez('Stampa', [
        sel('mat', 'Materiale', 'tpu', [['tpu', 'TPU'], ['tpa', 'TPA']], {
          nota:"nello slicer scegli il profilo del tuo filamento flessibile: il 3MF imposta pieno, perimetri e strati, non le temperature · filamento asciutto, 20-40 mm/s · per tenute ferme a bassa pressione, da provare prima dell'uso: mai per gas, freni o impianti in pressione" }),
        copie,
      ]),
    ],
    auto: p => ({ base: arr(.05 * p.s, .05) }),
    titolo: p => `O-ring ${it(p.di)} × ${it(p.s)}`,
    verifica(p, r){
      if (p.forma === 'tonda' && p.base > .25 * p.s) r.errori.push('La spianatura toglie troppo: al massimo un quarto della sezione.');
      if (p.s < 1.5) r.avvisi.push("Sezione sotto 1,5 mm: con un ugello da 0,4 sono tre cordoli, la tenuta è incerta.");
      if (p.di < p.s) r.avvisi.push('Foro più piccolo della sezione: con un filamento flessibile può chiudersi.');
    },
  },

  libero: {
    nome:'Pezzo libero', nota:'somma e sottrai solidi',
    sezioni: [],
    titolo: () => 'Pezzo libero',
    verifica(p, r, solidi){
      if (!solidi.length) r.errori.push('Aggiungi almeno un solido.');
      else if (solidi[0].op !== 'piu') r.errori.push('Il primo solido deve aggiungere materiale.');
      solidi.forEach((s, i) => {
        if (s.tipo === 'toro' && s.b >= s.a) r.errori.push(`Solido ${i + 1}: la sezione del toro è più grande del toro.`);
        if (s.tipo === 'filetto') filettoStampabile({ d: s.a, passo: s.b }, r, `Solido ${i + 1}: `);
      });
    },
  },
};
export const FAMIGLIA_KEYS = Object.keys(FAMIGLIE);

/* ================= solidi del pezzo libero ================= */
const quota = (label, def, min = .2, max = 250, step = .1) => ({ label, def, min, max, step });
export const SOLIDI = {
  box:     { nome:'Parallelepipedo', a:quota('Lungo X', 30), b:quota('Largo Y', 30), c:quota('Alto Z', 10) },
  cil:     { nome:'Cilindro',  a:quota('Diametro', 20), c:quota('Altezza', 20) },
  cono:    { nome:'Cono',      a:quota('Ø alla base', 20), b:quota('Ø in cima', 10, 0), c:quota('Altezza', 15) },
  prisma:  { nome:'Prisma',    a:quota('Fra i piani', 20), n:{ ...quota('Lati', 6, 3, 12, 1), intero:true }, c:quota('Altezza', 10) },
  sfera:   { nome:'Sfera',     a:quota('Diametro', 20) },
  toro:    { nome:'Toro',      a:quota('Ø medio', 30), b:quota('Ø sezione', 6) },
  filetto: { nome:'Filetto ISO', a:quota('Diametro', 12, .5, 100), b:quota('Passo', 1.75, .1, 12, .05), c:quota('Lunghezza', 20, .5) },
};
export const OPERAZIONI = { piu:'Aggiungi', meno:'Sottrai', comune:'Interseca' };
export const POSA = {
  x: quota('X', 0, -250, 250, .5), y: quota('Y', 0, -250, 250, .5), z: quota('Z base', 0, -250, 250, .5),
  rx: quota('Ruota X', 0, -180, 180, 5), ry: quota('Ruota Y', 0, -180, 180, 5), rz: quota('Ruota Z', 0, -180, 180, 5),
};
const DIM = ['a', 'b', 'c', 'n'], POS = Object.keys(POSA);

export function nuovoSolido(tipo = 'box', op = 'piu'){
  return sanaSolido({ tipo, op });
}
/** Riporta un solido nei limiti; le quote che il tipo non usa spariscono. */
export function sanaSolido(s){
  const tipo = Object.hasOwn(SOLIDI, s?.tipo) ? s.tipo : 'box';
  const out = { tipo, op: Object.hasOwn(OPERAZIONI, s?.op) ? s.op : 'piu' };
  for (const k of DIM) if (SOLIDI[tipo][k]) out[k] = sanaNum(SOLIDI[tipo][k], s[k]);
  for (const k of POS) out[k] = sanaNum(POSA[k], s[k]);
  return out;
}
const SOLIDI_INIZIALI = () => [
  sanaSolido({ tipo:'box', op:'piu', a:50, b:30, c:8 }),
  sanaSolido({ tipo:'cil', op:'piu', a:20, c:20 }),
  sanaSolido({ tipo:'cil', op:'meno', a:10, c:20 }),
];

/* ================= stato ================= */
export const campiDi = fam => FAMIGLIE[fam].sezioni.flatMap(s => s.campi);

export function sanaNum(f, v){
  const n = typeof v === 'string' ? Number(v.trim().replace(',', '.') || NaN) : Number(v ?? NaN);
  if (!Number.isFinite(n)) return f.def;
  const c = Math.min(f.max, Math.max(f.min, n));
  return (f.intero ? Math.round(c) : +c.toFixed(3)) || 0;     // mai -0
}
function sanaCampo(f, v){
  if (f.t === 'num') return sanaNum(f, v);
  if (f.t === 'si') return v === undefined ? f.def : v === true || v === '1';
  return f.opts.some(([k]) => k === v) ? v : f.def;
}

export function nuovoStato(fam = 'vite'){
  if (!Object.hasOwn(FAMIGLIE, fam)) fam = 'vite';
  const campi = campiDi(fam), p = Object.fromEntries(campi.map(f => [f.k, f.def]));
  /* si parte sempre dalle quote di norma: una quota di partenza diversa
     sembrerebbe scritta a mano, e non seguirebbe più il diametro */
  for (let giro = 0; giro < 3; giro++)
    for (const [k, v] of Object.entries(FAMIGLIE[fam].auto?.(p) ?? {}))
      p[k] = sanaCampo(campi.find(f => f.k === k), v);
  return { fam, p, solidi: fam === 'libero' ? SOLIDI_INIZIALI() : [] };
}

/**
 * Cambia una misura e trascina quelle che ne derivano per norma — ma solo se
 * erano ancora al valore di norma: ciò che è stato scritto a mano resta.
 */
export function imposta(stato, chiave, valore){
  const F = FAMIGLIE[stato.fam], campo = campiDi(stato.fam).find(f => f.k === chiave);
  if (!campo) return stato;
  const p = { ...stato.p };
  const toccate = new Set([chiave]);
  let prima = F.auto?.(p);
  p[chiave] = sanaCampo(campo, valore);
  /* un'altra scatola è un altro oggetto: le quote della precedente non valgono */
  if (campo.tutto || campo.rifa){
    /* due giri: la posizione dei fori dipende dalle quote del primo */
    for (let giro = 0; giro < 2; giro++)
      for (const [k, v] of Object.entries(F.auto(p)))
        if (campo.tutto || campo.rifa.includes(k)) p[k] = sanaCampo(campiDi(stato.fam).find(f => f.k === k), v);
    return { ...stato, p };
  }
  /* l'impronta dipende dalla testa e la chiave dall'impronta: si ripete finché
     non cambia più nulla (due giri bastano, tre è il margine) */
  for (let giro = 0; F.auto && giro < 3; giro++){
    const dopo = F.auto(p);
    let mosso = false;
    for (const [k, v] of Object.entries(dopo)){
      if (toccate.has(k) || p[k] === v) continue;
      const f = campiDi(stato.fam).find(c => c.k === k);
      if (p[k] !== sanaCampo(f, prima[k])) continue;
      p[k] = sanaCampo(f, v);
      mosso = true;
    }
    prima = { ...dopo };
    if (!mosso) break;
  }
  F.segui?.(stato.p, p, chiave);
  return { ...stato, p };
}

/** Scelta di una misura dal menu: cambia il filetto e, come per il diametro,
    le sole quote ancora di norma. Un dado largo 20 resta largo 20 da M6 a M10.
    `passo` serve dove lo stesso diametro ha più serie: 1/4"-20 e 1/4"-28. */
export function impostaMisura(stato, d, passo){
  const s = imposta(stato, 'd', d);
  if ('passo' in s.p) s.p.passo = passo ?? norma(s.p.d).passo;
  return s;
}

/* filetto parziale e impronta sono scelte, non quote; il passo lo decide il menu */
const SCELTE = ['Lf', 'impronta', 'passo'];
/** Riporta alla norma del diametro tutte le quote scritte a mano. */
export function ripristina(stato){
  const s = { ...stato, p: { ...stato.p } }, campi = campiDi(s.fam);
  for (let giro = 0; giro < 3; giro++)
    for (const [k, v] of Object.entries(FAMIGLIE[s.fam].auto?.(s.p) ?? {}))
      if (!SCELTE.includes(k)) s.p[k] = sanaCampo(campi.find(f => f.k === k), v);
  return s;
}
/** Vero se una quota visibile è diversa da quella di norma. */
export function fuoriNorma(stato){
  const n = ripristina(stato).p;
  return campiDi(stato.fam).some(f => (f.se?.(stato.p) ?? true) && n[f.k] !== stato.p[f.k]);
}

export function codifica({ fam, p, solidi }){
  const q = new URLSearchParams({ o: OFF_V, f: fam });
  for (const f of campiDi(fam)) q.set(f.k, f.t === 'si' ? (p[f.k] ? '1' : '0') : p[f.k]);
  if (fam === 'libero') for (const s of solidi)
    q.append('s', [s.tipo, s.op, ...DIM.map(k => s[k] ?? ''), ...POS.map(k => s[k])].join('_'));
  return q.toString();
}

/** Link → stato. Ogni valore illeggibile torna a quello di partenza. */
export function decodifica(str){
  const q = new URLSearchParams(String(str || '').replace(/^[#?]/, ''));
  if (q.get('o') !== OFF_V || !Object.hasOwn(FAMIGLIE, q.get('f') ?? '')) return null;
  const s = nuovoStato(q.get('f'));
  for (const f of campiDi(s.fam)) if (q.has(f.k)) s.p[f.k] = sanaCampo(f, q.get(f.k));
  FAMIGLIE[s.fam].vecchio?.(q, s.p);
  /* un link più vecchio di un campo non lo contiene: vale la norma del SUO
     diametro, non quella del pezzo di partenza */
  for (const [k, v] of Object.entries(FAMIGLIE[s.fam].auto?.(s.p) ?? {}))
    if (!q.has(k)) s.p[k] = sanaCampo(campiDi(s.fam).find(f => f.k === k), v);
  if (s.fam === 'libero') s.solidi = q.getAll('s').slice(0, SOLIDI_MAX).map(t => {
    const v = t.split('_');
    const o = { tipo: v[0], op: v[1] };
    [...DIM, ...POS].forEach((k, i) => { if (v[i+2]) o[k] = v[i+2]; });
    return sanaSolido(o);
  });
  return s;
}

/** @returns {{errori:string[], avvisi:string[]}} gli errori impediscono l'export */
export function verifica({ fam, p, solidi }){
  const r = { errori: [], avvisi: [] };
  FAMIGLIE[fam].verifica(p, r, solidi);
  return r;
}
export const titolo = s => FAMIGLIE[s.fam].titolo(s.p);

/** Nome del file: parlante, ordinabile, senza caratteri scomodi. */
export const nomeFile = (s, ext) => 'officina-' + titolo(s).toLowerCase()
  .replace(/ø/g, 'd').replace(/ × /g, 'x').replace(/,/g, '.').replace(/[^a-z0-9.]+/g, '-') + '.' + ext;

/* ================= regole condivise ================= */
const siglaD = d => (MISURE.includes(d) ? 'M' : 'Ø') + it(d);
/** «M8», «1/4"-20 UNC», «Ø9,3»: un diametro in pollici con un passo che non è
    né UNC né UNF non è una misura americana, e non ne porta il nome. */
export function sigla({ d, passo }){
  const q = pollice(d), s = q?.serie.find(x => x.passo === passo);
  return s ? `${q.nome}-${s.tpi} ${s.tipo}` : q && passo === undefined ? q.nome : siglaD(d);
}
/** Millimetri → «1 1/4"» se è una frazione di pollice in trentaduesimi, o null. */
export function frazione(mm){
  let n = Math.round(mm / 25.4 * 32), b = 32;
  if (n < 1 || Math.abs(n / 32 * 25.4 - mm) > .011) return null;
  const intero = Math.floor(n / b);
  n -= intero * b;
  while (n && n % 2 === 0){ n /= 2; b /= 2; }
  return [intero || '', n ? `${n}/${b}` : ''].filter(Boolean).join(' ') + '"';
}
export function haFori(p){ return p.nx > 0 && p.ny > 0; }

/** Diametro della svasatura in superficie: resta comunque un filo di foro dritto. */
export const svasoD = p => p.foroD + 2 * Math.min(p.foroD / 2, p.h - .4);

export const altezzaTesta = p => p.testa === 'nessuna' ? 0
  : p.testa === 'svasata' ? Math.max(0, (p.testaD - p.d) / 2) : p.testaH;
/** Dove finisce la vite: la svasata si misura a filo, le altre sotto testa. */
export const altezzaVite = p => p.L + (p.testa === 'svasata' ? 0 : altezzaTesta(p));

function parete(r, mm, dove){
  if (mm < PARETE_MIN) r.errori.push(`Non resta materiale ${dove} (${it(mm)} mm).`);
  else if (mm < PARETE_OK) r.avvisi.push(`Solo ${it(mm)} mm ${dove}: fragile, meglio almeno 1,2.`);
}
function filettoStampabile(p, r, pre = ''){
  if (p.passo > p.d * .4) r.errori.push(`${pre}Passo troppo grande per un diametro di ${it(p.d)} mm.`);
  else if (p.passo < p.d / 80) r.errori.push(`${pre}Passo troppo fine per un diametro di ${it(p.d)} mm.`);
  else if (p.passo < .8) r.avvisi.push(`${pre}Passo di ${it(p.passo)} mm: con un ugello da 0,4 il filetto esce impastato. Per stamparlo serve un ugello più piccolo o la resina.`);
}

function verificaVite(p, r){
  filettoStampabile(p, r);
  const { rMin } = profiloFiletto(p, false);
  if (rMin < .05){ r.errori.push('Il gioco consuma tutto il gambo: riducilo, o riduci il passo.'); return; }
  const h = altezzaTesta(p), tot = altezzaVite(p), svasata = p.testa === 'svasata';
  if (tot > ALTEZZA_MAX) r.errori.push(`Alta ${it(tot)} mm: la stampante arriva a ${ALTEZZA_MAX}.`);
  if (p.testa !== 'nessuna' && p.testaD <= p.d * 1.05) r.errori.push('La testa deve essere più larga del gambo.');
  if (svasata && p.L < h + Math.min(2, .25 * p.d)) r.errori.push('Vite più corta della sua testa svasata.');
  const gambo = p.L - (svasata ? h : 0);
  if (p.Lf > gambo + .01 && !svasata) r.avvisi.push('Il tratto filettato supera il gambo: filettata tutta.');
  if (p.conDado) dadoLargo(p, p.dadoS, r);
  if (tot / p.d > 12) r.avvisi.push('Molto snella: stampala con il bordo (è già nel 3MF).');
  if (p.impronta === 'nessuna') return;

  const max = p.testa === 'nessuna' ? p.L / 2 : h;
  if (p.impronta !== 'esagono'){
    if (p.improntaP > max * .8) r.errori.push("L'intaglio taglia la testa: riduci la profondità.");
    if (p.chiave > (p.testa === 'nessuna' ? p.d : p.testaD) / 3) r.errori.push("L'intaglio è troppo largo.");
    return;
  }
  const rk = p.chiave / Math.sqrt(3);
  if (p.testa === 'nessuna'){
    parete(r, rMin - rk, 'attorno alla brugola');
    if (p.improntaP + rk > p.L - Math.min(1, .12 * p.L)) r.errori.push('La brugola attraversa tutto il pezzo.');
    return;
  }
  /* la brugola finisce a cono di 45°: qui si misura quanto ne arriva nel gambo */
  const nelGambo = p.improntaP >= h ? rk : rk - (h - p.improntaP);
  if (nelGambo > 0) parete(r, rMin - nelGambo, 'fra brugola e gambo');
  const bordo = svasata ? p.testaD / 2 - Math.min(p.improntaP, h)
    : p.testa === 'bombata' ? raggioBombata(p, 0) : p.testaD / 2;
  parete(r, bordo - rk, 'attorno alla brugola');
  if (p.improntaP + rk > tot - Math.min(1, .12 * tot)) r.errori.push('La brugola attraversa tutta la vite.');
}

/** La larghezza è libera, ma il foro ci deve stare dentro: si dice da quanto. */
function dadoLargo(p, s, r){
  const mm = s / 2 - p.d / 2 - p.gioco;
  if (mm < PARETE_MIN) r.errori.push(`Dado troppo stretto per questo filetto: serve più di ${it(Math.ceil((p.d + 2 * p.gioco + 2 * PARETE_MIN) * 10) / 10)} mm.`);
  else parete(r, mm, 'fra filetto ed esterno del dado');
}

function verificaDado(p, r){
  filettoStampabile(p, r);
  dadoLargo(p, p.s, r);
  if (p.tipo === 'flangiato'){
    if (p.flangiaH >= p.m) r.errori.push('La flangia è più alta del dado.');
    if (p.flangiaD <= p.s) r.avvisi.push('La flangia non sporge dal dado.');
  }
  if (p.m < 2 * p.passo) r.avvisi.push('Meno di due filetti in presa.');
}

/** Testa bombata: spianata dove tocca il piatto, mai oltre 45° di sbalzo. */
export function raggioBombata(p, z){
  const R = p.testaD / 2, r0 = Math.max(R * .3, R - .636 * p.testaH);
  return r0 + (R - r0) * Math.sin(Math.PI / 2 * Math.min(1, z / p.testaH));
}
