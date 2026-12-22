class_name QuestBandit
extends RefCounted
## 퀘스트 밴딧 추천기 (Godot 4). engine.js 의 Brain 과 같은 계산·같은 JSON 파일을 쓴다.
## 사용:
##   var qb := QuestBandit.new()
##   qb.setup(QuestBandit.read_json("res://quest_catalog.json"), QuestBandit.read_json("res://quest_policy.json"))
##   if FileAccess.file_exists("user://quest_state.json"): qb.load_state(QuestBandit.read_json("user://quest_state.json"))
##   var picks := qb.recommend("player", 3)            # [{route, level, reward, chance}, ...]
##   qb.report("player", picks[0].route, picks[0].level, true)   # 완료 true / 포기 false
##   qb.save_to("user://quest_state.json")

const REP_KEEP := 0.85
const SHARE_N := 2000.0

var routes: Array[String] = []
var reward: Array[float] = []
var traits_n := 0
var users := {}          # id -> {m, S, rep, n}
var route_mean: Array[float] = []
var route_var: Array[float] = []
var share: Array[float] = []
var explore := 1.0
var diversity := 0.5
var drift := 0.002
var rng := RandomNumberGenerator.new()
var _mix: Array = []
var _val: Array[float] = []
var _z: Array[float] = []
var _at := {}
var _k := 0
var _prior := {}


static func read_json(path: String) -> Dictionary:
	var v: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	assert(v is Dictionary, "JSON 을 읽지 못했습니다: " + path)
	return v


func setup(catalog: Dictionary, policy: Dictionary) -> void:
	assert(policy.get("format") == "quest-bandit-policy/1", "정책 파일이 아닙니다")
	traits_n = catalog["traits"].size()
	assert(int(policy["traits"]) == traits_n, "정책과 목록의 성향 수가 다릅니다")
	_k = traits_n + 3
	_prior = policy["prior"]
	explore = policy["hyper"]["explore"]
	diversity = policy["hyper"]["diversity"]
	drift = policy["hyper"]["drift"]
	rng.randomize()
	for d in catalog["reward"].size():
		reward.append(float(catalog["reward"][d]))
		assert(d == 0 or reward[d] > reward[d - 1], "보상은 난이도가 오를수록 커야 합니다")
		_z.append((d + 1 - 5) / 5.0)
	for r in reward:
		_val.append(pow(r / reward[-1], float(policy["aim"])))
	for q: Dictionary in catalog["routes"]:
		_at[str(q["id"])] = routes.size()
		routes.append(str(q["id"]))
		var s := 0.0
		for x in q["mix"]:
			s += x
		var m: Array[float] = []
		for x in q["mix"]:
			m.append(x / s)
		_mix.append(m)
		route_mean.append(0.0)
		route_var.append(float(_prior["routeVar"]))
	for i in routes.size():
		share.append(1.0 / routes.size())


func _user(id: String) -> Dictionary:
	if not users.has(id):
		var rep: Array = []
		rep.resize(routes.size())
		rep.fill(0.0)
		users[id] = {"m": _prior["mean"].duplicate(), "S": _prior["cov"].duplicate(), "rep": rep, "n": 0}
	return users[id]


## 추천 count 개(루트는 서로 다름). allow 는 func(route: String, level: int) -> bool. sample=false 면 탐색 없이 평균값으로 고른다
func recommend(id: String, count := 1, allow := Callable(), sample := true) -> Array:
	var u := _user(id)
	var out: Array = []
	var used := {}
	var ex := explore if sample else 0.0
	for c in count:
		var w: Array = u["m"].duplicate()
		if ex > 0.0:
			_perturb(w, u["S"], ex)
		var best := -1.0
		var pick := {}
		for r in routes.size():
			var b: float = route_mean[r] + w[traits_n + 2] * u["rep"][r]
			if ex > 0.0:
				b += rng.randfn() * ex * sqrt(route_var[r])
			if used.has(r):
				continue
			for t in traits_n:
				b += w[t] * _mix[r][t]
			var over := share[r] * routes.size() - 1.0
			var damp := 1.0 / (1.0 + diversity * over) if over > 0.0 else 1.0
			for d in reward.size():
				if allow.is_valid() and not allow.call(routes[r], d + 1):
					continue
				var p := 1.0 / (1.0 + exp(-(b + w[traits_n] * _z[d] + w[traits_n + 1] * _z[d] * _z[d])))
				if p * _val[d] * damp > best:
					best = p * _val[d] * damp
					pick = {"route": routes[r], "level": d + 1, "reward": reward[d], "chance": p, "_r": r}
		if pick.is_empty():
			break
		used[pick["_r"]] = true
		pick.erase("_r")
		out.append(pick)
	return out


