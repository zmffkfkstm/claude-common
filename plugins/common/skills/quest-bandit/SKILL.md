---
name: quest-bandit
description: 가상 유저 수천 명으로 퀘스트 추천을 시험하는 시뮬레이터이자, 게임에 그대로 넣는 추천 엔진(톰슨 샘플링 밴딧). 유저마다 퀘스트 루트와 난이도를 골라 주고 완료/포기를 보고 배운다. 밴딧·고정 규칙·무작위를 완료율·보상·루트 점유율·엔트로피로 비교하고, 세대 학습과 실제 플레이 기록으로 계속 나아진다. "퀘스트 밴딧", "퀘스트 시뮬레이터", "밴딧 돌려줘", "밴딧 학습시켜줘", "퀘스트 추천 넣어줘", "루트가 획일화되는지 봐줘", "이 정책 채택해줘", "플레이 기록으로 학습해줘", "quest bandit" 같은 요청에 사용. 웹(JS)·Godot 4 게임에 쓴다.
---

# 퀘스트 밴딧 (quest-bandit)

`$B` = 이 스킬 폴더(Base directory). 설치할 것 없음(Node 18+). **결과는 도구가 낸 숫자만 옮긴다.**

| 파일 | 내용 |
|---|---|
| `engine.js` | 엔진 전부. 추천기(`Brain`) + 가상 세계 + 학습. Node·브라우저 공용, 의존성 없음 |
| `quest_bandit.gd` | 추천기의 Godot 4 판. 같은 JSON 파일을 쓰고 계산도 같다 |
| `quest-bandit.js` | 명령줄 도구 |
| `policy.json` | **지금까지 학습한 정책.** 학습하면 이 파일이 바뀐다 |
| `page.html` | 페이지 원본. 저장소 `docs/quest-bandit/` 는 `web` 명령으로 만든 결과라 직접 고치지 않는다 |
| `test.js` | 검사. `node $B/test.js [godot 실행 파일]` |

## 어디서 쓰나
- 아무 세션: 말로 시키면 Claude 가 명령줄 도구를 돌린다
- claude.ai 안 (소유자 전용): https://claude.ai/artifact/GNqMN4wDXE6Zo1CD2kKGDr
- 웹 판 (main 에 합쳐진 뒤): https://zmffkfkstm.github.io/claude-common/quest-bandit/
- 두 페이지의 학습 결과는 그 브라우저에만 남는다. '정책 복사' → 세션에 붙여 넣으면 아래 `promote` 로 채택한다

## 말 → 명령
| 사용자의 말 | 명령 |
|---|---|
| 시뮬레이션 돌려줘 | `node $B/quest-bandit.js sim --users 3000 --rounds 50` |
| 획일화되는지 봐줘 / 쏠림 줄여줘 | `node $B/quest-bandit.js sweep` → 표를 보여 주고 값은 사용자가 고른다 |
| 학습시켜줘 | `node $B/quest-bandit.js train --gens 8` (세대당 약 6초) |
| 실력 확인 | `node $B/quest-bandit.js exam` |
| 이 정책 채택해줘 (붙여 넣은 JSON) | 파일로 저장 → `node $B/quest-bandit.js promote <파일>` |
| 이 게임에 넣어줘 | 아래 '게임에 넣기' |
| 플레이 기록으로 학습 | `node $B/quest-bandit.js learn --catalog c.json --log log.jsonl --state state.json --save quest_policy.json` |

주요 옵션: `--users --rounds --routes --levels --seeds --seed --skill`(유저 평균 실력) `--catalog`(내 게임 목록) `--aim`(1 보상 ~ 0 완료율, 정책 기본 0.5) `--diversity`(쏠림 억제) `--out 결과.json` `--log 기록.jsonl`.

