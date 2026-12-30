/* Scena dell'Officina: luce, piatto e comandi sono quelli dello Stage; cambiano
   le mesh (un numero qualsiasi di parti già pronte, con le loro normali) e la
   misura della scena, che qui va da una M3 a una piastra larga come il piatto. */
import * as THREE from '/vendor/three/build/three.module.js';
import { Stage } from '../stage.js';

const VISTA = new THREE.Vector3(235, 150, 300).normalize();

export class ScenaPezzi extends Stage {
  constructor({ container }){
    /* lo Stage segue l'altezza del primo slot: qui è un segnaposto invisibile */
    const slot = { ctx:{ Ht:40 }, pos:new Float32Array(9), idx:new Uint32Array(3), visible:false };
    super({ container, model:{ plateMode:false, slots:[slot] } });
    this.slot = slot;
    this.sync();
    this.gruppo = new THREE.Group();
    this.gruppo.rotation.x = -Math.PI / 2;               // dati Z-up, mondo Y-up
    this.gruppo.position.y = .02;
    this.scene.add(this.gruppo);
    /* la sezione arriva già tagliata e piena dal motore: nessun piano di taglio */
    this.pieno = new THREE.MeshStandardMaterial({
      color: this.material.color, roughness:.38, metalness:.05, envMapIntensity:.6 });
    this.geometrie = [];
    this.raggio = 0;
  }

  /**
   * @param {{parti:object[], piatto:object, Z:number}} r  risposta del Worker
   * @param {boolean} inquadra  forza una nuova inquadratura
   */
  mostra(r, inquadra){
    for (const g of this.geometrie) g.dispose();
    this.gruppo.clear();
    this.geometrie = r.parti.map(({ pos, nor }) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      return g;
    });
    for (const { i, x, y } of r.piatto.posti){
      const m = new THREE.Mesh(this.geometrie[i], this.pieno);
      m.position.set(x, y, 0);
      m.castShadow = m.receiveShadow = true;
      this.gruppo.add(m);
    }
    this.slot.ctx.Ht = r.Z;
    const raggio = Math.hypot(r.piatto.X, r.piatto.Y, r.Z) / 2;
    this.#ombre(raggio);
    /* chi ha già scelto un punto di vista lo tiene, finché il pezzo ci sta */
    if (inquadra || !this.raggio || Math.abs(Math.log(raggio / this.raggio)) > .3) this.#inquadra(raggio, r.Z);
  }

  #inquadra(raggio, Z){
    this.raggio = raggio;
    const stretto = Math.min(1, this.camera.aspect || 1);
    const dist = Math.min(940, Math.max(2, raggio * 3.2 / stretto));
    this.controls.minDistance = Math.max(.8, raggio * 1.15);
    /* un dado da un millimetro si guarda da tre: il piano vicino lo segue */
    this.camera.near = Math.min(1, raggio * .1);
    this.camera.updateProjectionMatrix();
    this.camHome.copy(VISTA).multiplyScalar(dist);
    this.camHome.y += Z * .45;
    this.intro = true;
  }

  /* la mappa d'ombra dello Stage copre tutto il piatto: su una M5 le ombre
     sarebbero più grosse del filetto */
  #ombre(raggio){
    const e = Math.min(280, Math.max(4, raggio * 2.2)), c = this.key.shadow.camera;
    c.left = -e; c.right = e; c.top = e; c.bottom = -e;
    c.updateProjectionMatrix();
    this.key.shadow.normalBias = 2.2 * e / 280;
  }
}
