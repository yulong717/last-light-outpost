/**
 * 新風格隊員底圖（6.5 頭身、無手臂）的錨點：每個人的頭、臉、軀幹位置，配件和體型變形依這裡對位。
 * 由 tools/art/ai/crew_sheet.py 從 crew_bases.png／crew_bases_regions.png 量出來，不要手改。
 * 座標都是單格（64×64）內的位置。
 */
export interface BaseAnchors {
  /** 頭頂（第一個不透明列，含頭髮或帽子） */
  top: number;
  /** 頭部左右（不含外框） */
  headX0: number;
  headX1: number;
  /** 眼睛那一列 */
  eyeY: number;
  /** 臉最前緣（鼻尖）x */
  faceX: number;
  /** 下巴最低一列 */
  chinY: number;
  /** 肩膀（上衣開始）那一列 */
  neckY: number;
  /** 腰（褲子開始）那一列 */
  waistY: number;
  /** 軀幹中線 */
  cx: number;
  /** 胸口左右（不含外框） */
  torsoX0: number;
  torsoX1: number;
}

export const CREW_BASE_ANCHORS: Record<string, BaseAnchors> = {
  trench: { top: 3, headX0: 26, headX1: 34, eyeY: 10, faceX: 33, chinY: 14, neckY: 19, waistY: 33, cx: 29, torsoX0: 21, torsoX1: 38 },
  hoodie: { top: 2, headX0: 25, headX1: 35, eyeY: 9, faceX: 33, chinY: 13, neckY: 15, waistY: 32, cx: 29, torsoX0: 21, torsoX1: 37 },
  bruiser: { top: 3, headX0: 28, headX1: 34, eyeY: 10, faceX: 33, chinY: 14, neckY: 19, waistY: 33, cx: 30, torsoX0: 20, torsoX1: 37 },
  teen: { top: 1, headX0: 26, headX1: 35, eyeY: 8, faceX: 33, chinY: 13, neckY: 17, waistY: 32, cx: 30, torsoX0: 22, torsoX1: 37 },
  doctor: { top: 2, headX0: 25, headX1: 35, eyeY: 10, faceX: 34, chinY: 13, neckY: 16, waistY: 32, cx: 29, torsoX0: 21, torsoX1: 38 },
  police: { top: 1, headX0: 24, headX1: 36, eyeY: 8, faceX: 34, chinY: 13, neckY: 19, waistY: 32, cx: 29, torsoX0: 21, torsoX1: 38 },
  worker: { top: 2, headX0: 25, headX1: 35, eyeY: 9, faceX: 33, chinY: 13, neckY: 17, waistY: 32, cx: 29, torsoX0: 21, torsoX1: 38 },
  granny: { top: 2, headX0: 24, headX1: 36, eyeY: 9, faceX: 35, chinY: 13, neckY: 17, waistY: 32, cx: 30, torsoX0: 22, torsoX1: 36 },
  punk: { top: 2, headX0: 26, headX1: 36, eyeY: 9, faceX: 34, chinY: 13, neckY: 16, waistY: 32, cx: 30, torsoX0: 23, torsoX1: 37 },
  soldier: { top: 2, headX0: 25, headX1: 35, eyeY: 9, faceX: 34, chinY: 13, neckY: 17, waistY: 32, cx: 29, torsoX0: 21, torsoX1: 36 },
  office: { top: 2, headX0: 26, headX1: 34, eyeY: 9, faceX: 33, chinY: 13, neckY: 17, waistY: 32, cx: 29, torsoX0: 22, torsoX1: 37 },
  track: { top: 3, headX0: 28, headX1: 34, eyeY: 10, faceX: 33, chinY: 14, neckY: 17, waistY: 33, cx: 29, torsoX0: 20, torsoX1: 38 },
  overalls: { top: 2, headX0: 27, headX1: 34, eyeY: 9, faceX: 33, chinY: 13, neckY: 15, waistY: 32, cx: 29, torsoX0: 19, torsoX1: 39 },
  oldcoat: { top: 3, headX0: 26, headX1: 34, eyeY: 10, faceX: 33, chinY: 14, neckY: 15, waistY: 33, cx: 29, torsoX0: 21, torsoX1: 37 },
  fatman: { top: 2, headX0: 26, headX1: 34, eyeY: 9, faceX: 34, chinY: 13, neckY: 14, waistY: 32, cx: 30, torsoX0: 19, torsoX1: 40 },
  tinyold: { top: 9, headX0: 27, headX1: 35, eyeY: 15, faceX: 34, chinY: 19, neckY: 22, waistY: 36, cx: 30, torsoX0: 24, torsoX1: 37 },
  tall: { top: 2, headX0: 26, headX1: 36, eyeY: 9, faceX: 34, chinY: 13, neckY: 16, waistY: 32, cx: 29, torsoX0: 22, torsoX1: 38 },
  muscle: { top: 3, headX0: 25, headX1: 34, eyeY: 10, faceX: 33, chinY: 14, neckY: 15, waistY: 33, cx: 29, torsoX0: 18, torsoX1: 39 },
};
