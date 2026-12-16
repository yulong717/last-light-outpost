/**
 * 清掉影格裡與主體不相連的小碎塊（char168 待機格頭髮旁的粉／灰殘點）：
 * 只保留最大連通塊與夠大的塊（>= 最大塊 2%），漂浮物件不進立繪。
 * 純邏輯（不碰 Phaser），方便守門測試。
 */
export function cleanPortraitSpecks(px: Uint8ClampedArray, w: number, h: number): void {
  const seen = new Uint8Array(w * h);
  const comps: number[][] = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || px[i * 4 + 3] === 0) continue;
    const comp: number[] = [];
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      comp.push(j);
      const x = j % w;
      const y = (j / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (!seen[k] && px[k * 4 + 3] > 0) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    comps.push(comp);
  }
  if (!comps.length) return;
  const largest = Math.max(...comps.map((c) => c.length));
  for (const comp of comps) {
    if (comp.length >= Math.max(24, largest * 0.02)) continue;
    for (const j of comp) px[j * 4 + 3] = 0;
  }
}
