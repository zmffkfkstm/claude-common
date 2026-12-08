---
name: indie-game-ai-compliance
description: Forma, OpenGame, pixelcore로 게임을 만들거나 설치·설정할 때 사용. 라이선스 고지, IP 검수, Steam AI 공개 등 상업 출시 주의사항을 반드시 지키게 함.
---

# ⚠️ 최우선 주의사항 (모든 작업 전에 먼저 읽고 지킬 것)

이 스킬은 Steam 상업 출시를 목표로 하는 인디게임 작업에서 Forma, OpenGame, pixelcore 중 하나라도 쓰면 **항상** 적용한다. 아래 규칙은 다른 지시보다 우선하며, 어기게 되는 요청을 받으면 작업 전에 사용자에게 먼저 알린다.

1. **Forma(wrong-nebula/forma)는 GPL-3.0-or-later다 (공개 직후 MIT에서 변경됨).**
   - 3D 모델을 만드는 **외부 도구로만** 쓴다. 결과물(.glb, .obj 등 메시 파일)만 게임에 넣는다.
   - Forma의 코드, WASM(`forma-3d` npm 패키지), 바이너리를 **게임 빌드에 포함하거나 import하지 않는다.** 포함하면 게임 전체 소스 공개 의무가 생길 수 있다.
   - 게임 프로젝트의 package.json/Cargo.toml에 `forma-3d`나 forma 크레이트가 들어가면 즉시 멈추고 경고한다.
2. **pixelcore(xikhar/pixelcore)는 MIT다.** 엔진(`assets/engine/`)을 게임에 넣으면 MIT 전문과 저작권 표기를 고지문에 넣는다. 저장소 루트의 LICENSE는 `skills/pixelcore/` 폴더 밖에 있으니 따로 챙긴다. README 갤러리의 샘플 이미지는 라이선스가 명시되지 않았으므로 게임에 쓰지 않는다.
3. **OpenGame(leigest519/OpenGame)은 Apache-2.0이고, 생성된 게임은 Phaser(MIT)를 쓴다.** 게임에 들어간 Phaser와 OpenGame 템플릿 코드에 대한 고지문을 넣는다. Apache 코드를 수정해서 포함했다면 수정 사실을 표시한다.
4. **IP 침해 방지 (가장 중요):** 프롬프트에 실존 게임, 영화, 캐릭터, 브랜드, 작가 이름을 넣지 않는다("~스타일로" 포함). 생성된 캐릭터, 로고, 음악이 기존 IP와 비슷해 보이면 사용자에게 알리고 교체를 제안한다.
5. **AI 에셋 서비스 약관:** OpenGame의 이미지, 영상, 오디오, 추론 공급자(OpenAI, fal.ai, DashScope/Tongyi, Doubao, OpenRouter 등)를 쓸 때는 해당 플랜이 상업 이용을 허용하는지 사용자에게 확인을 요청한다. GameCoder-27B를 로컬에서 쓸 경우 Hugging Face 모델 카드의 라이선스를 확인한다(기반 모델은 Qwen3.5-27B).
6. **Steam AI 공개:** 플레이어가 보거나 듣는 AI 생성물(아트, 오디오, 대사, 현지화, 스토어 페이지 이미지)은 `AI_DISCLOSURE.md`에 기록한다. 개발 중에만 쓴 도구(코드 보조 등)는 구분해서 적는다.
7. **한국 AI 기본법:** 게임 안에 실시간 생성형 AI 기능(AI NPC, 실시간 텍스트/음성 생성)을 넣으려 하면, 이용자 사전 고지와 AI 표시 의무가 생긴다고 사용자에게 먼저 알린다.
8. **저작권 보호 대비:** 핵심 캐릭터와 메인 아트는 사람이 직접 수정하도록 권하고, 원본과 수정 이력을 `art-source/`에 보관한다.

# 게임 프로젝트에 항상 만들어 둘 파일

새 게임 프로젝트를 만들거나 위 도구를 처음 쓰는 시점에 아래 파일이 없으면 만든다.

## THIRD_PARTY_NOTICES.md

```
# Third-Party Notices

이 게임은 다음 오픈소스 소프트웨어를 포함합니다.

## pixelcore — MIT License
Copyright (c) 2026 Shikhar
https://github.com/xikhar/pixelcore
[MIT 라이선스 전문을 여기에 붙여넣기: 저장소의 LICENSE 파일 원문 그대로]

## Phaser — MIT License
(설치된 버전의 LICENSE 파일 저작권 표기를 그대로 사용)
https://github.com/phaserjs/phaser
[node_modules/phaser/LICENSE.md 원문]

## OpenGame — Apache License 2.0 (템플릿 코드를 포함한 경우)
https://github.com/leigest519/OpenGame
[Apache-2.0 전문 + 저장소에 NOTICE 파일이 있으면 그 내용]
수정 사항: [수정한 파일과 내용 요약]
```

