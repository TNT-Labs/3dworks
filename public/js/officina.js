/* =====================================================================
   OFFICINA · pagina: modulo, anteprima, link e download.
   Il modulo nasce dal catalogo: aggiungere una famiglia là la fa comparire
   qui. Tutta la geometria sta nel Worker; niente viene spedito al server.
   ===================================================================== */
import { CAVI_MAX, FAMIGLIE, FAMIGLIA_KEYS, MISURE, OPERAZIONI, POLLICI, POSA, SOLIDI, SOLIDI_MAX, alBordo, altezzaTesta, codifica, decodifica, distanzaBordo, foriCavo, frazione, fuoriNorma,
         imposta, impostaMisura, it, materiale, nomeFile, nuovoSolido, nuovoStato, profiloFiletto, ripristina, sanaSolido, sulBordo, titolo, tonda, vitiPlacca } from './officina/catalogo.js';
import { ScenaPezzi } from './officina/scena.js';
import { saveBlob } from './exporter.js';
import { fmtBytes } from './format.js';
import { toast } from './toast.js';

const $ = id => document.getElementById(id);

function fatale(msg){
  $('fatalMsg').textContent = msg;
  $('fatal').style.display = 'flex';
}

const crea = (tag, attr = {}, ...figli) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr))
    k === 'class' ? e.className = v : k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...figli);
  return e;
};

/* ================= Worker ================= */
const GUASTO = 'Il motore geometrico non è partito: ricarica la pagina o aggiorna il browser.';
const SPENTO = { ok:false, guasto:true, avvisi:[], errori:[GUASTO] };
const attese = new Map();                                 // id → risposta
let seq = 0, spento = false;
/* indirizzo relativo a questo file: pagina e motore sono sempre della stessa
   versione (vedi improntaAsset in server/app.js) */
const worker = new Worker(new URL('./officina/worker.js', import.meta.url), { type:'module' });
worker.onmessage = ({ data }) => { attese.get(data.id)?.(data); attese.delete(data.id); };
worker.onerror = e => {
  e.preventDefault?.();
  spento = true;
  for (const [id, ok] of attese) ok({ id, ...SPENTO });
  attese.clear();
};

const chiedi = lavoro => new Promise(ok => {
  if (spento){ ok(SPENTO); return; }
  const id = ++seq;
  attese.set(id, ok);
  worker.postMessage({ id, ...lavoro });
});

/* ================= stato ================= */
let stato = decodifica(location.hash) ?? nuovoStato('vite');
let taglio = false, formato = '3mf', valido = false, scarico = false;
let inCorso = false, daRifare = false, inquadra = true, attesa;
let scena;

function cambia(nuovo, { subito = false } = {}){
  stato = nuovo;
  aggiorna();
  history.replaceState(null, '', '#' + codifica(stato));
  clearTimeout(attesa);
  attesa = setTimeout(costruisci, subito ? 0 : 90);
}

/* un solo lavoro alla volta, e l'ultimo stato vince: trascinando un cursore
   le richieste non si accodano */
async function costruisci(){
  if (inCorso){ daRifare = true; return; }
  inCorso = true;
  const mio = codifica(stato);
  const r = await chiedi({ tipo:'anteprima', stato, taglio });
  inCorso = false;
  if (daRifare || mio !== codifica(stato)){ daRifare = false; costruisci(); return; }
  try{
    if (r.parti){ scena?.mostra(r, inquadra); inquadra = false; }
    scheda(r);
  }catch(err){ console.error(err); scheda({ ok:false, avvisi:[], errori:[String(err.message || err)] }); }
}

