/**
 * 新風格隊員底圖（3.5 頭身、成人56px/馬克60px、無手臂）的錨點：每個人的頭、臉、軀幹位置，配件和體型變形依這裡對位。
 * 由 tools/art/redraw_characters_720.py 重繪後從 crew_bases_regions.png 量出來，不要手改。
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
  trench: { top: 7, headX0: 20, headX1: 36, eyeY: 16, faceX: 36, chinY: 24, neckY: 24, waistY: 37, cx: 31, torsoX0: 20, torsoX1: 42 },
  hoodie: { top: 7, headX0: 24, headX1: 37, eyeY: 16, faceX: 34, chinY: 24, neckY: 24, waistY: 38, cx: 29, torsoX0: 21, torsoX1: 38 },
  bruiser: { top: 6, headX0: 22, headX1: 36, eyeY: 15, faceX: 36, chinY: 24, neckY: 24, waistY: 38, cx: 30, torsoX0: 20, torsoX1: 40 },
  teen: { top: 9, headX0: 22, headX1: 38, eyeY: 18, faceX: 38, chinY: 27, neckY: 26, waistY: 39, cx: 30, torsoX0: 22, torsoX1: 37 },
  doctor: { top: 7, headX0: 24, headX1: 37, eyeY: 16, faceX: 36, chinY: 24, neckY: 24, waistY: 37, cx: 31, torsoX0: 21, torsoX1: 42 },
  police: { top: 6, headX0: 28, headX1: 34, eyeY: 15, faceX: 34, chinY: 24, neckY: 23, waistY: 38, cx: 30, torsoX0: 21, torsoX1: 38 },
  worker: { top: 7, headX0: 28, headX1: 34, eyeY: 16, faceX: 34, chinY: 25, neckY: 24, waistY: 38, cx: 30, torsoX0: 21, torsoX1: 38 },
  granny: { top: 10, headX0: 22, headX1: 38, eyeY: 18, faceX: 38, chinY: 26, neckY: 26, waistY: 39, cx: 30, torsoX0: 22, torsoX1: 37 },
  punk: { top: 7, headX0: 24, headX1: 40, eyeY: 16, faceX: 40, chinY: 25, neckY: 24, waistY: 38, cx: 30, torsoX0: 23, torsoX1: 38 },
  soldier: { top: 3, headX0: 24, headX1: 40, eyeY: 13, faceX: 40, chinY: 21, neckY: 20, waistY: 36, cx: 29, torsoX0: 21, torsoX1: 38 },
  office: { top: 7, headX0: 24, headX1: 36, eyeY: 16, faceX: 36, chinY: 24, neckY: 24, waistY: 40, cx: 30, torsoX0: 22, torsoX1: 38 },
  track: { top: 7, headX0: 28, headX1: 36, eyeY: 16, faceX: 36, chinY: 23, neckY: 24, waistY: 38, cx: 29, torsoX0: 20, torsoX1: 38 },
  overalls: { top: 7, headX0: 27, headX1: 36, eyeY: 16, faceX: 36, chinY: 24, neckY: 24, waistY: 38, cx: 29, torsoX0: 19, torsoX1: 40 },
  oldcoat: { top: 8, headX0: 24, headX1: 36, eyeY: 17, faceX: 36, chinY: 24, neckY: 24, waistY: 38, cx: 29, torsoX0: 20, torsoX1: 38 },
  fatman: { top: 8, headX0: 24, headX1: 36, eyeY: 17, faceX: 36, chinY: 24, neckY: 24, waistY: 40, cx: 30, torsoX0: 18, torsoX1: 43 },
  tinyold: { top: 11, headX0: 26, headX1: 37, eyeY: 19, faceX: 36, chinY: 29, neckY: 26, waistY: 40, cx: 31, torsoX0: 24, torsoX1: 37 },
  tall: { top: 5, headX0: 24, headX1: 38, eyeY: 14, faceX: 35, chinY: 22, neckY: 22, waistY: 37, cx: 30, torsoX0: 22, torsoX1: 38 },
  muscle: { top: 6, headX0: 16, headX1: 41, eyeY: 15, faceX: 41, chinY: 24, neckY: 22, waistY: 38, cx: 28, torsoX0: 18, torsoX1: 38 },
};
