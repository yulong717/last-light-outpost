/**
 * 168px 細緻版隊員底圖（約4–4.5頭身、成人56邏輯px、無手臂）的錨點：每個人的頭、臉、軀幹位置，配件和體型變形依這裡對位。
 * 168px 細緻版底圖（char168/crew_bases.webp，192 格）量測後 ÷3，不要手改。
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
  trench: { top: 6, headX0: 25, headX1: 37, eyeY: 14, faceX: 36, chinY: 19, neckY: 21, waistY: 37, cx: 29, torsoX0: 22, torsoX1: 37 },
  hoodie: { top: 6, headX0: 23, headX1: 38, eyeY: 14, faceX: 37, chinY: 20, neckY: 21, waistY: 37, cx: 29, torsoX0: 22, torsoX1: 36 },
  bruiser: { top: 5, headX0: 23, headX1: 37, eyeY: 15, faceX: 36, chinY: 17, neckY: 19, waistY: 36, cx: 29, torsoX0: 19, torsoX1: 38 },
  teen: { top: 12, headX0: 23, headX1: 38, eyeY: 20, faceX: 37, chinY: 25, neckY: 27, waistY: 39, cx: 29, torsoX0: 23, torsoX1: 36 },
  doctor: { top: 6, headX0: 23, headX1: 40, eyeY: 15, faceX: 37, chinY: 20, neckY: 21, waistY: 37, cx: 29, torsoX0: 21, torsoX1: 38 },
  police: { top: 6, headX0: 23, headX1: 39, eyeY: 14, faceX: 36, chinY: 18, neckY: 20, waistY: 37, cx: 29, torsoX0: 20, torsoX1: 37 },
  worker: { top: 6, headX0: 26, headX1: 39, eyeY: 14, faceX: 38, chinY: 18, neckY: 20, waistY: 37, cx: 30, torsoX0: 24, torsoX1: 36 },
  granny: { top: 12, headX0: 23, headX1: 41, eyeY: 20, faceX: 40, chinY: 25, neckY: 27, waistY: 39, cx: 29, torsoX0: 22, torsoX1: 36 },
  punk: { top: 6, headX0: 24, headX1: 39, eyeY: 16, faceX: 35, chinY: 19, neckY: 20, waistY: 36, cx: 30, torsoX0: 25, torsoX1: 36 },
  soldier: { top: 4, headX0: 25, headX1: 38, eyeY: 12, faceX: 35, chinY: 16, neckY: 18, waistY: 36, cx: 30, torsoX0: 23, torsoX1: 36 },
  office: { top: 6, headX0: 24, headX1: 38, eyeY: 13, faceX: 35, chinY: 20, neckY: 21, waistY: 37, cx: 29, torsoX0: 23, torsoX1: 34 },
  track: { top: 6, headX0: 24, headX1: 37, eyeY: 14, faceX: 35, chinY: 20, neckY: 21, waistY: 37, cx: 29, torsoX0: 23, torsoX1: 35 },
  overalls: { top: 6, headX0: 22, headX1: 38, eyeY: 16, faceX: 36, chinY: 19, neckY: 20, waistY: 37, cx: 28, torsoX0: 18, torsoX1: 39 },
  oldcoat: { top: 6, headX0: 25, headX1: 39, eyeY: 15, faceX: 37, chinY: 19, neckY: 20, waistY: 37, cx: 29, torsoX0: 22, torsoX1: 35 },
  fatman: { top: 8, headX0: 24, headX1: 38, eyeY: 16, faceX: 36, chinY: 20, neckY: 21, waistY: 37, cx: 29, torsoX0: 16, torsoX1: 41 },
  tinyold: { top: 17, headX0: 25, headX1: 41, eyeY: 26, faceX: 41, chinY: 30, neckY: 32, waistY: 42, cx: 29, torsoX0: 21, torsoX1: 37 },
  tall: { top: 2, headX0: 23, headX1: 39, eyeY: 11, faceX: 35, chinY: 17, neckY: 18, waistY: 35, cx: 28, torsoX0: 22, torsoX1: 34 },
  muscle: { top: 4, headX0: 24, headX1: 39, eyeY: 14, faceX: 39, chinY: 16, neckY: 18, waistY: 36, cx: 30, torsoX0: 16, torsoX1: 43 },
};
