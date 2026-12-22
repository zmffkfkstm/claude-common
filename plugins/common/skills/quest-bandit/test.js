/* node test.js [godot 실행 파일]  — 엔진 검사. Godot 를 주면 GDScript 판과 결과가 같은지도 본다 */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), Q = require('./engine.js');
const policy = Q.checkPolicy(JSON.parse(fs.readFileSync(path.join(__dirname, 'policy.json')))), cat = Q.sampleCatalog({ seed: 5 });
const T = (n, f) => { f(); console.log('통과', n); }, short = { catalog: cat, users: 600, rounds: 40, seeds: 2, seed: 77, policy };
T('루트 이름 a~z, aa', () => { const r = Q.sampleCatalog({ routes: 28 }).routes.map(x => x.id); assert.deepEqual([r[0], r[25], r[26], r[27]], ['a', 'z', 'aa', 'ab']); });
T('보상은 난이도마다 커야 한다', () => { assert.throws(() => Q.catalog({ routes: cat.routes, levels: 3, reward: [1, 3, 3] }), /보상/); for (const L of [10, 30]) { const r = Q.sampleCatalog({ levels: L }).reward; r.forEach((x, i) => assert(i === 0 || x > r[i - 1])); } });
T('같은 씨앗이면 같은 결과, 따로 돌려 합쳐도 같다', () => { const o = { ...short, users: 100, rounds: 10 }, a = JSON.stringify(Q.compare(o)); assert.equal(a, JSON.stringify(Q.compare(o))); assert.equal(a, JSON.stringify(Q.merge([Q.compareOnce(o, 0), Q.compareOnce(o, 1)]))); });
T('점유율 합 1, 엔트로피 0~1', () => { for (const r of Q.compare({ ...short, users: 100, rounds: 10 })) { assert(Math.abs(r.route.reduce((a, b) => a + b) - 1) < 1e-9); assert(Math.abs(r.grid.reduce((a, b) => a + b) - 1) < 1e-9); assert(r.entropy >= 0 && r.entropy <= 1 + 1e-9); } });
const by = r => Object.fromEntries(r.map(x => [x.kind, x]));
T('학습한 밴딧 > 모든 규칙 (보상·완료율), 엔트로피 하한 유지', () => { const r = by(Q.compare(short)); for (const k of ['fixed', 'stair', 'random']) { assert(r.bandit.reward > r[k].reward * 1.2); assert(r.bandit.completion > r[k].completion); } assert(r.bandit.reward <= r.oracle.reward); assert(r.bandit.entropy > policy.minEntropy); });
T('정책은 백지보다 낫다', () => { const r = Q.duel(Q.coldPolicy(), policy, { users: 300, rounds: 40, worlds: 4, seed: 3 }); assert(r.gain > .1 && r.t > 2); });
T('나쁜 도전자는 못 이긴다', () => { const bad = { ...policy, hyper: { ...policy.hyper, explore: 5 } }; assert(Q.duel(policy, bad, { users: 200, rounds: 30, worlds: 4, seed: 3 }).t < 0); });
T('다양성을 올리면 덜 쏠린다', () => { const f = d => Q.compare({ ...short, kinds: ['bandit'], diversity: d })[0]; assert(f(4).topShare < f(0).topShare); });
T('저장 → 불러오기 후 같은 추천, 루트를 바꿔도 이어진다', () => {
  const a = new Q.Brain({ catalog: cat, policy, seed: 1 }); for (let i = 0; i < 60; i++) { const p = a.recommend('철수')[0]; a.report('철수', p.route, p.level, i % 3 > 0); }
  const s = JSON.parse(JSON.stringify(a.save())), b = new Q.Brain({ catalog: cat, policy, seed: 1, state: s }); assert.deepEqual(a.recommend('철수', { sample: false }), b.recommend('철수', { sample: false }));
  const c = new Q.Brain({ catalog: { ...cat, routes: cat.routes.slice(3).concat({ id: '새길', mix: [1, 0, 0] }) }, policy, state: s }); assert(c.recommend('철수', { count: 3 }).length === 3); });
