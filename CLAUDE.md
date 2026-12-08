# CLAUDE.md — claude-common

이 저장소는 다른 저장소들이 함께 쓰는 공통 규칙·스킬 플러그인이다.

- 이 저장소가 세션에 붙어 있으면 `plugins/common/RULES.md` 를 읽고 그 규칙을 따른다
  (플러그인이 로드되지 않은 세션에서도 공통 규칙이 적용되도록).
- 규칙을 고치면 `plugins/common/.claude-plugin/plugin.json` 의 `version` 을 올린다.
- 커밋 메시지: `[rules] 내용`, `[skill] 내용`
