(async () => {
  for (let i = 0; i < 60 && !__game.scene.isActive('Menu'); i++) await new Promise((r) => setTimeout(r, 500));
  const H = await import('/src/render/HiResAssets.ts');
  const T = __game.textures;
  const ids = ['knife', 'machete', 'bat', 'axe', 'katana'];
  const keys = ['zombie_basic', 'zombie_brute', 'crew_bases', 'crew_bases_regions', 'player', 'player_regions', ...ids.map((i) => `wpn_${i}_body`)];
  const done = [];
  for (const key of keys) {
    if (!T.exists(key)) continue;
    const t = T.get(key);
    const src = t.getSourceImage();
    const fr = t.getFrameNames(false).map((n) => { const f = t.get(n); return [n, f.cutX, f.cutY, f.cutWidth, f.cutHeight]; });
    const cv = document.createElement('canvas'); cv.width = src.width * 2; cv.height = src.height * 2;
    const cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(src, 0, 0, cv.width, cv.height);
    T.remove(key);
    const nt = T.addCanvas(key, cv);
    for (const [n, x, y, w, h] of fr) nt.add(n, 0, x * 2, y * 2, w * 2, h * 2);
    H.shrinkTexture(nt, 2);
    done.push(key);
  }
  return done.join(',');
})()
