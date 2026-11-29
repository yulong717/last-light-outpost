# Meta AI 產圖清單與提示詞（新風格 v2）

照順序產生。每一項：**目的 → 提示詞（直接貼）→ 注意**。

## 共用規則

- **一張圖一個東西**。分解動作不要排成 9／12 格，除非清單註明。
- **背景一律洋紅 #FF00FF**。灰底會和冷灰角色一起被去背，綠幕會吃掉橄欖綠。
- **不要任何文字**（標籤、招牌字另外做）。
- **同一角色的第 2 張以後，都上傳第 1 張（待機站姿）當參考圖**，提示詞開頭加 `Same character as the reference image, same outfit, same colors, same size and proportions.`
- 每項先出 2–4 張，挑最好的一張存檔。檔名建議：`角色_編號_動作.png`（例：`soldier_03_rifle_aim.png`）。

### 風格段 `[STYLE]`（每個提示詞最後都接這段）

```
128x128 retro arcade pixel art, chunky visible square pixels, extremely thick black pixel outlines, desaturated dark olive green and cold grey tones, cold grey realistic wasteland style, single light source from the upper left, no anti-aliasing, no smooth gradients, no text, no letters, no logo, no ground, no floor, no cast shadow, solid flat magenta #FF00FF background
```

### 人物段 `[BODY]`（人物、怪物用）

```
full body, three-quarter view facing front-right, body height is 3 times head height, ONE single head only, oversized head, chunky limbs, the whole figure fully visible with empty space around it, feet at the bottom of the figure
```

---

## 第 0 步：鎖定風格與比例（1–2 張）

**0-1 比例並排圖**

目的：同一張圖裡定好主角、殭屍、物件的相對大小和色盤，之後所有東西都對照它。

```
A lineup on one ground line, all at the same scale, evenly spaced, not overlapping, from left to right: a survivor soldier in a gas mask and olive military gear holding nothing, a rotting grey-green zombie in a torn grey shirt, a wooden supply crate, a rusty oil drum, a short strip of cracked asphalt ground under all of them. Each character full body, three-quarter view facing front-right, body height is 3 times head height, ONE single head only, oversized head, chunky limbs. [STYLE]
```

注意：這張是唯一允許有地面的圖。

---

## 第 1 步：主要角色（每個角色做一組）

把 `{CHARACTER}` 換成角色描述，例如：
`a survivor soldier wearing a gas mask with two round filters, goggles on a hooded olive helmet, olive military jacket and trousers, tactical vest with pouches, knee pads, heavy boots, a large backpack`

| # | 動作 | 用途 | 誰要做 |
| --- | --- | --- | --- |
| 1 | 待機站姿、空手 | 整個角色的基準 | 全部 |
| 2 | 走路「雙腳最開」 | 走路循環的首尾幀 | 全部 |
| 3 | 雙手長槍瞄準 | 步槍／霰彈／狙擊／十字弓共用 | 用長槍的角色 |
| 4 | 單手槍瞄準 | 手槍 | 用手槍的角色 |
| 5 | 單手近戰舉起 | 揮砍首幀 | 近戰角色 |
| 6 | 單手近戰揮到底 | 揮砍尾幀 | 近戰角色 |
| 7 | 投擲舉手 | 汽油彈／手榴彈 | 會投擲的角色 |
| 8 | 被打後仰 | 受擊 | 戰鬥角色 |
| 9 | 倒地平躺、頭在左 | 死亡、擊倒 | 戰鬥角色 |

NPC（醫生、商人等）只做 1、2，最多加 8、9。

**1-1 待機站姿（空手）**
```
{CHARACTER}, standing still in a relaxed idle pose, both arms hanging at the sides, both hands empty and clearly visible, feet shoulder-width apart, [BODY]. [STYLE]
```

**1-2 走路（雙腳最開）**
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, walking to the right, captured at the moment of the longest stride: front leg stepping forward with the heel down, back leg extended behind with the toes on the ground, arms swinging opposite to the legs, both hands empty, [BODY]. [STYLE]
```

**1-3 雙手長槍瞄準**（A、B 各出幾張，試做時比較哪個好用）

A（空手做握姿，武器之後疊上去）：
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, standing in a two-handed rifle aiming stance facing right, as if holding an invisible rifle: the rear hand closed at chest height near the shoulder, the front hand closed further forward at chest height, elbows bent, NO weapon in the hands, [BODY]. [STYLE]
```
B（拿一把標準步槍）：
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, standing in a two-handed aiming stance facing right, holding a plain dark grey assault rifle level at chest height with both hands, the rifle pointing straight to the right, [BODY]. [STYLE]
```

**1-4 單手槍瞄準**（空手版；要拿槍版就把 `as if holding an invisible pistol ... NO weapon` 換成 `holding a plain dark grey pistol`）
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, aiming to the right with one arm stretched straight forward at shoulder height as if holding an invisible pistol, the hand closed in a grip, the other arm relaxed at the side, NO weapon in the hands, [BODY]. [STYLE]
```