/* ================= scheda ================= */
function scheda(r){
  valido = r.ok;
  const X = r.parti?.[0].X, Y = r.parti?.[0].Y, Z = r.parti?.[0].Z;
  $('caption').className = 'stage-caption ' + (r.ok ? r.avvisi.length ? 'warn' : 'ok' : 'bad');
  $('capDot').className = 'dot ' + (r.ok ? r.avvisi.length ? 'warn' : 'ok' : 'bad');
  $('capTxt').textContent = r.ok ? `${titolo(stato)} · ${mm(X)} × ${mm(Y)} × ${mm(Z)} mm` : r.errori[0];
  const { nome: mat, densita } = materiale(stato), g = r.volume / 1000 * densita;
  const righe = r.parti ? [
    ...r.parti.map(q => [r.parti.length > 1 ? q.nome : 'Ingombro', `${mm(q.X)} × ${mm(q.Y)} × ${mm(q.Z)} mm`]),
    ...datiFiletto(),
    ['Pezzi sul piatto', String(r.piatto.posti.length)],
    ['Volume', r.volume < 1000 ? `${it(r.volume.toFixed(r.volume < 10 ? 2 : 0))} mm³` : `${it((r.volume / 1000).toFixed(r.volume < 1e4 ? 2 : 1))} cm³`],
    [`Peso massimo in ${mat}`, g < .1 ? 'meno di 0,1 g' : `${it(g.toFixed(r.volume < 1e4 ? 1 : 0))} g`],
  ] : [];
  $('misure').replaceChildren(...righe.map(([k, v]) => crea('div', { class:'row' },
    crea('span', { class:'k' }, k), crea('span', { class:'dots' }), crea('span', { class:'v' }, v))));
  $('avvisi').replaceChildren(
    ...r.errori.map(t => crea('p', { class:'notice notice--bad' }, t)),
    ...r.avvisi.map(t => crea('p', { class:'notice notice--warn' }, t)));
  /* le misure di un pezzo che non esiste non devono sembrare quelle a schermo */
  $('stage').classList.toggle('superato', !r.parti);
  pulsante();
}
const mm = v => it(v.toFixed(v < 5 ? 2 : 1));

function datiFiletto(){
  const { fam, p } = stato;
  const interno = fam === 'dado' || fam === 'distanziale' && p.foro === 'filettato';
  if (fam !== 'vite' && !interno) return [];
  const f = profiloFiletto(p, interno);
  const out = [['Filetto stampato', `Ø ${it(2 * (interno ? f.rMin : f.rMax))} / ${it(2 * (interno ? f.rMax : f.rMin))} mm`]];
  const inch = fam === 'vite' && POLLICI.some(q => q.d === p.d) && frazione(p.L);
  if (inch) out.push(['Lunghezza in pollici', inch]);
  if (fam === 'vite' && p.testa === 'svasata') out.push(['Altezza della testa', `${mm(altezzaTesta(p))} mm`]);
  return out;
}

function pulsante(){
  $('dl').disabled = !valido || scarico;
  $('dl').classList.toggle('busy', scarico);
  $('dlTxt').textContent = scarico ? 'Preparo il file…' : `Scarica ${formato.toUpperCase()}`;
}

/* ================= modulo ================= */
let campi = [];                                           // [{aggiorna()}] del modulo corrente