func _perturb(w: Array, S: Array, ex: float) -> void:
	var L: Array[float] = []
	L.resize(_k * _k)
	L.fill(0.0)
	for i in _k:
		for j in i + 1:
			var s: float = S[i * _k + j]
			for q in j:
				s -= L[i * _k + q] * L[j * _k + q]
			if i == j:
				if s <= 0.0:
					return
				L[i * _k + i] = sqrt(s)
			else:
				L[i * _k + j] = s / L[j * _k + j]
	var e: Array[float] = []
	for i in _k:
		e.append(rng.randfn() * ex)
	for i in _k:
		for j in i + 1:
			w[i] += L[i * _k + j] * e[j]


## 결과 알리기: 완료 true, 포기 false
func report(id: String, route: String, level: int, done: bool) -> void:
	assert(_at.has(route) and level >= 1 and level <= reward.size(), "모르는 루트나 난이도입니다")
	var u := _user(id)
	var r: int = _at[route]
	var S: Array = u["S"]
	var m: Array = u["m"]
	var x: Array = _mix[r].duplicate()
	x.append_array([_z[level - 1], _z[level - 1] * _z[level - 1], u["rep"][r]])
	var mu := route_mean[r]
	var s2 := route_var[r]
	var sx: Array[float] = []
	for i in _k:
		S[i * _k + i] += drift
	for i in _k:
		var s := 0.0
		for j in _k:
			s += S[i * _k + j] * x[j]
		sx.append(s)
		mu += m[i] * x[i]
		s2 += s * x[i]
	var p := 1.0 / (1.0 + exp(-mu / sqrt(1.0 + PI * s2 / 8.0)))
	var h := maxf(1e-6, p * (1.0 - p))
	var k := 1.0 / (1.0 + h * s2)
	var g := (1.0 if done else 0.0) - p
	for i in _k:
		m[i] += sx[i] * k * g
		for j in _k:
			S[i * _k + j] -= h * k * sx[i] * sx[j]
	var v := route_var[r]
	route_mean[r] += v * k * g
	route_var[r] = maxf(1e-6, v - h * k * v * v)
	for i in routes.size():
		u["rep"][i] *= REP_KEEP
		share[i] *= 1.0 - 1.0 / SHARE_N
	u["rep"][r] += 1.0
	share[r] += 1.0 / SHARE_N
	u["n"] += 1


func save_state() -> Dictionary:
	return {"format": "quest-bandit-state/1", "routes": routes, "routeMean": route_mean, "routeVar": route_var, "share": share, "users": users}


func save_to(path: String) -> void:
	var f := FileAccess.open(path, FileAccess.WRITE)
	assert(f != null, "저장하지 못했습니다: " + path)
	f.store_string(JSON.stringify(save_state()))


func load_state(s: Dictionary) -> void:
	assert(s.get("format") == "quest-bandit-state/1", "상태 파일이 아닙니다")
	var total := 0.0
	for i in s["routes"].size():
		if _at.has(str(s["routes"][i])):
			var r: int = _at[str(s["routes"][i])]
			route_mean[r] = s["routeMean"][i]
			route_var[r] = s["routeVar"][i]
			share[r] = s["share"][i]
	for x in share:
		total += x
	for i in share.size():
		share[i] /= total
	for id: String in s["users"]:
		var q: Dictionary = s["users"][id]
		assert(q["m"].size() == _k, "상태의 성향 수가 목록과 다릅니다")
		users.erase(id)
		var u := _user(id)
		u["m"] = q["m"].duplicate()
		u["S"] = q["S"].duplicate()
		u["n"] = int(q["n"])
		for i in s["routes"].size():
			if _at.has(str(s["routes"][i])):
				u["rep"][_at[str(s["routes"][i])]] = q["rep"][i]
