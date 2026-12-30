/* Ricetta di stampa dell'Officina, per oggetto, nello stesso formato del vaso
   (vcore.js, recipeObjectKeys). Il vaso va stampato quasi vuoto attorno a una
   parete piena; qui è il contrario: un filetto tiene per il nocciolo. */
const FISSAGGIO = ['vite', 'dado', 'rondella', 'distanziale'];

export function ricetta(base, { stato, X, Y, Z }, supporti = false){
  const { fam, p } = stato, fissaggio = FISSAGGIO.includes(fam);
  /* lo strato deve stare almeno otto volte nel passo, o i fianchi diventano gradini */
  const filettato = fam === 'vite' || fam === 'dado' || p.foro === 'filettato';
  const layer = filettato && p.passo < .8 ? .08 : filettato && p.passo < 1.6 ? .12 : base.layer;
  return { ...base, layer,
    walls: fissaggio || fam === 'staffa' ? 6 : 4,
    infill: fissaggio ? 60 : fam === 'staffa' || fam === 'ingranaggio' ? 40 : 20,
    /* il fondo pieno da 4 mm serviva alla tenuta del sapone */
    floorSolid: 1,
    support: supporti,
    brim: Z / Math.min(X, Y) > 3.5 ? 5 : 0 };
}