function selettore(id, opzioni, onChange){
  /* la terza voce, se c'è, è il gruppo: le opzioni di un gruppo sono già vicine */
  const s = crea('select', { id, class:'campo' });
  let gruppo = s;
  for (const [v, t, g] of opzioni){
    if (g && gruppo.label !== g) s.append(gruppo = crea('optgroup', { label:g }));
    gruppo.append(crea('option', { value:v }, t));
  }
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

/** Casella numerica: applica mentre si scrive se il valore è nei limiti,
    corregge solo quando si esce dal campo. */
function casella(id, f, leggi, scrivi){
  const n = crea('input', { id, type:'number', class:'campo num', min:f.min, max:f.max, step:f.step, inputMode:'decimal', autocomplete:'off' });
  n.addEventListener('input', () => {
    if (n.value !== '' && +n.value >= f.min && +n.value <= f.max) scrivi(n.value);
  });
  n.addEventListener('change', () => { if (n.value !== '') scrivi(n.value); n.value = leggi(); });
  n.addEventListener('keydown', e => { if (e.key === 'Enter') n.blur(); });
  return { el:n, aggiorna(){ if (document.activeElement !== n) n.value = leggi(); } };
}

const colora = r => {
  const k = (r.value - r.min) / (r.max - r.min) * 100;
  r.style.background = `linear-gradient(90deg,var(--acc) ${k}%,#2c2822 ${k}%)`;
};

function campoNumero(f){
  const id = 'f_' + f.k, scrivi = v => cambia(imposta(stato, f.k, v));
  const c = casella(id, f, () => stato.p[f.k], scrivi);
  /* Da 0,5 a 200 mm su un cursore di 300 pixel le misure piccole starebbero
     tutte nel primo: sulle corse lunghe la scala è fitta in basso. */
  const E = (f.max - f.min) / f.step > 500 ? 2.5 : 1, corsa = f.max - f.min;
  const r = crea('input', { type:'range', min:0, max:1000, step:E > 1 ? 1 : 'any', tabIndex:-1, 'aria-hidden':'true' });
  const daCursore = () => +(Math.round((f.min + corsa * (r.value / 1000) ** E) / f.step) * f.step).toFixed(3);
  r.addEventListener('input', () => scrivi(daCursore()));
  const lab = crea('label', { htmlFor:id }, f.label);
  const el = crea('div', { class:'ctl' },
    crea('div', { class:'lr' }, lab, crea('span', { class:'valore' }, c.el, crea('i', {}, f.u))), r,
    ...(f.nota ? [crea('p', { class:'fine mt-4' }, f.nota)] : []));
  return { el, aggiorna(){
    el.hidden = !(f.se?.(stato.p) ?? true);
    if (f.etichetta) lab.textContent = f.etichetta(stato.p);
    c.aggiorna();
    if (document.activeElement !== r || daCursore() !== stato.p[f.k]) r.value = 1000 * ((stato.p[f.k] - f.min) / corsa) ** (1 / E);
    colora(r);
  } };
}

function campoScelta(f){
  const s = selettore('f_' + f.k, f.opts, v => cambia(imposta(stato, f.k, v), { subito:true }));
  const el = crea('div', { class:'ctl ctl--riga' }, crea('label', { htmlFor:s.id }, f.label), s,
    ...(f.nota ? [crea('p', { class:'fine' }, f.nota)] : []));
  return { el, aggiorna(){ el.hidden = !(f.se?.(stato.p) ?? true); s.value = stato.p[f.k]; } };
}

function campoSi(f){
  const c = crea('input', { type:'checkbox', id:'f_' + f.k });
  c.addEventListener('change', () => cambia(imposta(stato, f.k, c.checked), { subito:true }));
  const el = crea('div', { class:'ctl ctl--riga' }, crea('label', { htmlFor:c.id }, f.label), c);
  return { el, aggiorna(){ el.hidden = !(f.se?.(stato.p) ?? true); c.checked = stato.p[f.k]; } };
}

function campoMisura(f){
  /* senza passo (la rondella) UNC e UNF sono la stessa misura */
  const conPasso = 'passo' in stato.p;
  const gruppi = [['Metriche', MISURE.map(d => [String(d), 'M' + d])],
    ...(conPasso ? [0, 1].map(i => [['Pollici UNC (passo grosso)', 'Pollici UNF (passo fine)'][i],
        POLLICI.map(q => [`${q.d}|${q.serie[i].passo}`, `${q.nome}-${q.serie[i].tpi} ${q.serie[i].tipo}`])])
      : [['Pollici', POLLICI.map(q => [String(q.d), q.nome])]])];
  const s = selettore('misura', [['', 'Su misura']],
    v => { if (v) cambia(impostaMisura(stato, ...v.split('|').map(Number)), { subito:true }); else { s.blur(); $('f_' + f.k).focus(); $('f_' + f.k).select(); } });
  s.append(...gruppi.map(([label, voci]) => crea('optgroup', { label }, ...voci.map(([v, t]) => crea('option', { value:v }, t)))));
  const voci = new Set([...s.options].map(o => o.value));
  const corrente = ({ d, passo }) => [String(d), `${d}|${passo}`].find(v => voci.has(v)) ?? '';
  const el = crea('div', { class:'ctl ctl--riga ctl--misura' }, crea('label', { htmlFor:'misura' }, 'Misura'), s);
  const norma = crea('button', { type:'button', class:'mini', id:'norma' }, 'Riporta alle quote di norma');
  norma.addEventListener('click', () => cambia(ripristina(stato), { subito:true }));
  el.append(norma);
  return { el, aggiorna(){ el.hidden = !(f.se?.(stato.p) ?? true); norma.hidden = !fuoriNorma(stato); s.value = corrente(stato.p); } };
}

/** Menu delle coppie di misure comuni: compila più campi insieme. */
function campoSerie(f){
  const voci = f.serie.flatMap(([, l]) => l.map(q => q.v));
  const s = selettore('misura', [['', 'Su misura']], i => {
    if (i === ''){ s.blur(); $('f_' + f.k).focus(); $('f_' + f.k).select(); return; }
    cambia(Object.entries(voci[i]).reduce((q, [k, v]) => imposta(q, k, v), stato), { subito:true });
  });
  let n = 0;
  s.append(...f.serie.map(([label, l]) => crea('optgroup', { label }, ...l.map(q => crea('option', { value:String(n++) }, q.t)))));
  return { el: crea('div', { class:'ctl ctl--riga' }, crea('label', { htmlFor:'misura' }, 'Misura'), s),
    aggiorna(){ const i = voci.findIndex(v => Object.entries(v).every(([k, x]) => stato.p[k] === x)); s.value = i < 0 ? '' : String(i); } };
}

/** Fori per i cavi: pianta della placca vista dal davanti, con i fori da
    trascinare, e sotto le quote esatte di ciascuno. */
function campoFori(lista){
  const S = (tag, attr = {}) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
    return e;
  };
  const set = (e, attr) => { for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v); };
  const svg = S('svg', { class:'pianta', role:'img', 'aria-label':'Pianta della placca vista dal davanti' });
  const sagoma = S('rect', { class:'pianta-placca' }), viti = S('g'), fori = [];
  /* un mezzo foro si vede solo dove c'è la placca; un millimetro in più copre la linea del bordo */
  const ritaglio = S('clipPath', { id:'ritaglio' }), dentro = S('rect'), gruppo = S('g', { 'clip-path':'url(#ritaglio)' });
  ritaglio.append(dentro);
  svg.append(ritaglio, sagoma, viti, gruppo);
  const righe = Array.from({ length:CAVI_MAX }, (_, k) => {
    const i = k + 1, g = S('g', { class:'pianta-foro' }), c = S('circle'), t = S('text');
    t.textContent = i;
    g.append(c, t); gruppo.append(g); fori.push({ g, c, t });
    let presa = null;
    const punto = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [q.x, -q.y]; };
    g.addEventListener('pointerdown', e => {
      const [x, y] = punto(e);
      presa = [stato.p[`c${i}x`] - x, stato.p[`c${i}y`] - y];
      g.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    g.addEventListener('pointermove', e => {
      if (!presa) return;
      const [x, y] = punto(e), { p } = stato, X = p.X / 2, Y = (tonda(p) ? p.X : p.Y) / 2;
      const mezzo = (v, l) => Math.round(Math.max(-l, Math.min(l, v)) * 2) / 2;
      let q = { x:mezzo(x + presa[0], X), y:mezzo(y + presa[1], Y) };
      /* appena il foro taglierebbe il bordo ci si aggancia, e diventa un mezzo foro */
      if (distanzaBordo(p, q.x, q.y) < p[`c${i}d`] / 2) q = alBordo(p, q.x, q.y);
      cambia(imposta(imposta(stato, `c${i}x`, q.x), `c${i}y`, q.y));
    });
    for (const fine of ['pointerup', 'pointercancel']) g.addEventListener(fine, () => { presa = null; });
    const caselle = lista.filter(f => f.foro === i).map(f => {
      const q = casella('f_' + f.k, f, () => stato.p[f.k], v => cambia(imposta(stato, f.k, v)));
      campi.push(q);
      return crea('label', {}, crea('span', {}, `${f.label} foro ${i}`), q.el);
    });
    return crea('div', { class:'quote' }, ...caselle);
  });
  const ridisponi = crea('button', { type:'button', class:'mini', id:'ridisponi' }, 'Ridisponi i fori');
  ridisponi.addEventListener('click', () => cambia(imposta(stato, 'disp', stato.p.disp), { subito:true }));
  const el = crea('div', { class:'ctl' }, svg,
    crea('p', { class:'fine mb-12' }, 'vista dal davanti, come sul muro: trascina i fori o scrivi le quote in mm dal centro (X a destra, Y in alto) · portato fino al bordo, il foro diventa un semicerchio sul lato · nell\'anteprima 3D la placca è a faccia in giù, come si stampa, e appare specchiata'),
    ...righe, ridisponi);
  return { el, aggiorna(){
    const { p } = stato, tondo = tonda(p), X = p.X, Y = tondo ? p.X : p.Y, attivi = foriCavo(p);
    el.hidden = !attivi.length;
    set(svg, { viewBox:`${-X / 2 - 2} ${-Y / 2 - 2} ${X + 4} ${Y + 4}` });
    const rx = tondo ? X / 2 : Math.min(p.R, X / 2, Y / 2);
    set(sagoma, { x:-X / 2, y:-Y / 2, width:X, height:Y, rx });
    set(dentro, { x:-X / 2 - 1, y:-Y / 2 - 1, width:X + 2, height:Y + 2, rx:rx + 1 });
    viti.replaceChildren(...vitiPlacca(p).map(([x, y]) => S('rect', { class:'pianta-vite',
      x:x - (p.asola + p.foroD) / 2, y:-y - p.foroD / 2, width:p.asola + p.foroD, height:p.foroD, rx:p.foroD / 2 })));
    fori.forEach(({ g, c, t }, k) => {
      const f = attivi[k];
      g.toggleAttribute('hidden', !f);
      righe[k].hidden = !f;
      if (!f) return;
      set(c, { cx:f.x, cy:-f.y, r:f.d / 2 });
      const mezzo = sulBordo(p, f), b = mezzo ? alBordo(p, f.x, f.y) : { nx:0, ny:0 };
      g.classList.toggle('pianta-mezzo', mezzo);
      set(t, { x:f.x - b.nx * f.d * .24, y:-f.y + b.ny * f.d * .24, 'font-size':mezzo ? Math.min(f.d * .4, X * .06) : Math.max(X * .035, Math.min(f.d * .6, X * .06)) });
    });
  } };
}

