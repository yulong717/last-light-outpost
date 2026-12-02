(async () => {
  for (let i = 0; i < 60 && !__game.scene.isActive('Menu'); i++) await new Promise((r) => setTimeout(r, 500));
  const sc = __game.scene.getScene('Menu');
  const ZC = await import('/src/art/ZombieComposer.ts');
  const ZG = await import('/src/art/ZombieGore.ts');
  const CA = await import('/src/art/CrewArt.ts');
  const CG = await import('/src/data/crewGen.ts');
  const MG = await import('/src/art/MeleeGrip.ts');
  const WA = await import('/src/art/WeaponArt.ts');
  const keys = [];
  const pats = ['plain', 'police', 'hivis', 'fire', 'camo', 'tank', 'scrubs', 'jumpsuit'];
  let n = 0;
  for (const base of ['basic', 'brute']) {
    for (const p of pats) {
      n++;
      const look = { skin: n % 3 ? [120 + n * 7, 1.1, 0.95] : [-1, 1, 1], shirt: 0x3a5a8a + n * 0x10203, pants: 0x2a3a5a, shirtPattern: p, pantsPattern: n % 2 ? 'camo' : 'plain', backpack: n % 3 === 0 ? 0x6a4a2a : null, blood: n % 3, widen: n % 2 ? 1 : 1.1, seed: 100 + n, base, hair: n % 4 === 1 ? { style: ['long', 'ponytail', 'bob'][n % 3], color: 0x3a2a1a } : null, skirt: n % 5 === 0 ? 0x803040 : null };
      const k = ZC.composeZombie(sc, look);
      keys.push(k);
      if (n % 3 === 0) { keys.push(ZG.armlessTexture(sc, k), ZG.crawlTexture(sc, k), ZG.crawlTexture(sc, k, true), ZG.goreParts(sc, k)); }
    }
  }
  for (const role of ['shooter', 'medic', 'engineer']) for (let s = 1; s <= 8; s++) {
    const pr = CG.generateCrewProfile(role, s * 17 + role.length);
    const key = `test_crew_${role}_${s}`;
    if (CA.paintLookTexture(sc, key, pr.look)) keys.push(key);
  }
  for (const id of ['knife', 'machete', 'bat', 'axe', 'katana']) { const r = MG.rotatedWeapon(sc, id); if (r) keys.push(r.key); }
  for (const k of ['player']) { const r = WA.stripArms(sc, k); if (r) keys.push(r); }
  const out = {};
  for (const k of keys) {
    if (!k || !sc.textures.exists(k)) { out[k] = 'MISSING'; continue; }
    const t = sc.textures.get(k);
    const src = t.getSourceImage();
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    const frames = t.getFrameNames(false).map((f) => { const fr = t.get(f); return [f, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, fr.width, fr.height].join(','); }).join(';');
    out[k] = { img: c.toDataURL('image/png'), frames };
  }
  window.__dump = out;
  return Object.keys(out).length;
})()