T('여러 개 추천은 루트가 겹치지 않고 잠긴 칸은 안 나온다', () => { const b = new Q.Brain({ catalog: cat, policy, seed: 2 }), p = b.recommend('x', { count: 5, allow: (r, l) => l <= 3 && r !== 'a' }); assert.equal(new Set(p.map(q => q.route)).size, 5); assert(p.every(q => q.level <= 3 && q.route !== 'a')); assert.deepEqual(b.recommend('x', { allow: () => false }), []); assert.throws(() => b.report('x', '없음', 1, true)); assert.throws(() => b.report('x', 'a', 11, true)); });
T('실제 기록 학습: 안 쓴 유저를 더 잘 맞힐 때만 교체', () => { const ev = []; Q.compareOnce({ ...short, users: 400, rounds: 30, policy: Q.coldPolicy(), kinds: ['bandit'], onEvent: e => ev.push(e) }, 0); const r = Q.learnLog(Q.coldPolicy(), cat, ev.concat({ user: 'u1', route: '??', level: 1, done: true })); assert(r.win && r.lossAfter < r.lossBefore && r.bad === 1); assert(!Q.learnLog(policy, cat, ev.slice(0, 20)).win); });
if (process.argv[2]) T('Godot 판과 같은 추천·같은 상태', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-')), w = (f, d) => fs.writeFileSync(path.join(dir, f), typeof d === 'string' ? d : JSON.stringify(d));
  const a = new Q.Brain({ catalog: cat, policy, seed: 9 }), G = Q.rng(4), steps = [];
  for (let i = 0; i < 300; i++) { const id = 'p' + i % 7, best = a.recommend(id, { count: 2, sample: false }), route = cat.routes[Math.floor(G.u() * 26)].id, level = 1 + Math.floor(G.u() * 10), done = G.u() < .5; steps.push({ id, best, route, level, done }); a.report(id, route, level, done); }
  w('project.godot', 'config_version=5\n'); fs.copyFileSync(path.join(__dirname, 'quest_bandit.gd'), path.join(dir, 'quest_bandit.gd')); w('c.json', cat); w('p.json', policy); w('steps.json', { s: steps });
  w('t.gd', `extends SceneTree
func _init() -> void:
	var QB = load("res://quest_bandit.gd")
	var q = QB.new()
	q.setup(QB.read_json("res://c.json"), QB.read_json("res://p.json"))
	var bad := 0
	for s in QB.read_json("res://steps.json")["s"]:
		var b: Array = q.recommend(s["id"], 2, Callable(), false)
		for i in 2:
			if b[i]["route"] != s["best"][i]["route"] or b[i]["level"] != int(s["best"][i]["level"]): bad += 1
		q.report(s["id"], s["route"], int(s["level"]), s["done"])
	q.save_to("res://out.json")
	var z = QB.new()
	z.setup(QB.read_json("res://c.json"), QB.read_json("res://p.json"))
	z.load_state(QB.read_json("res://out.json"))
	if str(z.recommend("p1", 3, Callable(), false)) != str(q.recommend("p1", 3, Callable(), false)): bad += 1000
	var n := z.recommend("p1", 3, func(_r, l): return l <= 2) as Array
	if n.size() != 3 or n.any(func(e): return e["level"] > 2): bad += 1000
	print("BAD=", bad)
	quit()
`);
  const out = cp.spawnSync(process.argv[2], ['--headless', '--path', dir, '-s', 't.gd'], { encoding: 'utf8', timeout: 60000 }), log = out.stdout + out.stderr; assert(/BAD=0\b/.test(log) && !/ERROR/.test(log), log);
  const x = JSON.parse(fs.readFileSync(path.join(dir, 'out.json'))), y = a.save(); const near = (p, q) => p.forEach((v, i) => assert(Math.abs(v - q[i]) < 1e-5, `${v} ${q[i]}`)); near(x.routeMean, y.routeMean); near(x.share, y.share); for (const u in y.users) { near(x.users[u].m, y.users[u].m); near(x.users[u].S, y.users[u].S); }
  const back = new Q.Brain({ catalog: cat, policy, state: x }); assert.deepEqual(back.recommend('p2', { sample: false })[0].route, a.recommend('p2', { sample: false })[0].route); fs.rmSync(dir, { recursive: true });
});
console.log('모두 통과');