function modulo(){
  campi = [];
  const sezioni = FAMIGLIE[stato.fam].sezioni.map(({ titolo: t, campi: lista }) => {
    const conFori = lista.filter(f => f.foro);
    const miei = lista.filter(f => !f.foro).flatMap(f => {
      const c = { num:campoNumero, sel:campoScelta, si:campoSi }[f.t](f);
      return f.misura ? [campoMisura(f), c] : f.serie ? [campoSerie(f), c] : [c];
    });
    if (conFori.length) miei.push(campoFori(conFori));
    campi.push(...miei);
    return crea('section', {}, crea('h2', { class:'sec' }, t), ...miei.map(c => c.el));
  });
  if (stato.fam === 'libero') sezioni.push(moduloLibero());
  $('modulo').replaceChildren(...sezioni);
}

/* ================= pezzo libero ================= */
function cambiaSolidi(solidi, rifai = true){
  cambia({ ...stato, solidi }, { subito:rifai });
  if (rifai){ modulo(); aggiorna(); }
}

function moduloLibero(){
  const schede = stato.solidi.map((s, i) => {
    const pre = `s${i}_`, sostituisci = (q, rifai) => cambiaSolidi(stato.solidi.map((x, k) => k === i ? sanaSolido(q) : x), rifai);
    const tipo = selettore(pre + 'tipo', Object.entries(SOLIDI).map(([k, v]) => [k, v.nome]),
      v => { const { x, y, z, rx, ry, rz, op } = stato.solidi[i]; sostituisci({ tipo:v, op, x, y, z, rx, ry, rz }, true); });
    const op = selettore(pre + 'op', Object.entries(OPERAZIONI), v => sostituisci({ ...stato.solidi[i], op:v }, true));
    tipo.value = s.tipo; op.value = s.op;
    tipo.setAttribute('aria-label', `Forma del solido ${i + 1}`);
    op.setAttribute('aria-label', `Operazione del solido ${i + 1}`);
    const griglia = chiavi => crea('div', { class:'quote' }, ...chiavi.map(([k, f]) => {
      const c = casella(pre + k, f, () => stato.solidi[i]?.[k], v => sostituisci({ ...stato.solidi[i], [k]:v }, false));
      campi.push(c);
      return crea('label', {}, crea('span', {}, f.label), c.el);
    }));
    const azione = (testo, nome, fn, spento) => {
      const b = crea('button', { type:'button', class:'mini', title:nome, 'aria-label':`${nome} il solido ${i + 1}`, disabled:!!spento }, testo);
      b.addEventListener('click', fn);
      return b;
    };
    const sposta = (d) => { const l = [...stato.solidi]; [l[i], l[i+d]] = [l[i+d], l[i]]; cambiaSolidi(l); };
    return crea('div', { class:'solido solido--' + s.op },
      crea('div', { class:'solido-testa' }, op, tipo),
      griglia(['a', 'b', 'c', 'n'].filter(k => SOLIDI[s.tipo][k]).map(k => [k, SOLIDI[s.tipo][k]])),
      griglia(Object.entries(POSA)),
      crea('div', { class:'solido-azioni' },
        azione('↑', 'Anticipa', () => sposta(-1), i === 0),
        azione('↓', 'Posticipa', () => sposta(1), i === stato.solidi.length - 1),
        azione('Duplica', 'Duplica', () => cambiaSolidi(stato.solidi.toSpliced(i + 1, 0, { ...s, ...stato.solidi[i] })), stato.solidi.length >= SOLIDI_MAX),
        azione('Elimina', 'Elimina', () => cambiaSolidi(stato.solidi.toSpliced(i, 1)))));
  });
  const piu = crea('button', { type:'button', class:'btn btn--ghost btn--block', id:'addSolido', disabled:stato.solidi.length >= SOLIDI_MAX }, 'Aggiungi un solido');
  piu.addEventListener('click', () => cambiaSolidi([...stato.solidi, nuovoSolido()]));
  return crea('section', {}, crea('h2', { class:'sec' }, 'Solidi'),
    crea('p', { class:'fine mb-12' }, 'si applicano in ordine, dall\'alto in basso · quote in mm, rotazioni in gradi · il pezzo finito si appoggia da solo sul piatto'),
    ...schede, piu);
}