## 구조
- **가상 유저의 숨은 값**: 성향 비중(전투·수집·탐험), 성향별 실력, 끈기, 보상 욕심, 싫증. 루트에도 숨은 인기가 있다. 추천기에는 하나도 넘기지 않는다.
- **완료 확률** = 하고 싶은 마음 × 해낼 실력. 같은 루트를 되풀이하면 싫증, 너무 쉬워도 포기, 완료하면 실력이 조금 는다.
- **밴딧**: 유저마다 완료 확률 모형(베이즈 로지스틱 회귀)을 두고, 믿음에서 한 번 뽑은 값으로 `완료 확률 × 보상^aim × 쏠림 억제` 가 가장 큰 칸을 고른다.
- **비교 규칙**: 고정(루트 순서대로, 난이도는 모두 똑같이 상승) · 계단(완료 +1, 포기 -1) · 무작위 · 정답지(숨은 값을 다 아는 상한선). 모두 같은 유저·같은 운으로 겨룬다.
- **보상**은 난이도가 오를수록 반드시 커야 한다. 어긴 목록은 오류로 멈춘다.

## 계속 발전하는 세 층
1. **플레이 중**: 결과 하나마다 그 유저와 그 루트의 믿음을 고친다 (`state`).
2. **세대 학습** (`train`): 새 인구로 도전자 4개를 만들고 예선 1등이 처음 보는 인구 6곳에서 확실히(t > 2) 이길 때만 정책을 바꾼다. 엔트로피가 `minEntropy`(0.85) 밑이면 점수를 크게 깎는다. '유지'가 이어지면 이 가상 세계에서 배울 것을 거의 다 배운 것이다.
3. **실제 기록** (`learn`): 유저 80% 로 배우고, 안 쓴 20% 의 결과를 더 잘 맞힐 때만 바꾼다. 유저 50명 이상 필요. 결과는 그 게임의 정책 파일에 저장하고 공용 `policy.json` 에는 섞지 않는다.

`train`·`promote` 로 `policy.json` 이 바뀌면 **claude-common 저장소의 사본에 저장해 커밋해야** 다른 세션이 이어받는다. 플러그인으로만 설치된 세션의 스킬 폴더는 세션이 끝나면 사라지므로, `--save` 로 claude-common 을 붙인 폴더에 저장한다. 커밋할 때 `web --out docs/quest-bandit` 도 다시 돌린다.

## 게임에 넣기
1. `node $B/quest-bandit.js init <게임 폴더> --engine js|godot`
2. `quest_catalog.json` 을 그 게임 것으로 바꾼다. `traits`(성향), `routes[{id,name,mix}]`(mix = 성향별 비중), `levels`, `reward`(난이도별 배열). 루트의 mix 는 초안을 만들어 사용자에게 확인받는다.
   성향이 3개면 학습한 정책을 바로 쓴다. 수가 다르면 JS 판은 사전 지식 없이 시작하고 Godot 판은 멈춘다 → 되도록 3개로 묶는다.
   난이도는 '유저 평균 실력 약 4, 최고 12' 눈금이다. `sim --catalog` 로 먼저 돌려 본다.
3. 코드:
```js
const qb = new QuestBandit.Brain({ catalog, policy, state });          // state 는 없어도 됨
const picks = qb.recommend('player', { count: 3, allow: (route, level) => level <= unlocked });
qb.report('player', picks[0].route, picks[0].level, true);             // 완료 true, 포기 false
save(JSON.stringify(qb.save()));
```
```gdscript
var qb := QuestBandit.new()
qb.setup(QuestBandit.read_json("res://quest_catalog.json"), QuestBandit.read_json("res://quest_policy.json"))
var picks := qb.recommend("player", 3, func(route, level): return level <= unlocked)
qb.report("player", picks[0].route, picks[0].level, true)
qb.save_to("user://quest_state.json")
```
4. 나중에 배우려면 결과를 한 줄씩 남긴다: `{"user":"익명번호","route":"a","level":3,"done":true}`. **유저 id 는 이름·이메일이 아닌 익명 번호**로. 외부로 모으려면 개인정보 고지가 필요하다고 사용자에게 알린다.

## 결과를 말할 때
- 가상 유저의 숫자는 **규칙끼리 비교**용이다. 진짜 게임의 완료율 예측이라고 말하지 않는다.
- 밴딧은 고정·무작위보다 루트가 조금 쏠린다(엔트로피가 낮다). 점유율이 1% 안팎인 루트를 짚어 주면 기획에 쓸모가 있다.
- 완료율이 높다고 꼭 재미있는 것은 아니다. 최종 판단은 실제 플레이로 한다.
