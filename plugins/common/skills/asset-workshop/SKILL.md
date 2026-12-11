---
name: asset-workshop
description: 효과음(WAV)·이펙트 텍스처(PNG, 플립북)·3D 캐릭터 스프라이트(검사 E, 회전·걷기 시트)를 생성형 AI 없이 코드로 만든다. "공방", "효과음 만들어줘", "이펙트 뽑아줘", "검사 3D", "걷기 시트", "4방향 시트", "asset workshop" 같은 요청에 사용. PC·클라우드 세션은 명령줄 도구로, 모바일 앱은 아티팩트 페이지로 쓴다.
---

# 등불상단 공방 (asset-workshop)

Claude 가 만든 **절차 생성 도구**. 외부 AI 서비스·API 키 없이 코드만으로 에셋을 뽑는다.
이 폴더에 들어 있는 것:

| 파일 | 내용 |
|---|---|
| `workshop.html` | 도구 본체. 브라우저로 열면 바로 쓰는 한 장짜리 페이지 (효과음 / 이펙트 텍스처 / 캐릭터 3D 탭) |
| `workshop.js` | 명령줄 도구. `workshop.html` 을 그대로 불러 파일을 뽑는다 |

## 어디서 어떻게 쓰나
- **모바일 앱·브라우저**: 아티팩트 페이지를 연다 → https://claude.ai/artifact/DKvrN5aWVLuEkGWCxuKPyV
  (소유자 전용 링크. 만들기·미리 듣기·저장까지 화면에서 된다. 효과음은 zip 으로 묶여 저장된다)
- **클라우드·PC 세션**: 사용자가 "효과음 몇 개 뽑아줘" 처럼 말하면 Claude 가 명령줄 도구를 돌린다.
  스킬 폴더 경로는 이 스킬을 불렀을 때 표시되는 기본 폴더(Base directory)다. 아래에서 `$W` 로 적는다.
- **내 컴퓨터에서 직접**: `workshop.html` 을 더블클릭해도 된다 (저장은 일반 다운로드. 채팅은 쉬운 말만 됨).

## 채팅 칸 (말로 주문하기) — 토큰을 가장 적게 쓰는 길
페이지 맨 위 입력칸에 "금화 소리 더 높고 짧게", "폭발 이펙트 파랗게", "검사 옆모습 칼 겨눔" 처럼 적는다.
- **쉬운 말은 페이지 안 해석기가 바로 처리한다 (토큰 0).** 프리셋 이름, 높게·낮게·짧게·울림, 색 이름, 크기, 자세·방향·배경·외형, 저장·시트
- **못 알아들은 말만 Claude(기본 '빠름' 모델)에게 한 번 묻는다.** 짧은 안내문 + 최근 6턴 + 현재 상태만 보내고(약 3~4천 자), JSON 동작 하나로 받는다. 도구 왕복 없음
- 앞에 `?` 를 붙이면 바로 Claude 에게 묻는다. '꼼꼼' 을 고르면 더 좋은 모델(사용량 더 씀)
- 사용량은 보는 사람 자신의 Claude 사용량에서 나간다. 처음 한 번 허용 창이 뜬다
- **새 소리**는 "레시피"(레이어 JSON)로 만들어져 그 브라우저에만 저장된다(목록에 ✦).
  계속 쓰려면 '레시피 복사' → Claude Code 세션에 붙여 넣기 → 아래 "레시피를 고정할 때"
- 이펙트 모양을 새로 만들기, 새 캐릭터 만들기는 채팅으로 안 된다 → Claude Code 세션에서 `workshop.html` 코드를 고친다
- 자주 못 알아듣는 말이 있으면 채팅 코드의 단어표(`AS` 효과음 별칭, `AV` 이펙트 별칭, `COL` 색, `FILL` 군말)에 단어를 넣는다 → 토큰 0 범위가 넓어진다

## 명령줄 사용법
```bash
node $W/workshop.js list                                   # 만들 수 있는 것
node $W/workshop.js sfx coin --n 3 --out out/              # 효과음 후보 3개 (씨앗만 다름)
node $W/workshop.js sfx swing --pitch -3 --tempo 90 --reverb 20
node $W/workshop.js vfx flame --size 256 --color '#ffb347' --out out/
node $W/workshop.js hero --mode ready --view side --bg dark --skin teal --out out/
node $W/workshop.js hero-sheet --kind walk --frames 8 --size 256 --out out/
node $W/workshop.js hero-sheet --kind turn --size 512 --out out/   # 정면·3/4·옆·뒤
```
- 효과음: Node 만 있으면 된다 (Node 18 이상).
- 이펙트·3D: Playwright(크로미움)가 필요하다. 클라우드 세션에는 깔려 있다. PC 에 없으면
  `npm i -g playwright && npx playwright install chromium`.