**1-5 單手近戰舉起**
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, winding up a one-handed overhead swing: the weapon hand raised high behind the head, closed in a grip as if holding an invisible machete, the body twisted back, weight on the back foot, NO weapon in the hands, [BODY]. [STYLE]
```

**1-6 單手近戰揮到底**
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, at the end of a one-handed downward swing to the right: the weapon arm swung down and forward in front of the body, the hand closed in a grip as if holding an invisible machete, the body leaning forward, weight on the front foot, NO weapon in the hands, [BODY]. [STYLE]
```

**1-7 投擲舉手**
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, about to throw: the throwing arm pulled far back behind the head, the hand closed around an invisible small object, the other arm pointing forward to the right, NO object in the hands, [BODY]. [STYLE]
```

**1-8 被打後仰**
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, recoiling from a heavy hit: the head snapped back, the upper body bent backward to the left, both arms flung forward and up, the feet still on the ground, hands empty. Only this one character, no attacker, no weapon, no object, no effects, no blood. [BODY]. [STYLE]
```

**1-9 倒地平躺（頭在左）**
```
Same character as the reference image, same outfit, same colors, same size and proportions. {CHARACTER}, lying flat on the back on the ground, seen from the side, head on the LEFT, feet on the RIGHT, face up, arms limp beside the body, legs straight, the whole body visible, hands empty. ONE single head only, oversized head, chunky limbs. [STYLE]
```

注意：
- 1-3 到 1-7 的 A 版（空手做握姿）圖像模型不一定畫得好。試做階段兩版都出，再決定武器是「疊上去」還是「畫進去」。
- 角色若會被殭屍換色系統用到（隊員也想要換色），之後另外給分區遮罩，這裡不用管。

---

## 第 2 步：武器「拿在手上」版本

**2-1 長槍組**（一張 5 把）
```
Five weapons in one row, all at the same scale, evenly spaced, not overlapping, each in a pure side view pointing to the RIGHT, horizontal, no hands: an assault rifle, a pump shotgun, a bolt-action sniper rifle with a scope, a crossbow, a hunting rifle. The assault rifle is 1/2 the height of a standing person. Rusty worn metal, olive tape on the grips. [STYLE]
```

**2-2 單手武器組**（一張 5 把）
```
Five weapons in one row, all at the same scale, evenly spaced, not overlapping, each in a pure side view pointing to the RIGHT, horizontal, handle on the left, no hands: a heavy pistol, a machete, a fire axe, a rusty iron pipe, a stun baton. Rusty worn metal, olive tape wrapped grips, wooden handles. [STYLE]
```

**2-3 投擲與副手**（一張 4 個）
```
Four items in one row, all at the same scale, evenly spaced, not overlapping, pure side view, no hands: a molotov cocktail bottle with a cloth wick, a round fragmentation grenade, a rusty iron riot shield seen from the side, a flashlight. [STYLE]
```

注意：
- 不要文字標籤（你原本那張有 ASSAULT RIFLE 等字，那張可以留著當圖示）。
- 有挑中的武器，最後我會切成單張、標握把點和槍口點。

---

## 第 3 步：怪物（每種做 4–5 張）

把 `{MONSTER}` 換成下表描述。每種做：3-1 站姿、3-2 走路雙腳最開、3-3 攻擊伸手、3-4 倒地，有特殊招式的加 3-5。

| 怪物 | `{MONSTER}` 描述 |
| --- | --- |
| 一般行屍 | `a rotting zombie with grey-green skin, sunken dark eyes, bald head with a few stray hairs, a torn ragged grey shirt, dark blue-grey trousers, worn shoes, hunched` |
| 跑屍 | `a thin lanky fast zombie, very skinny limbs, grey-green skin stretched over the bones, torn grey tank top, ripped dark trousers, barefoot, leaning far forward` |
| 巨屍 | `a huge brute zombie, very broad shoulders, thick barrel chest and thick arms, narrow waist, no belly, small head, grey-green skin, torn grey shirt stretched over the chest, dark trousers, heavy boots, hunched` |
| 胖爆屍 | `a bloated fat zombie with a huge swollen belly full of glowing green pus blisters, grey-green skin, torn stained shirt that does not cover the belly, short legs` |
| 爬行屍 | `a legless crawling zombie, the body ends at the waist with torn rags, dragging itself on two thin arms, grey-green skin, torn grey shirt, very low to the ground` |
| 吐酸屍 | `a zombie with a swollen throat and a distended jaw, green acid drooling from the mouth, grey-green skin, torn hospital gown, thin arms` |
| 尖叫屍 | `a gaunt zombie with a huge open screaming mouth and long stringy hair, grey-green skin, torn dark dress, long thin arms` |
| 防暴屍 | `a zombie in broken police riot gear: cracked helmet with a visor, body armor vest, shin guards, grey-green skin visible on the arms and face` |

**3-1 站姿**
```
{MONSTER}, standing in an idle pose facing right, [BODY]. [STYLE]
```
**3-2 走路（雙腳最開）**
```
Same creature as the reference image, same look, same colors, same size and proportions. {MONSTER}, shambling to the right, captured at the moment of the longest stride, both arms reaching forward, [BODY]. [STYLE]
```
（爬行屍改成：`dragging itself to the right, one arm reaching far forward and gripping the ground, the other arm pulled back under the body`）

