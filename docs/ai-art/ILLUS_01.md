# 插圖第 1 批（Meta AI 主圖＋像素後處理）

範圍：首頁主視覺、序章劇情格 7 張、章節插圖 10 張、探索事件分鏡 18 張、QTE 漫畫 30 格。全部靜態圖。

流程：meta.ai 生主圖（每 id 挑 1 張，存 `C:\AI\llo-tools\art\meta\raw\illus01\<id>.jpg`，不進 git）
→ `python tools/art/ai/build_illus01.py build` → 裁到目標比例、縮到邏輯尺寸、OKLab k-means 限色（每張 24–32 色）、
有序抖色只用在天空漸層、保留插畫明暗（滿版場景不加外框；透明底的 pop/logo 加 1 px 外框）
→ `public/assets/sprites/illus/<key>.png`，並改寫 `src/art/illusAssets.ts` 清單 → BootScene 預載同名 key。

選擇性裁切：`raw/illus01/crops.json` `{"<id>": [x0, y0, x1, y1]}`（原圖像素）。

## 共用提示詞片段

- STYLE：`detailed 16-bit pixel art illustration, video game cutscene, limited palette, crisp pixels, cinematic composition, night, cold blue and teal shadows with warm orange lamp light accents, drifting fog, post-apocalyptic small Taiwanese city, no text, no letters, no logo, no watermark, no border`
- AKAI：`Akai, a slim Taiwanese high-school boy, short messy black hair, plain white T-shirt, dark long trousers, black sneakers`
- ZOMBIE：`fog zombies with pale grey-green skin, ragged off-white torn T-shirts and blue jeans, hunched, empty glowing eyes`
- COMIC（只用在 QTE）：`American comic book panel drawn as pixel art, bold black ink outlines, halftone dot shading, dramatic speed lines`

序章是黃昏（夕陽），其他是夜晚；序章把 STYLE 的 `night, cold blue…` 換成 `sunset, orange-pink sky, long purple shadows`。

## 提示詞（id → 比例 → 目標 key／尺寸）

### 首頁
| id | 比例 | key | 提示詞（後面接 STYLE） |
| --- | --- | --- | --- |
| menu | 16:9 | illus_menu 320×180 | Wide shot at night: a small fortified outpost built from a corner convenience store, sandbag walls, barbed wire, one warm lamp still burning on the roof. In the foreground center-bottom, AKAI seen from behind, holding a baseball bat, facing the outpost. Thick fog over the street, silhouettes of ZOMBIE crowd far away in the fog on the left and right, crescent moon, empty upper third of the image for a title. |
| logo | 21:9 | illus_logo 144×50（透明底，顯示 2 倍） | A decorative empty title plaque for a game logo, weathered dark metal plate with rivets, rusty edges, a small warm lamp glow on top, barbed wire wrapped at the corners, completely blank center, flat solid magenta (#FF00FF) background. |

### 序章（黃昏）
| id | 比例 | key | 提示詞 |
| --- | --- | --- | --- |
| pro_roof | 21:9 | cine_pro_roof 200×75 | School rooftop panorama at sunset, water tower, AKAI asleep sitting against the water tower, distant city skyline with a column of black smoke. |
| pro_wake | 1:1 | cine_pro_wake 100×90 | Extreme close-up of AKAI's face as his eyes snap open, sunset light from the left on his face, sweat, rooftop sky behind. |
| pro_yard | 16:9 | cine_pro_yard 140×85 | View looking down over a school rooftop railing at the sports field below: a group of people walking wrong, shambling ZOMBIE, one body lying on the running track. |
| pro_grab | 1:1 | cine_pro_grab 75×66 | Action close-up: AKAI's hand grabbing a wooden baseball bat leaning against a concrete wall, motion blur. |
| pro_door | 16:9 | cine_pro_door 157×100 | A school stairwell door bursting inward, glass window shattering, a ZOMBIE face pushing through the broken window, dramatic impact. |
| pro_hand | 16:9 | cine_pro_hand 46×28（透明底） | A single grey-green zombie hand and forearm reaching sideways, clawing fingers, torn sleeve, isolated on flat solid magenta (#FF00FF) background. |
| missing | 16:9 | cine_missing 80×45 | Dark empty school hallway with a flickering ceiling light, nothing else. |

### 章節插圖（夜晚，21:9 → 400×120，地平線在下方 1/8）
| id | 地標 |
| --- | --- |
| school | a Taiwanese high school building with a clock on the facade, sports field gate |
| downtown | downtown street with tall signboards, burning cars, orange fire glow |
| nightmarket | abandoned night market, rows of stalls with red lanterns and tarps |
| homes | narrow alley of old residential apartments, iron window grilles, a few lit windows |
| market | traditional wet market hall with tin roof and shutters |
| hospital | hospital entrance with a red cross sign, ambulance with flashing lights |
| police | police station with blue lights, barricades, abandoned patrol car |
| checkpoint | military checkpoint with sandbags, concrete barriers, floodlight tower |
| gas | gas station canopy with one flickering light, fuel pumps |
| outpost | the survivors' outpost: fortified corner store with sandbags and a warm lamp |

提示詞：`Wide panoramic establishing shot at night: <地標>. ZOMBIE silhouettes shambling through low ground fog. ` + STYLE

### 探索事件分鏡（21:9 → 284×86，各區域共用一張）
| id | 內容 |
| --- | --- |
| stash | untouched storeroom, half-open door letting light in, piled cardboard boxes, one box open showing supplies |
| locked | locked steel cabinet with chain and big padlock, something rattling inside |
| floor | rotten floor with only a few beams left over a dark hole, glowing eyes below |
| ambush | a ZOMBIE bursting out of a wardrobe at the viewer |
| door | a jammed metal roller shutter half open, light and supply crates visible under the gap |
| sleepers | a hall full of motionless sleeping ZOMBIE standing in the dark, supplies behind them |
| patrol | a ZOMBIE wandering a parking lot under a street lamp, parked cars |
| trapped | a survivor waving on top of a bus surrounded by a ring of ZOMBIE |
| quiet | a huge hulking fat ZOMBIE sleeping slumped against a doorway |
| hold | warehouse with stacked ammo crates, shadows of zombies at the doorway |
| trader | stranger in a gas mask raising both hands beside a small campfire |
| wounded | wounded survivor sitting against a wall holding their leg, pool of blood |
| trap | thin tripwire across a corridor tied to a rusty grenade on the wall |
| cache | supply crates behind a chain-link fence, a ZOMBIE at the gate |
| shelter | door barricaded with furniture, zombies pounding from outside |
| armory | row of locked gun cabinets, a ZOMBIE in a police uniform standing beside them |
| horde | a massive horde of ZOMBIE pouring out of red fog |
| walk | AKAI walking right along a ruined street, overturned car, distant shadows |

提示詞：`Interior/exterior scene, side view, low camera: <內容>. ` + STYLE

### QTE 漫畫（16:9 → 128×78，6 事件 × s1/s2/great/ok/fail，各區域共用）
字幕見 `src/data/comics.ts`；每格提示詞 = 該格字幕的英文場景＋COMIC＋STYLE；fail 格加 `red tint`。