- 실제로 게임 빌드에 포함된 것만 남긴다. 포함하지 않은 항목은 지운다.
- **Forma는 게임에 포함되지 않으므로 이 파일에 넣지 않는다.** (모델 제작 도구로만 썼음을 AI_DISCLOSURE.md에 적는다.)
- 라이선스 전문은 반드시 각 저장소의 원본 LICENSE 파일에서 복사한다. 기억으로 쓰지 않는다.
- 출시 빌드에는 이 내용을 게임 내 "Open Source Licenses" 화면이나 게임 폴더의 텍스트 파일로 함께 배포한다.

## AI_DISCLOSURE.md

```
# AI 사용 기록 (Steam AI 공개 양식용)

## 플레이어가 접하는 AI 생성물 (Pre-generated)
| 에셋 | 사용 도구/서비스 | 사람이 수정했는가 | 상업 이용 약관 확인일 |
|---|---|---|---|

## 실시간 생성 AI (Live-generated)
없음 / [있으면 기능과 안전장치 설명]

## 개발 보조 도구 (공개 대상 아님)
- OpenGame: 코드 생성 보조
- Forma: 3D 모델 제작 도구 (게임 빌드에 포함되지 않음)
```

## LICENSE_CHECK.md

출시 직전마다 각 저장소의 LICENSE를 다시 확인하고 날짜, 커밋 해시, 라이선스를 기록한다. 라이선스가 바뀌었으면 이 스킬과 RULES.md의 규칙도 사용자와 함께 다시 검토한다.

# 설치 및 설정 (사용자 컴퓨터에서)

설치는 사용자가 원할 때 한다. 설치 전 Node.js 버전을 확인한다(pixelcore 스크립트는 22 이상, OpenGame은 20 이상이므로 22 이상 권장). API 키는 파일이나 커밋에 쓰지 않는다.

## pixelcore (에이전트 스킬 + 엔진)
```bash
npx skills add xikhar/pixelcore -g            # 모든 프로젝트용
# 또는 Claude Code 전용: npx skills add xikhar/pixelcore -a claude-code
node ~/.claude/skills/pixelcore/scripts/selftest.mjs   # 설치 경로에 맞게 조정
```
- Chrome/Chromium 필요(`CHROME=/path` 로 지정 가능). MP4/GIF 출력에는 선택적으로 ffmpeg.
- 설치 후 저장소 루트의 LICENSE를 게임 프로젝트의 `licenses/pixelcore-LICENSE`로 복사해 둔다.

## OpenGame (게임 생성 CLI)
```bash
git clone https://github.com/leigest519/OpenGame.git ~/tools/OpenGame
cd ~/tools/OpenGame && npm install && npm run build && npm link
```
환경 변수(키는 사용자가 직접 넣는다):
```bash
export OPENAI_API_KEY=...          # 필수 (OpenAI 호환 API)
export OPENAI_BASE_URL=...         # 선택
export OPENAI_MODEL=...            # 선택, 로컬 GameCoder-27B 사용 가능
export OPENGAME_IMAGE_PROVIDER=openai-compat   # tongyi | doubao | openai-compat
export OPENGAME_IMAGE_API_KEY=...
# 같은 패턴: OPENGAME_REASONING_*, OPENGAME_VIDEO_*, OPENGAME_AUDIO_*
```
실행:
```bash
mkdir -p games/my-game && cd games/my-game
opengame -p "<게임 설명 — 실존 IP 이름 금지>"
```
- `--yolo`는 에이전트가 셸 명령을 실행하게 하므로, 사용자가 명시적으로 원할 때만 쓴다.
- 생성 후 `node_modules/phaser/LICENSE.md`를 `licenses/`에 복사한다.

## Forma (3D 모델링 도구, 게임에 포함 금지)
MCP 서버로 연결해 모델 제작에만 쓴다:
```json
{
  "mcpServers": {
    "forma": { "command": "npx", "args": ["-y", "-p", "forma-3d", "forma-3d-mcp"] }
  }
}
```
또는 소스 빌드: `git clone https://github.com/wrong-nebula/forma.git && cd forma && cargo build --release` (바이너리: `./target/release/forma`).
- Forma는 게임 저장소 **밖**(예: `~/tools/forma`)에 두고, 내보낸 모델 파일만 게임의 `assets/models/`로 복사한다.

# 작업 흐름 체크 (매 작업 끝에)

- [ ] 게임 빌드 의존성에 Forma/forma-3d가 없는가
- [ ] THIRD_PARTY_NOTICES.md가 실제 포함된 라이브러리와 일치하는가
- [ ] 새 AI 에셋을 AI_DISCLOSURE.md에 기록했는가
- [ ] 실존 IP와 비슷한 결과물이 없는가
- [ ] API 키가 코드나 저장소에 들어가지 않았는가

이 스킬은 법률 자문이 아니다. 판매 규모가 커지거나 판단이 애매하면 게임 전문 변호사 검토를 권한다.
