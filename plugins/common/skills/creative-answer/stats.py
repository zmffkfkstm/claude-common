# history.md 평가 기록을 세어 state.md 의 "## 통계" 절을 덮어쓴다. 사용: python stats.py <기록 폴더>
import os, re, sys
from collections import Counter, defaultdict
sys.stdout.reconfigure(encoding="utf-8")
if len(sys.argv) != 2 or not all(os.path.isfile(os.path.join(sys.argv[1], f)) for f in ("history.md", "state.md")):
    sys.exit("사용: python stats.py <기록 폴더>  (history.md 와 state.md 가 있는 폴더)")
D = sys.argv[1]
KEYS = ("id", "q", "cand", "op", "lv", "pre", "pred", "res")

rows = []
for line in open(os.path.join(D, "history.md"), encoding="utf-8"):
    c = [x.strip() for x in line.strip().strip("|").split("|")]
    if len(c) == 8 and c[0] != "ID" and not set(c[0]) <= set("-:") and c[7] != "미평가":
        rows.append(dict(zip(KEYS, c)))

def tab(title, keys):  # 키별 [흔함, 창의] 건수, 창의율 높은 순
    t = defaultdict(lambda: [0, 0])
    for r in rows:
        for k in keys(r): t[k][r["res"] == "창의"] += 1
    out = [f"| {title} | 창의 | 흔함 | 창의율 |", "|---|---|---|---|"]
    for k, (n0, n1) in sorted(t.items(), key=lambda kv: -kv[1][1] / sum(kv[1])):
        out.append(f"| {k} | {n1} | {n0} | {n1 / (n0 + n1):.0%} |")
    return out

ops = lambda r: [re.sub(r"\(.*?\)", "", o).strip() for o in r["op"].split("+")]  # "제거+이종 이식" 은 둘 다 집계
pre = lambda r: ["있음/유사" if r["pre"].startswith(("있음", "유사")) else "드묾/없음"]
fixed = [r for r in rows if r["pred"] in ("창의", "흔함")]
unk = Counter(r["res"] for r in rows if r["pred"] == "예측 불가")

sec = "\n".join([
    "## 통계",
    f"(stats.py 자동 생성, 직접 수정 금지) 평가 {len(rows)}건 (창의 {sum(r['res'] == '창의' for r in rows)})",
    "", *tab("연산자", ops), "", *tab("층위", lambda r: [r["lv"]]), "", *tab("기존 사례", pre), "",
    f"- 확정 예측 적중: {sum(r['pred'] == r['res'] for r in fixed)}/{len(fixed)}",
    f"- 예측 불가의 실제 판정: " + (", ".join(f"{k} {v}" for k, v in unk.items()) or "없음"),
]) + "\n"

S = os.path.join(D, "state.md")
s = open(S, encoding="utf-8").read()
i = s.find("## 통계")
if i < 0: s = s.rstrip() + "\n\n" + sec
else:
    j = s.find("\n## ", i + 1)
    s = s[:i] + sec + (s[j:] if j >= 0 else "")
open(S, "w", encoding="utf-8", newline="\n").write(s)
print(sec)