**3-3 攻擊伸手**
```
Same creature as the reference image, same look, same colors, same size and proportions. {MONSTER}, lunging to the right to grab and bite, both arms stretched far forward, mouth wide open, head thrust forward, the feet planted. Only this one creature, no victim, no object. [BODY]. [STYLE]
```
**3-4 倒地（頭在左）**
```
Same creature as the reference image, same look, same colors, same size and proportions. {MONSTER}, lying dead flat on the back on the ground, seen from the side, head on the LEFT, feet on the RIGHT, arms limp, the whole body visible, ONE single head only. [STYLE]
```
**3-5 特殊招式（只做有招式的）**
- 胖爆屍：`... the swollen belly bursting open at the moment of exploding, green gas puffing out, the body still standing`
- 吐酸屍：`... leaning forward and spitting a stream of bright green acid to the right, the jaw wide open`
- 尖叫屍：`... screaming with the head thrown back, mouth wide open, arms spread to the sides`

套法：`Same creature as the reference image, same look, same colors, same size and proportions. {MONSTER}` 加上面的招式描述，再加 `, [BODY]. [STYLE]`。

---

## 第 4 步：場景（每個地區一組，下例是「廢棄超市街」）

**4-1 遠景（可左右無縫）**
```
Wide panoramic far background layer for a 2D side-scrolling game, seamlessly tileable left and right: an overcast grey sky with heavy clouds over a distant ruined city skyline silhouette, broken high-rise buildings, no foreground objects, no ground, no people. 128x128 retro arcade pixel art style, chunky visible square pixels, desaturated cold grey and dark olive tones, no anti-aliasing, no text. 2:1 wide image
```

**4-2 中景牆面模組（出 3–5 張，每張一段）**
```
A single straight section of a ruined concrete wall for a 2D side-scrolling game, seen exactly from the front, flat, the left and right edges cut straight so sections can be placed side by side, cracks, rust stains, exposed rebar, no objects in front of it, no people, no ground. Variation: {VARIANT}. [STYLE]
```
`{VARIANT}` 依序換：`plain cracked wall` / `wall with a broken shop window` / `wall with a collapsed hole in the middle` / `wall with a rusty metal door` / `wall with a faded poster area left blank`

**4-3 地面帶（可左右無縫）**
```
A horizontal strip of cracked asphalt road with a broken concrete curb at the top edge, seen from the side with a slight top-down angle, seamlessly tileable left and right, small cracks and patches, no objects, no people. [STYLE]
```

**4-4 物件（一張一個，或一張排好互不重疊）**
所有物件都用同一個角度：
```
{PROP}, seen from the side with a slight top-down angle, the bottom edge flat as if standing on the ground, isolated single object, centered. [STYLE]
```
`{PROP}` 清單：
- `a rusty abandoned compact car with broken windows`
- `a broken vending machine with cracked glass`
- `a pile of olive sandbags`
- `a barbed wire fence section between two posts`
- `a bent street lamp`
- `a pile of rubble and trash`
- `a rusty shopping cart`
- `a torn olive camping tent`
- `a wooden supply crate`
- `an olive ammo box`
- `a grey first aid case with a dull red cross`
- `a rusty oil drum with fire burning on top`
- `a cracked concrete barrier block`
- `a metal trash can`
- `a toppled road sign`

招牌另外做（有字＋無字兩版）：
```
A rusty broken shop sign board, {TEXT}, seen from the front, isolated single object. [STYLE 但去掉 no text, no letters]
```
`{TEXT}` 換：`with the big letters GAS` / `with the big letters SUPERMART` / `with no letters, blank and faded`

**4-5 貼花（一張排好，互不重疊）**
```
A sheet of small flat ground decals for a 2D side-scrolling game, all seen from the side with a slight top-down angle, evenly spaced, not overlapping: oil puddle, crack lines, scattered bricks, broken glass, empty cans, dry weeds, a dark stain, paper trash. [STYLE]
```

---

## 第 5 步：漫畫試做（1–2 格）

```
A single comic panel for a post-apocalyptic zombie game cutscene, 128x128 retro arcade pixel art style, chunky visible square pixels, extremely thick black pixel outlines, desaturated dark olive green and cold grey tones, cinematic composition: {SCENE}. No speech bubbles, no text. 16:9 wide panel
```
`{SCENE}` 例：`the gas-mask soldier crouching behind sandbags at night, a burning oil drum lighting his face, a horde of zombie silhouettes in the fog behind`

注意：對白框和字由遊戲加，不要讓 AI 畫。

---

## 交件方式

- 每張圖存原檔（不要截圖、不要壓縮），檔名照建議格式。
- 放到 repo `art/meta/`（我再建資料夾），或丟到 Claude 的專案檔案庫。
- 先交第 0 步＋士兵的 1-1、1-2、1-3（A、B 兩版），我先跑試做。確定新流程可行，再照清單量產。
