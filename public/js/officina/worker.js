/* =====================================================================
   OFFICINA · Worker: geometria, verifica ed export fuori dal filo della pagina.
   È l'unico punto del sito che compila WebAssembly, e il permesso
   ('wasm-unsafe-eval') sta nella Content-Security-Policy di questo solo file
   (server/app.js): le pagine restano con la regola stretta.
   ===================================================================== */
import '../vcore.js';                                   // STL, 3MF e verifica: gli stessi del vaso
import Module from '/vendor/manifold/manifold.js';
import { creaOfficina } from './geometria.js';
import { ricetta } from './ricetta.js';
import { titolo } from './catalogo.js';

const V = globalThis.VCore;
const pronto = Module({ locateFile: () => '/vendor/manifold/manifold.wasm' })
  .then(w => { w.setup(); return creaOfficina(w); });

/* Normali per angolo: lisce sulle superfici curve, vive sugli spigoli. Con le
   normali per vertice una testa esagonale sembrerebbe di gomma. */
const COS_SPIGOLO = Math.cos(32 * Math.PI / 180);
function perSchermo({ pos, ind }){
  const nT = ind.length / 3, nV = pos.length / 3;
  const fn = new Float32Array(nT * 3), area = new Float32Array(nT), inizio = new Uint32Array(nV + 1);
  for (let t = 0; t < nT; t++){
    const a = ind[t*3]*3, b = ind[t*3+1]*3, c = ind[t*3+2]*3;
    const ux = pos[b]-pos[a], uy = pos[b+1]-pos[a+1], uz = pos[b+2]-pos[a+2];
    const wx = pos[c]-pos[a], wy = pos[c+1]-pos[a+1], wz = pos[c+2]-pos[a+2];
    const x = uy*wz-uz*wy, y = uz*wx-ux*wz, z = ux*wy-uy*wx, l = Math.hypot(x, y, z);
    area[t] = l;
    if (l > 0){ fn[t*3] = x/l; fn[t*3+1] = y/l; fn[t*3+2] = z/l; }
    for (let k = 0; k < 3; k++) inizio[ind[t*3+k] + 1]++;
  }
  for (let i = 0; i < nV; i++) inizio[i+1] += inizio[i];
  const facce = new Uint32Array(nT * 3), testa = inizio.slice(0, nV);
  for (let i = 0; i < ind.length; i++) facce[testa[ind[i]]++] = i / 3 | 0;
  const P = new Float32Array(nT * 9), N = new Float32Array(nT * 9);
  for (let i = 0; i < ind.length; i++){
    const v = ind[i], t = (i / 3 | 0) * 3;
    let x = 0, y = 0, z = 0;
    for (let q = inizio[v]; q < inizio[v+1]; q++){
      const f = facce[q], j = f * 3;
      if (fn[j]*fn[t] + fn[j+1]*fn[t+1] + fn[j+2]*fn[t+2] < COS_SPIGOLO) continue;
      x += fn[j]*area[f]; y += fn[j+1]*area[f]; z += fn[j+2]*area[f];
    }
    const l = Math.hypot(x, y, z);
    P.set(pos.subarray(v*3, v*3 + 3), i*3);
    if (l > 0){ N[i*3] = x/l; N[i*3+1] = y/l; N[i*3+2] = z/l; } else N[i*3+2] = 1;
  }
  return { pos: P, nor: N };
}

function verificaMesh(r){
  if (!r.parti) return r;
  for (const q of r.parti){
    const c = V.validateMesh(q.pos, q.ind, q.volume);
    if (!c.ok) return { ok:false, avvisi:r.avvisi, errori:[`${q.nome}: mesh non valida (${c.errors.join(' · ')})`] };
  }
  return r;
}

async function esegui({ tipo, stato, taglio, formato }){
  const officina = await pronto;
  const r = verificaMesh(officina.costruisci(stato, { taglio: tipo === 'anteprima' && taglio }));
  if (tipo === 'anteprima'){
    if (!r.parti) return r;
    const { parti, ...resto } = r;
    return { ...resto, parti: parti.map(({ nome, X, Y, Z, volume, pos, ind, sezione }) =>
      ({ nome, X, Y, Z, volume, ...perSchermo(sezione ?? { pos, ind }) })) };
  }
  if (!r.ok) return r;
  const nome = titolo(stato);
  const oggetti = r.piatto.posti.map(q => {
    const parte = r.parti[q.i];
    return { name: stato.p.copie > 1 ? `${parte.nome} #${q.k + 1}` : parte.nome, pos: parte.pos, ind: parte.ind,
             x: q.x, y: q.y, recipe: ricetta(V.RECIPE, parte, r.supporti) };
  });
  const buffer = formato === '3mf' ? await V.build3MF(oggetti, 'Officina: ' + nome)
    : V.plateSTL(oggetti, 'VORTICE officina: ' + nome);
  return { ok:true, buffer, tri: r.tri };
}

/* assegnato dopo l'import: vcore.js in un Worker installa il proprio */
self.onmessage = async e => {
  const { id, ...lavoro } = e.data;
  try{
    const r = await esegui(lavoro);
    const trasferibili = [r.buffer, ...(r.parti ?? []).flatMap(q => [q.pos?.buffer, q.nor?.buffer])].filter(Boolean);
    self.postMessage({ id, ...r }, trasferibili);
  }catch(err){
    self.postMessage({ id, ok:false, guasto:true, avvisi:[], errori:[String(err?.message || err)] });
  }
};