function aggiorna(){ for (const c of campi) c.aggiorna(); }

/* ================= famiglie ================= */
function famiglie(){
  $('famiglie').replaceChildren(...FAMIGLIA_KEYS.map(k => {
    const b = crea('button', { type:'button', class:'preset' + (k === stato.fam ? ' active' : ''), 'aria-pressed': String(k === stato.fam) },
      crea('b', {}, FAMIGLIE[k].nome), crea('span', {}, FAMIGLIE[k].nota));
    b.dataset.f = k;
    b.addEventListener('click', () => { if (k !== stato.fam) apri(nuovoStato(k)); });
    return b;
  }));
}
function apri(nuovo){
  stato = nuovo;
  inquadra = true;
  famiglie();
  modulo();
  cambia(stato, { subito:true });
}

/* ================= comandi ================= */
$('segFmt').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  formato = b.dataset.f;
  for (const x of $('segFmt').children){ x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); }
  $('nota3mf').hidden = formato !== '3mf';
  $('notaStl').hidden = formato !== 'stl';
  pulsante();
});

$('dl').addEventListener('click', async () => {
  if (!valido || scarico) return;
  scarico = true; pulsante();
  const s = stato, f = formato;
  const r = await chiedi({ tipo:'export', stato:s, formato:f });
  scarico = false; pulsante();
  if (!r.ok){ toast(r.errori[0]); return; }
  const blob = new Blob([r.buffer], { type: f === '3mf' ? 'model/3mf' : 'model/stl' });
  saveBlob(blob, nomeFile(s, f));
  toast(`${nomeFile(s, f)} · ${fmtBytes(blob.size)} · mesh chiusa e verificata`);
});

