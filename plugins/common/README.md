# claude-common

모든 저장소가 함께 쓰는 **Claude Code 공통 규칙과 스킬**. 플러그인 마켓플레이스 형태다.

## 들어 있는 것
| 경로 | 내용 |
|---|---|
| `plugins/common/RULES.md` | 공통 작업 규칙. 세션 시작 때 훅이 자동으로 불러온다 |
| `plugins/common/skills/concept-doc` | 새 게임 기획을 표준 형식으로 작성 |
| `plugins/common/skills/pitch-check` | 기획이 팔릴 만한지 체크리스트로 점검 |
| `plugins/common/skills/session-handoff` | 세션 끝에 인수인계 문서 갱신 |

## 다른 저장소에서 켜는 법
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

- 이 저장소는 **비공개**다. 클라우드 세션에서 플러그인을 못 불러오면, 세션에 `claude-common` 저장소를 함께 붙인다.
  붙이기만 해도 이 저장소의 `CLAUDE.md` 가 로드되어 공통 규칙이 적용된다.
- 내 컴퓨터의 Claude Code 에서는 한 줄로 설치해도 된다: `/plugin install common --marketplace zmffkfkstm/claude-common`

## 고치는 법
- 규칙: `plugins/common/RULES.md`
- 스킬 추가: `plugins/common/skills/<이름>/SKILL.md` (앞머리에 `name`, `description`)
- 고친 뒤 `plugins/common/.claude-plugin/plugin.json` 의 `version` 을 올린다
- 저장소마다 다른 규칙은 여기 말고 각 저장소의 `CLAUDE.md` 에 쓴다 (저장소 규칙이 우선)