- 3D 는 three.js 를 쓴다. 처음 한 번 `~/.cache/asset-workshop` 에 npm 으로 받아 두고(registry.npmjs.org), 안 되면 jsdelivr CDN 에서 받는다.
- `--out` 이 `.wav`/`.png` 로 끝나면 그 파일 이름으로, 아니면 폴더로 본다. 기본 `./workshop_out`.
- 레시피: `node $W/workshop.js sfx --recipe '<복사한 JSON>' --n 3` (파일 경로도 됨)
- 3D 옵션: `--mode idle|walk|ready`, `--view front|q34|side|back|<라디안>`, `--elev`, `--dist`, `--t 0~1`,
  `--bg none|field|dark`, `--skin base|crimson|teal|night`, 색 바꾸기 `--cloak --capelet --scarf --eye --trim --hat '#rrggbb'`.

## 진행 순서 (꼭 지킬 것)
1. 무엇을 몇 개 만들지 확인한다. 애매하면 추천을 붙여 한 번만 묻는다.
2. 후보를 **여러 개** 뽑는다 (`--n 3`, 또는 색·외형만 바꿔 여러 장).
3. 후보를 사용자에게 보여 준다. 이미지는 한 장에 모은 비교 시트로, 효과음은 파일로 보낸다.
4. **사용자가 고른 것만** 저장소에 넣는다 (저장소 CLAUDE.md 의 승인 규칙을 따른다).
5. AI·도구 사용 기록을 남긴다 (아래).

## 등불상단(lantern-caravan)에 넣을 때
파이프라인의 수동 등록 명령을 쓴다. 고른 것만 `--approve` 를 붙인다.
```bash
python pipeline/gen.py import --lane sfx --id pick_gold --file out/sfx_coin_v2.wav --tool workshop
python pipeline/gen.py import --lane sfx --id pick_gold --file out/sfx_coin_v2.wav --tool workshop --approve   # 사용자가 고른 뒤
```
공방 프리셋 → 에셋 목록 id 대응은 lantern-caravan 의 `docs/PIPELINE.md` "코드 공방" 절에 있다.
레인 세션 규칙(쓰기는 `assets/<레인>/` 안에서만)도 그대로 지킨다.

## 레시피를 고정할 때 (사용자가 채팅에서 복사한 JSON 을 줬을 때)
1. `node $W/workshop.js sfx --recipe '<JSON>' --n 3` 으로 들어 보고 후보를 사용자에게 보낸다
2. 사용자가 좋다고 하면 `workshop.html` 의 `const RECIPES=[` 배열에 한 줄로 넣는다 (`id` 는 짧은 영문)
3. 아래 "도구를 고칠 때" 순서로 확인·아티팩트 재게시·버전 올리기

## 고지·라이선스
- 결과물은 Claude 가 쓴 코드로 합성·렌더한 것이다. 생성형 이미지·오디오 모델은 쓰지 않는다.
  그래도 Claude(AI)가 만든 코드의 출력이므로 `AI_DISCLOSURE.md` 에 "코드 공방(Claude 작성 절차 생성 코드)으로 제작" 이라고 적는다.
  Steam 이 이것을 AI 생성 콘텐츠로 보는지는 **확인 안 됨** → 적어 두는 쪽으로 처리한다.
- three.js(MIT)는 **도구 안에서만** 쓴다. 게임 빌드에는 넣지 않으므로 게임 고지문에는 필요 없다.
- 글꼴은 Google Fonts(OFL)를 페이지 표시용으로만 불러온다. 결과물에는 들어가지 않는다.
- 3D 검사 E 는 등불상단 오리지널 캐릭터다. 다른 작품의 캐릭터를 흉내 내는 모델은 만들지 않는다.

## 도구를 고칠 때
- `workshop.html` 하나만 고치면 명령줄·아티팩트 모두 같은 코드를 쓴다.
- 효과음 엔진(레시피 `RECIPES`·`fromRecipe` 포함)은 `/*ENGINE*/` ~ `/*END*/` 사이에 둔다 (명령줄 도구가 이 구간만 떼어 Node 에서 실행). DOM 을 쓰면 안 된다.
- 페이지 API: `window.WORKSHOP` — `sfx.list() / sfx.wav(id, seed, {p,t,b,r})`, `vfx.list() / vfx.png(id, {size,color,seed})`,
  `hero.render(opts) / hero.sheet(opts)`, `saveFile(name, blob, zipIt)`.
- 고친 뒤 `node $W/workshop.js list` 와 `sfx`·`vfx`·`hero` 를 한 번씩 돌려 확인하고,
  아티팩트도 새 버전으로 올린다 (publish_files, slug `63d23d1b-2551-427d-bb31-823c571e3794`, 파일 `workshop.html` → `index.html`).
  아티팩트는 `downloads`(파일 저장)와 `sample`(채팅에서 Claude 호출) 기능을 선언해 두었다. 선언은 새 버전에도 그대로 유지된다.
- 고친 뒤 `plugins/common/.claude-plugin/plugin.json` 의 `version` 을 올린다.
