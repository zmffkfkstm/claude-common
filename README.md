# claude-common

모든 저장소가 함께 쓰는 **Claude Code 공통 규칙과 스킬**. 플러그인 마켓플레이스 형태다.

## 들어 있는 것
| 경로 | 내용 |
|---|---|
| `plugins/common/RULES.md` | 공통 작업 규칙. 세션 시작 때 훅이 자동으로 불러온다 |
| `plugins/common/skills/concept-doc` | 새 게임 기획을 표준 형식으로 작성 |
| `plugins/common/skills/pitch-check` | 기획이 팔릴 만한지 체크리스트로 점검 |
| `plugins/common/skills/session-handoff` | 세션 끝에 인수인계 문서 갱신 |
| `plugins/common/skills/indie-game-ai-compliance` | Forma·OpenGame·pixelcore 사용 시 라이선스·고지문·IP·Steam AI 공개 주의사항 |
| `plugins/common/skills/creative-answer` | 흔하지 않은 답 내기. 평가 기록은 `indie-concepts` 저장소의 `creative-answer/`에 쌓인다 (이 저장소는 공개라 기록을 두지 않는다) |
| `plugins/common/skills/asset-workshop` | 효과음·이펙트·UI·3D 캐릭터 시트를 코드로 만드는 공방. 스타일을 골라 어느 기획에나. 말을 재료·동작·느낌으로 풀어 새로 조합, 작업 바구니 → 게임에 보내기, 참고 자료 찾기 (명령줄 + 아티팩트 페이지·채팅 + 웹 판) |
| `plugins/common/skills/quest-bandit` | 퀘스트 추천(톰슨 샘플링 밴딧) 시뮬레이터 + 게임에 넣는 추천 엔진(JS·Godot 4). 가상 유저로 완료율·점유율·엔트로피를 비교하고 세대 학습으로 정책을 키운다. 웹 판은 `docs/quest-bandit/` |
| `docs/` | 공방 **웹 판** — https://zmffkfkstm.github.io/claude-common/ (GitHub Pages, 휴대폰 홈 화면에 추가해 앱처럼 씀). `asset-workshop/workshop.js web` 으로 만든다 |

## 모든 세션에서 자동으로 켜는 법 (권장)
클라우드 환경의 **설정 스크립트**에 아래 두 줄을 넣는다. 그 환경으로 여는 세션이면 저장소와 상관없이 설치된다.
이 저장소가 **공개**여야 설정 스크립트가 내려받을 수 있다.

```bash
claude plugin marketplace add zmffkfkstm/claude-common || true
claude plugin install common@claude-common || true
```

- 환경이 여러 개면(예: `lantern-caravan`, `Default`) 각 환경에 넣는다.
- 새 환경을 만들 때도 이 두 줄을 넣는다.

## 저장소 하나에서만 켜는 법
그 저장소의 `.claude/settings.json` 에 넣는다:

```json
{
  "extraKnownMarketplaces": {
    "claude-common": {
      "source": { "source": "github", "repo": "zmffkfkstm/claude-common" }
    }
  },
  "enabledPlugins": {
    "common@claude-common": true
  }
}
```

- 플러그인을 못 불러오면, 세션에 `claude-common` 저장소를 함께 붙인다. 붙이기만 해도 이 저장소의 `CLAUDE.md` 가 공통 규칙을 읽게 한다.
- 내 컴퓨터의 Claude Code 에서는 한 줄로 설치해도 된다: `/plugin install common --marketplace zmffkfkstm/claude-common`

## 고치는 법
- 규칙: `plugins/common/RULES.md`
- 스킬 추가: `plugins/common/skills/<이름>/SKILL.md` (앞머리에 `name`, `description`)
- 고친 뒤 `plugins/common/.claude-plugin/plugin.json` 의 `version` 을 올린다
- 저장소마다 다른 규칙은 여기 말고 각 저장소의 `CLAUDE.md` 에 쓴다 (저장소 규칙이 우선)