$('tCut').addEventListener('click', () => {
  taglio = !taglio;
  $('tCut').classList.toggle('on', taglio);
  $('tCut').setAttribute('aria-pressed', String(taglio));
  daRifare = inCorso;
  if (!inCorso) costruisci();
});
$('tView').addEventListener('click', () => scena?.resetView());
$('tSpin').addEventListener('click', () => scena?.toggleAutoRotate());
$('tLink').addEventListener('click', async () => {
  try{ await navigator.clipboard.writeText(location.href); toast('Link copiato: riapre questo pezzo con le stesse misure.'); }
  catch{ toast('Copia il link dalla barra degli indirizzi: contiene già tutte le misure.'); }
});
$('tShot').addEventListener('click', async () => {
  if (scena) saveBlob(await scena.snapshot(), nomeFile(stato, 'png'));
});
window.addEventListener('hashchange', () => {
  const s = decodifica(location.hash);
  if (s && codifica(s) !== codifica(stato)) apri(s);
});

/* ================= avvio ================= */
try{
  scena = new ScenaPezzi({ container: $('stage') });
  scena.on('spin', on => { $('tSpin').classList.toggle('on', on); $('tSpin').setAttribute('aria-pressed', String(on)); });
  scena.start();
}catch(err){
  /* senza WebGL si perde l'anteprima, non il pezzo: misure ed export restano */
  console.error(err);
  scena = null;
  toast('Anteprima 3D non disponibile su questo browser: misure e download funzionano lo stesso.', 8000);
}
try{ apri(stato); }catch(err){ console.error(err); fatale(String(err.message || err)); }
