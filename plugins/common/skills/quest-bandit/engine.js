/* 퀘스트 밴딧 엔진 — 의존성 없음. Node(require) · 브라우저(<script>, 전역 QuestBandit) · 워커에서 같은 파일을 쓴다.
 *
 * 세 부분으로 나뉜다.
 *   1. Brain      추천기. 게임에 그대로 넣는다. 유저의 숨은 성향은 모르고 "무엇을 줬고 완료했나"만 본다.
 *   2. 시뮬레이터   숨은 성향을 가진 가상 유저 + 비교용 규칙들. Brain 과 섞이지 않게 정답은 여기에만 있다.
 *   3. 학습        가상 유저로 세대를 거듭하며 정책(policy)을 고친다. 새 인구에서 이겨야만 바뀐다.
 *
 * 정책(policy) = 어느 게임에나 옮길 수 있는 사전 지식. 상태(state) = 게임 하나의 유저별·루트별 학습 기록.
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.QuestBandit = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const TRAITS = ['전투', '수집', '탐험'];
const sig = z => 1 / (1 + Math.exp(-z));
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/* ---------- 난수 (씨앗이 같으면 결과도 같다) ---------- */
function rng(seed) {
  let a = seed >>> 0, spare = null;
  const u = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < 4; i++) u();
  const n = () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0);
    const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f;
  };
  return { u, n };
}
const mixSeed = (...xs) => { let h = 2166136261; for (const x of xs) { h ^= x | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; } return h >>> 0; };

/* ---------- 퀘스트 목록(catalog) ---------- */
function routeName(i) { let s = ''; i++; while (i > 0) { i--; s = String.fromCharCode(97 + i % 26) + s; i = Math.floor(i / 26); } return s; }
/** {traits, routes:[{id, name?, mix:[성향별 비중]}], levels, reward:[난이도별 보상] | {base, exp}} 를 검사하고 채운다 */
function catalog(c) {
  c = c || {};
  const traits = c.traits || TRAITS, levels = c.levels || 10;
  if (!(levels >= 2 && levels <= 100 && Number.isInteger(levels))) throw new Error('levels 는 2~100 정수여야 합니다');
  if (!Array.isArray(c.routes) || !c.routes.length) throw new Error('routes 가 비었습니다');
  const seen = new Set();
  const routes = c.routes.map((r, i) => {
    const id = String(r.id ?? routeName(i));
    if (seen.has(id)) throw new Error('루트 id 가 겹칩니다: ' + id); seen.add(id);
    const m = r.mix || traits.map(() => 1), s = m.reduce((a, b) => a + b, 0);
    if (m.length !== traits.length || !(s > 0) || m.some(x => !(x >= 0))) throw new Error(`루트 ${id} 의 mix 는 0 이상 ${traits.length}개 숫자여야 합니다`);
    return { id, name: r.name || id, mix: m.map(x => x / s) };
  });
  const rw = c.reward || { base: 10, exp: 1.4 };
  const reward = Array.isArray(rw) ? rw.map(Number) : Array.from({ length: levels }, (_, i) => Math.round(rw.base * Math.pow(i + 1, rw.exp)));
  if (reward.length !== levels) throw new Error('reward 개수가 levels 와 다릅니다');
  for (let i = 0; i < levels; i++) if (!(reward[i] > (i ? reward[i - 1] : 0))) throw new Error('보상은 난이도가 오를수록 반드시 커야 합니다 (난이도 ' + (i + 1) + ')');
  return { traits, routes, levels, reward };
}
/** 시험용 목록: 루트마다 중심 성향이 하나 있고 나머지가 조금 섞인다 */
function sampleCatalog(o) {
  o = o || {}; const n = o.routes || 26, traits = o.traits || TRAITS, R = rng(mixSeed(o.seed || 1, 77));
  const routes = Array.from({ length: n }, (_, i) => ({ id: routeName(i), mix: traits.map((_, t) => (t === i % traits.length ? 1 : 0) + .6 * R.u() * R.u()).map(x => +x.toFixed(3)) }));
  return catalog({ traits, routes, levels: o.levels || 10, reward: o.reward });
}

/* ---------- 정책(policy): 옮겨 쓰는 사전 지식 ---------- */
// 특징 x = [성향 비중 T개, 난이도 z, z², 최근 이 루트를 한 정도]
// aim: 1 이면 보상만, 0 이면 완료율만, 0.5 면 반반을 노린다
const HYPER = { explore: 1, diversity: .5, drift: .002 };
const MIN_EXPLORE = .25;   // 진짜 유저는 가상 유저와 다르다. 학습이 탐색을 이보다 줄이지 못하게 한다
function coldPolicy(T) {
  T = T || 3; const K = T + 3, mean = Array(K).fill(0), cov = [];
  for (let t = 0; t < T; t++) mean[t] = .5;
  mean[T] = -1; mean[T + 1] = -.1;
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) cov.push(i === j ? (i === T + 1 ? .1 : 1) : 0);
  return { format: 'quest-bandit-policy/1', traits: T, generation: 0, aim: .5, minEntropy: .85, hyper: { ...HYPER }, prior: { mean, cov, routeVar: .25 }, history: [] };
}
function checkPolicy(p) {
  if (!p || p.format !== 'quest-bandit-policy/1') throw new Error('퀘스트 밴딧 정책 파일이 아닙니다');
  const K = p.traits + 3, num = a => Array.isArray(a) && a.every(Number.isFinite);
  if (!num(p.prior?.mean) || p.prior.mean.length !== K || !num(p.prior.cov) || p.prior.cov.length !== K * K || !(p.prior.routeVar > 0)) throw new Error('정책의 prior 가 깨졌습니다');
  for (const k in HYPER) if (!Number.isFinite(p.hyper?.[k]) || p.hyper[k] < 0) throw new Error('정책의 hyper.' + k + ' 가 이상합니다');
  if (!Number.isFinite(p.aim) || !Number.isFinite(p.minEntropy)) throw new Error('정책의 aim/minEntropy 가 이상합니다');
  if (!chol(Float64Array.from(p.prior.cov), 0, K, new Float64Array(K * K))) throw new Error('정책의 cov 가 양의 정부호가 아닙니다');
  return p;
}
function chol(A, off, K, L) {
  for (let i = 0; i < K; i++) for (let j = 0; j <= i; j++) {
    let s = A[off + i * K + j]; for (let k = 0; k < j; k++) s -= L[i * K + k] * L[j * K + k];
    if (i === j) { if (!(s > 0)) return false; L[i * K + i] = Math.sqrt(s); } else L[i * K + j] = s / L[j * K + j];
  }
  return true;
}

/* ---------- Brain: 톰슨 샘플링 추천기 ---------- */
const REP_KEEP = .85;      // 한 번 고를 때마다 '최근에 한 정도'가 남는 비율
const SHARE_N = 2000;      // 전체 점유율을 보는 창(추천 횟수)
class Brain {
  /** {catalog, policy, state?, seed?, capacity?, diversity?, aim?} */
  constructor(o) {
    this.cat = catalog(o.catalog); const p = this.policy = checkPolicy(o.policy || coldPolicy(this.cat.traits.length));
    this.T = this.cat.traits.length; this.K = this.T + 3; this.R = this.cat.routes.length; this.D = this.cat.levels;
    // 성향 수가 다른 게임이면 정책의 사전 지식을 못 쓰므로 백지에서 시작한다
    const pr = this.prior = p.traits === this.T ? p.prior : coldPolicy(this.T).prior;
    this.h = { ...p.hyper }; if (o.diversity != null) this.h.diversity = +o.diversity;
    this.aim = o.aim != null ? +o.aim : p.aim;
    this.rand = rng(o.seed ?? (Math.random() * 4294967296));
    const { K, R, D } = this;
    this.ids = new Map(); this.n = 0; this.cap = 0; this.grow(o.capacity || 16);
    this.rm = new Float64Array(R); this.rv = new Float64Array(R).fill(pr.routeVar); this.share = new Float64Array(R).fill(1 / R);
    this.val = this.cat.reward.map(r => Math.pow(r / this.cat.reward[D - 1], this.aim));
    this.z = this.cat.reward.map((_, i) => (i + 1 - 5) / 5);
    this.mix = new Float64Array(R * this.T); this.cat.routes.forEach((r, i) => this.mix.set(r.mix, i * this.T));
    this.L = new Float64Array(K * K); this.w = new Float64Array(K); this.x = new Float64Array(K); this.Sx = new Float64Array(K); this.e = new Float64Array(K); this.dl = new Float64Array(D);
    this.at = new Map(this.cat.routes.map((r, i) => [r.id, i]));
    if (o.state) this.load(o.state);
  }
  grow(cap) {
    const { K, R } = this, f = (a, k) => { const b = new Float64Array(cap * k); if (a) b.set(a); return b; };
    this.m = f(this.m, K); this.S = f(this.S, K * K); this.rep = f(this.rep, R); this.plays = f(this.plays, 1); this.cap = cap;
  }
  user(id) {
    id = String(id); let i = this.ids.get(id); if (i !== undefined) return i;
    if (this.n >= this.cap) this.grow(this.cap * 2);
    i = this.n++; this.ids.set(id, i); this.m.set(this.prior.mean, i * this.K); this.S.set(this.prior.cov, i * this.K * this.K); return i;
  }
  /** 유저 번호 u 의 모든 (루트, 난이도)를 한 번 뽑은 표본으로 채점하고 최고를 고른다. allow(r,d) 로 못 여는 칸을 거른다 */
  pickIndex(u, allow, sample) {
    const { K, T, R, D, L, w, e, z, val, dl, mix, share } = this, mo = u * K, ex = sample === false ? 0 : this.h.explore, G = this.rand;
    for (let i = 0; i < K; i++) w[i] = this.m[mo + i];
    if (ex > 0) {
      if (chol(this.S, mo * K, K, L)) { for (let i = 0; i < K; i++) e[i] = G.n() * ex; for (let i = 0; i < K; i++) { let s = 0; for (let j = 0; j <= i; j++) s += L[i * K + j] * e[j]; w[i] += s; } }
    }
    for (let d = 0; d < D; d++) dl[d] = w[T] * z[d] + w[T + 1] * z[d] * z[d];
    let best = -1, br = -1, bd = -1, bp = 0;
    for (let r = 0; r < R; r++) {
      let b = this.rm[r] + w[T + 2] * this.rep[u * R + r];
      if (ex > 0) b += G.n() * ex * Math.sqrt(this.rv[r]);
      for (let t = 0; t < T; t++) b += w[t] * mix[r * T + t];
      const over = share[r] * R - 1, damp = over > 0 ? 1 / (1 + this.h.diversity * over) : 1; // 쏠린 루트만 깎는다
      for (let d = 0; d < D; d++) {
        if (allow && !allow(r, d)) continue;
        const p = sig(b + dl[d]), s = p * val[d] * damp;
        if (s > best) { best = s; br = r; bd = d; bp = p; }
      }
    }
    return br < 0 ? null : { r: br, d: bd, p: bp };
  }
  /** 결과 하나로 유저와 루트의 믿음을 고친다 (로지스틱 회귀의 한 단계 가우스 근사) */
  learnIndex(u, r, d, done) {
    const { K, T, R, D, x, Sx, S, m, mix } = this, so = u * K * K, mo = u * K, ro = u * R;
    for (let t = 0; t < T; t++) x[t] = mix[r * T + t];
    x[T] = this.z[d]; x[T + 1] = this.z[d] * this.z[d]; x[T + 2] = this.rep[ro + r];
    let mu = this.rm[r], s2 = this.rv[r];
    for (let i = 0; i < K; i++) { S[so + i * K + i] += this.h.drift; }      // 실력·취향은 변한다: 조금씩 잊는다
    for (let i = 0; i < K; i++) { let s = 0; for (let j = 0; j < K; j++) s += S[so + i * K + j] * x[j]; Sx[i] = s; mu += m[mo + i] * x[i]; s2 += s * x[i]; }
    const p = sig(mu / Math.sqrt(1 + Math.PI * s2 / 8)), h = Math.max(1e-6, p * (1 - p)), k = 1 / (1 + h * s2), g = (done ? 1 : 0) - p;
    for (let i = 0; i < K; i++) { m[mo + i] += Sx[i] * k * g; for (let j = 0; j <= i; j++) { const v = S[so + i * K + j] - h * k * Sx[i] * Sx[j]; S[so + i * K + j] = v; S[so + j * K + i] = v; } }
    const v = this.rv[r]; this.rm[r] += v * k * g; this.rv[r] = Math.max(1e-6, v - h * k * v * v);
    for (let i = 0; i < R; i++) { this.rep[ro + i] *= REP_KEEP; this.share[i] *= 1 - 1 / SHARE_N; }
    this.rep[ro + r] += 1; this.share[r] += 1 / SHARE_N; this.plays[u]++;
    return p; // 결과를 보기 전에 예측한 완료 확률
  }
  /* --- 게임에서 부르는 함수 --- */
  /** count 개를 추천한다(루트는 서로 다름). allow(routeId, level) 가 false 면 제외 */
  recommend(id, o) {
    o = o || {}; const u = this.user(id), out = [], used = new Set();
    for (let i = 0; i < (o.count || 1); i++) {
      const a = this.pickIndex(u, (r, d) => !used.has(r) && (!o.allow || o.allow(this.cat.routes[r].id, d + 1)), o.sample); if (!a) break;
      used.add(a.r); out.push({ route: this.cat.routes[a.r].id, level: a.d + 1, reward: this.cat.reward[a.d], chance: +a.p.toFixed(3) });
    }
    return out;
  }
  report(id, route, level, done) {
    const r = this.at.get(String(route)); if (r === undefined) throw new Error('모르는 루트: ' + route);
    if (!(Number.isInteger(level) && level >= 1 && level <= this.D)) throw new Error('난이도 범위 밖: ' + level);
    if (typeof done !== 'boolean') throw new Error('완료 여부는 true/false 여야 합니다');
    this.learnIndex(this.user(id), r, level - 1, done);
  }
  save() {
    const c = a => Array.from(a, v => +v.toPrecision(7)), { K, R } = this, users = {};
    for (const [id, i] of this.ids) users[id] = { m: c(this.m.subarray(i * K, i * K + K)), S: c(this.S.subarray(i * K * K, (i + 1) * K * K)), rep: c(this.rep.subarray(i * R, i * R + R)), n: this.plays[i] };
    return { format: 'quest-bandit-state/1', routes: this.cat.routes.map(r => r.id), routeMean: c(this.rm), routeVar: c(this.rv), share: c(this.share), users };
  }
  load(s) {
    if (s.format !== 'quest-bandit-state/1') throw new Error('퀘스트 밴딧 상태 파일이 아닙니다');
    const map = s.routes.map(id => this.at.get(id)); // 루트를 더하거나 빼도 이어진다
    map.forEach((r, i) => { if (r !== undefined) { this.rm[r] = s.routeMean[i]; this.rv[r] = s.routeVar[i]; this.share[r] = s.share[i]; } });
    const t = this.share.reduce((a, b) => a + b, 0); for (let i = 0; i < this.R; i++) this.share[i] /= t;
    for (const id of Object.keys(s.users)) { const q = s.users[id]; if (q.m.length !== this.K) throw new Error('상태의 성향 수가 목록과 다릅니다'); const u = this.user(id); this.m.set(q.m, u * this.K); this.S.set(q.S, u * this.K * this.K); map.forEach((r, i) => { if (r !== undefined) this.rep[u * this.R + r] = q.rep[i]; }); this.plays[u] = q.n; }
  }
}

/* ---------- 가상 세계: 여기 값은 추천기에게 절대 넘기지 않는다 ---------- */
function world(o) {
  const cat = catalog(o.catalog), T = cat.traits.length, R = cat.routes.length, N = o.users, G = rng(mixSeed(o.seed, 11)), W = rng(mixSeed(o.worldSeed ?? o.seed, 23));
  if (!(Number.isInteger(N) && N >= 1 && N <= 200000)) throw new Error('유저 수는 1~200000 이어야 합니다');
  // 루트: 기획자가 붙인 성향표와 실제 느낌은 조금 다르고, 타고난 인기 차이가 있다
  const mix = new Float64Array(R * T), appeal = new Float64Array(R);
  for (let r = 0; r < R; r++) { let s = 0; for (let t = 0; t < T; t++) s += mix[r * T + t] = Math.max(.01, cat.routes[r].mix[t] + .08 * W.n()); for (let t = 0; t < T; t++) mix[r * T + t] /= s; appeal[r] = .5 * W.n(); }
  const pref = new Float64Array(N * T), skill = new Float64Array(N * T), patience = new Float64Array(N), greed = new Float64Array(N), novelty = new Float64Array(N), type = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let s = 0, b = -1; const g = 1.5 * G.n();
    for (let t = 0; t < T; t++) { const e = -Math.log(1 - G.u()); s += pref[i * T + t] = e * Math.sqrt(e); }
    for (let t = 0; t < T; t++) { const q = pref[i * T + t] /= s; if (q > b) { b = q; type[i] = t; } skill[i * T + t] = clamp((o.skill ?? 4.2) + g + 1.2 * G.n() + 1.5 * (q - 1 / T), .5, 12); }
    patience[i] = .6 * G.n(); greed[i] = .8 * G.u(); novelty[i] = .1 + .5 * G.u();
  }
  return { cat, N, T, R, D: cat.levels, mix, appeal, pref, skill, patience, greed, novelty, type, seed: o.seed };
}
/** 실제 완료 확률 = 끝까지 할 마음 × 해낼 실력. 추천기의 모형과 일부러 다른 꼴이다 */
function truth(w, skill, rep, i, r, d) {
  let like = 0, sk = 0; const { T, R } = w;
  for (let t = 0; t < T; t++) { const m = w.mix[r * T + t]; like += w.pref[i * T + t] * m; sk += skill[i * T + t] * m; }
  const gap = sk - (d + 1), lure = w.greed[i] * w.cat.reward[d] / w.cat.reward[w.D - 1];
  const will = sig(.3 + 3 * like + w.appeal[r] + w.patience[i] + lure - w.novelty[i] * rep[i * R + r] - .4 * Math.max(0, gap - 2.5));
  return will * sig(1.2 * (gap + 1));
}
const POLICIES = {
  bandit: { name: '밴딧', desc: '톰슨 샘플링. 유저마다 배워서 고른다' },
  fixed: { name: '고정 규칙', desc: '루트는 순서대로, 난이도는 회차에 따라 모두 똑같이 오른다' },
  stair: { name: '계단 규칙', desc: '루트는 순서대로, 완료하면 난이도 +1, 포기하면 -1' },
  random: { name: '무작위', desc: '루트와 난이도를 아무렇게나 고른다' },
  oracle: { name: '정답지', desc: '숨은 성향을 다 아는 상한선. 실제로는 만들 수 없다' }
};
const entropy = (c, total) => { let h = 0; for (const x of c) if (x > 0) { const p = x / total; h -= p * Math.log(p); } return h; };

/** 규칙 하나를 끝까지 돌린다. 같은 씨앗이면 규칙이 달라도 유저와 운이 같다 */
function run(w, kind, o) {
  if (!POLICIES[kind]) throw new Error('모르는 규칙: ' + kind);
  const { N, R, D, T, cat } = w, rounds = o.rounds, aim = o.aim ?? (o.policy ? o.policy.aim : .5);
  if (!(Number.isInteger(rounds) && rounds >= 1 && rounds <= 2000)) throw new Error('회차 수는 1~2000 이어야 합니다');
  const luck = rng(mixSeed(w.seed, 31)), pick = rng(mixSeed(w.seed, 41)), skill = Float64Array.from(w.skill), rep = new Float64Array(N * R), lv = new Int16Array(N);
  const brain = kind === 'bandit' ? new Brain({ catalog: cat, policy: o.policy, seed: mixSeed(w.seed, 53), capacity: N, diversity: o.diversity, aim }) : null;
  if (brain) for (let i = 0; i < N; i++) brain.user('u' + i);
  const val = cat.reward.map(x => Math.pow(x / cat.reward[D - 1], aim)), grid = new Float64Array(R * D), own = new Uint16Array(N * R), value = new Float64Array(N), lh = Math.log(R);
  const byType = cat.traits.map(() => ({ n: 0, done: 0, reward: 0, match: 0 })), top = cat.routes.map(r => r.mix.indexOf(Math.max(...r.mix)));
  const S = { done: [], reward: [], entropy: [], topShare: [], level: [] }; let allDone = 0, allRew = 0;
  for (let q = 0; q < rounds; q++) {
    const cnt = new Float64Array(R); let done = 0, rew = 0, lev = 0;
    for (let i = 0; i < N; i++) {
      let r, d;
      if (brain) { const a = brain.pickIndex(i); r = a.r; d = a.d; }
      else if (kind === 'random') { r = Math.floor(pick.u() * R); d = Math.floor(pick.u() * D); }
      else if (kind === 'fixed') { r = (i + q) % R; d = Math.min(D - 1, Math.floor(q * D / rounds)); }
      else if (kind === 'stair') { r = (i + q) % R; d = lv[i]; }
      else { let b = -1; for (let a = 0; a < R; a++) for (let c = 0; c < D; c++) { const s = truth(w, skill, rep, i, a, c) * val[c]; if (s > b) { b = s; r = a; d = c; } } }
      const ok = luck.u() < truth(w, skill, rep, i, r, d), t = w.type[i], y = byType[t];
      if (brain) brain.learnIndex(i, r, d, ok);
      if (o.onEvent) o.onEvent({ round: q + 1, user: 'u' + i, route: cat.routes[r].id, level: d + 1, done: ok });
      for (let k = 0; k < R; k++) rep[i * R + k] *= .8;
      rep[i * R + r] += 1; own[i * R + r]++; cnt[r]++; grid[r * D + d]++; lev += d + 1; y.n++; if (top[r] === t) y.match++;
      if (ok) { done++; rew += cat.reward[d]; value[i] += val[d]; y.done++; y.reward += cat.reward[d]; for (let k = 0; k < T; k++) skill[i * T + k] += .06 * w.mix[r * T + k]; }
      if (kind === 'stair') lv[i] = clamp(d + (ok ? 1 : -1), 0, D - 1);
    }
    S.done.push(done / N); S.reward.push(rew / N); S.entropy.push(entropy(cnt, N) / lh); S.topShare.push(Math.max(...cnt) / N); S.level.push(lev / N);
    allDone += done; allRew += rew; if (o.onRound) o.onRound(q + 1, rounds);
  }
  const tot = N * rounds, route = Array.from({ length: R }, (_, r) => { let s = 0; for (let d = 0; d < D; d++) s += grid[r * D + d]; return s / tot; }), level = Array.from({ length: D }, (_, d) => { let s = 0; for (let r = 0; r < R; r++) s += grid[r * D + d]; return s / tot; });
  let ownEff = 0; for (let i = 0; i < N; i++) ownEff += Math.exp(entropy(own.subarray(i * R, i * R + R), rounds));
  for (let i = 0; i < N; i++) value[i] /= rounds;
  const srt = [...route].sort((a, b) => b - a), H = entropy(route, 1);
  return { kind, name: POLICIES[kind].name, users: N, rounds, completion: allDone / tot, reward: allRew / tot, value: value.reduce((a, b) => a + b, 0) / N,
    entropy: H / lh, effectiveRoutes: Math.exp(H), topShare: srt[0], top3Share: srt[0] + (srt[1] || 0) + (srt[2] || 0), levelEntropy: entropy(level, 1) / Math.log(D), personalRoutes: ownEff / N,
    route, level, grid: Array.from(grid, x => x / tot), series: S, byType: byType.map((y, t) => ({ type: cat.traits[t], users: w.type.reduce((a, b) => a + (b === t), 0), completion: y.n ? y.done / y.n : 0, reward: y.n ? y.reward / y.n : 0, match: y.n ? y.match / y.n : 0 })),
    perUser: value, brain };
}
/** 여러 규칙을 같은 유저·같은 운으로 한 번(되풀이 번호 s) 비교한다 */
function compareOnce(o, s) {
  const kinds = o.kinds || Object.keys(POLICIES), w = world({ catalog: o.catalog, users: o.users, skill: o.skill, seed: mixSeed(o.seed || 1, s) });
  return kinds.map((k, n) => { const r = run(w, k, { rounds: o.rounds, policy: o.policy, diversity: o.diversity, aim: o.aim, onEvent: o.onEvent && s === 0 ? e => o.onEvent({ policy: k, ...e }) : null, onRound: o.onProgress && ((q, m) => (q === m || q % 5 === 0) && o.onProgress((n + q / m) / kinds.length, k)) }); delete r.brain; delete r.perUser; return r; });
}
/** 되풀이 결과를 모아 평균과 흔들림(표준편차)을 낸다 */
function merge(runs) {
  const seeds = runs.length, kinds = runs[0].map(r => r.kind), keys = ['completion', 'reward', 'value', 'entropy', 'effectiveRoutes', 'topShare', 'top3Share', 'levelEntropy', 'personalRoutes'];
  const all = Object.fromEntries(kinds.map((k, i) => [k, runs.map(r => r[i])]));
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length, vec = f => f[0].map((_, i) => avg(f.map(v => v[i])));
  return kinds.map(k => { const a = all[k], out = { ...a[0], sd: {} };
    for (const m of keys) { const v = a.map(r => r[m]); out[m] = avg(v); out.sd[m] = seeds > 1 ? Math.sqrt(v.reduce((x, y) => x + (y - out[m]) ** 2, 0) / (seeds - 1)) : 0; }
    for (const m of ['route', 'level', 'grid']) out[m] = vec(a.map(r => r[m]));
    out.series = Object.fromEntries(Object.keys(a[0].series).map(m => [m, vec(a.map(r => r.series[m]))]));
    out.byType = a[0].byType.map((t, i) => ({ type: t.type, users: Math.round(avg(a.map(r => r.byType[i].users))), completion: avg(a.map(r => r.byType[i].completion)), reward: avg(a.map(r => r.byType[i].reward)), match: avg(a.map(r => r.byType[i].match)) }));
    return out; });
}

function compare(o) {
  const n = o.seeds || 1; return merge(Array.from({ length: n }, (_, s) => compareOnce({ ...o, onProgress: o.onProgress && ((f, k) => o.onProgress((s + f) / n, k)) }, s)));
}

/* ---------- 세대 학습: 정책을 고치고, 처음 보는 인구에서 이길 때만 바꾼다 ---------- */
const fitness = (r, floor) => r.value * Math.max(0, 1 - 4 * Math.max(0, floor - r.entropy)); // 엔트로피가 하한 밑이면 크게 깎는다
/** 다 배운 추천기에서 새 유저용 사전 지식을 뽑는다 (경험적 베이즈) */
function harvest(brain, rate) {
  const { K, n } = brain, p = brain.prior, mean = Array(K).fill(0), cov = Array(K * K).fill(0); let used = 0;
  for (let u = 0; u < n; u++) if (brain.plays[u] > 0) { used++; for (let i = 0; i < K; i++) mean[i] += brain.m[u * K + i]; }
  if (used < 20) throw new Error('유저가 20명은 있어야 사전 지식을 뽑을 수 있습니다 (지금 ' + used + '명)');
  for (let i = 0; i < K; i++) mean[i] /= used;
  for (let u = 0; u < n; u++) if (brain.plays[u] > 0) for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) cov[i * K + j] += (brain.S[u * K * K + i * K + j] + (brain.m[u * K + i] - mean[i]) * (brain.m[u * K + j] - mean[j])) / used;
  let rv = 0; for (let r = 0; r < brain.R; r++) rv += (brain.rm[r] ** 2 + brain.rv[r]) / brain.R;
  const mix = (a, b) => +(a + rate * (b - a)).toPrecision(7), C = cov.map((c, i) => mix(p.cov[i], c));
  for (let i = 0; i < K; i++) { C[i * K + i] = +(C[i * K + i] + 1e-4).toPrecision(7); for (let j = 0; j < i; j++) C[i * K + j] = C[j * K + i]; }
  return { mean: mean.map((m, i) => mix(p.mean[i], m)), cov: C, routeVar: Math.max(.01, mix(p.routeVar, rv)) };
}
/** 두 정책을 같은 유저·같은 운으로 겨룬다. t > 2 면 우연이 아니라고 본다 */
function duel(champ, chall, o) {
  const T = champ.traits, diffs = []; let a = 0, b = 0, ea = 0, eb = 0, ca = 0, cb = 0; const M = o.worlds || 4;
  for (let s = 0; s < M; s++) {
    const seed = mixSeed(o.seed, s, 901), w = world({ catalog: o.catalog || sampleCatalog({ seed, routes: o.routes, levels: o.levels, traits: T === 3 ? undefined : Array.from({ length: T }, (_, i) => '성향' + (i + 1)) }), users: o.users, seed });
    const x = run(w, 'bandit', { rounds: o.rounds, policy: champ }), y = run(w, 'bandit', { rounds: o.rounds, policy: chall, aim: champ.aim }), fx = fitness(x, champ.minEntropy), fy = fitness(y, champ.minEntropy);
    a += fx / M; b += fy / M; ea += x.entropy / M; eb += y.entropy / M; ca += x.completion / M; cb += y.completion / M; diffs.push((fy - fx) / fx);
  }
  const m = diffs.reduce((p, q) => p + q, 0) / M, sd = Math.sqrt(diffs.reduce((p, q) => p + (q - m) ** 2, 0) / Math.max(1, M - 1));
  return { champ: a, chall: b, gain: m, t: sd > 0 ? m / (sd / Math.sqrt(M)) : 0, entropy: [ea, eb], completion: [ca, cb] };
}
/** 한 세대: 가상 유저로 배우기 → 도전자 여럿 → 예선 1등 → 새 인구에서 결승 → 이기면 교체 */
function evolve(policy, o) {
  o = { users: 500, rounds: 50, challengers: 4, levels: 10, routes: 26, seed: Date.now() >>> 0, ...(o || {}) }; checkPolicy(policy);
  const gen = policy.generation + 1, seed = mixSeed(o.seed, gen), G = rng(mixSeed(seed, 5)), T = policy.traits;
  const cat = o.catalog || sampleCatalog({ seed, routes: o.routes, levels: o.levels, traits: T === 3 ? undefined : Array.from({ length: T }, (_, i) => '성향' + (i + 1)) });
  const brain = run(world({ catalog: cat, users: o.users, seed: mixSeed(seed, 6) }), 'bandit', { rounds: o.rounds, policy }).brain;
  let best = null;
  for (let c = 0; c < o.challengers; c++) {
    const h = {}; for (const k in HYPER) h[k] = +(clamp(policy.hyper[k], 1e-4, 50) * Math.exp((c === 0 ? 0 : .35) * G.n())).toPrecision(4);
    h.explore = Math.max(MIN_EXPLORE, h.explore);
    // 절반은 새 사전 지식 + 손잡이, 절반은 손잡이만 바꾼다
    const cand = { ...policy, hyper: h, prior: c % 2 === 0 ? harvest(brain, c === 0 ? .7 : .2 + .8 * G.u()) : policy.prior };
    const d = duel(policy, cand, { ...o, seed: mixSeed(seed, 7), worlds: 2 }); if (o.onStep) o.onStep(c + 1, o.challengers + 1);
    if (!best || d.gain > best.d.gain) best = { cand, d };
  }
  const F = best.d.gain > 0 ? duel(policy, best.cand, { ...o, seed: mixSeed(seed, 8), worlds: 6 }) : null, win = !!F && F.t > 2;
  if (o.onStep) o.onStep(o.challengers + 1, o.challengers + 1);
  const log = { gen, win, gain: F ? +F.gain.toFixed(4) : 0, t: F ? +F.t.toFixed(2) : 0, entropy: F ? +F.entropy[win ? 1 : 0].toFixed(3) : null, completion: F ? +F.completion[win ? 1 : 0].toFixed(3) : null };
  return { policy: { ...(win ? best.cand : policy), generation: gen, history: [...policy.history, log].slice(-200) }, win, log };
}
/** 실제 플레이 기록으로 배운다. events: [{user, route, level, done}] 시간순.
 *  유저 80% 로 새 사전 지식을 뽑고, 안 쓴 20% 유저의 결과를 더 잘 맞힐 때만 정책을 바꾼다 */
function learnLog(policy, cat, events, o) {
  o = o || {}; cat = catalog(cat); checkPolicy(policy);
  const base = policy.traits === cat.traits.length ? policy : { ...coldPolicy(cat.traits.length), aim: policy.aim, minEntropy: policy.minEntropy, hyper: { ...policy.hyper } };
  const state = new Brain({ catalog: cat, policy: base, seed: 1, state: o.state }); let bad = 0; const ok = [];
  for (const e of events) { try { state.report(e.user, e.route, e.level, e.done); ok.push(e); } catch (x) { bad++; } }
  const held = id => { let h = 0; for (const c of String(id)) h = mixSeed(h, c.charCodeAt(0)); return h % 5 === 0; };
  const users = new Set(ok.map(e => String(e.user))), test = ok.filter(e => held(e.user)), nTest = new Set(test.map(e => String(e.user))).size, out = { policy, win: false, state, used: ok.length, bad, users: users.size };
  if (users.size - nTest < 40 || nTest < 10) return { ...out, why: '유저가 적어 정책은 그대로 두고 상태만 갱신했습니다 (배울 유저 40명, 시험 유저 10명 필요)' };
  const tr = new Brain({ catalog: cat, policy: base, seed: 1 }); for (const e of ok) if (!held(e.user)) tr.report(e.user, e.route, e.level, e.done);
  const cand = { ...base, prior: harvest(tr, .8) };
  const loss = p => { const b = new Brain({ catalog: cat, policy: p, seed: 1 }), per = {}; for (const e of test) { const c = clamp(b.learnIndex(b.user(e.user), b.at.get(String(e.route)), e.level - 1, e.done), 1e-6, 1 - 1e-6); per[e.user] = (per[e.user] || 0) - Math.log(e.done ? c : 1 - c); } return per; };
  const A = loss(base), B = loss(cand), k = Object.keys(A), df = k.map(u => A[u] - B[u]), m = df.reduce((a, b) => a + b, 0) / k.length, sd = Math.sqrt(df.reduce((a, b) => a + (b - m) ** 2, 0) / (k.length - 1)), t = sd > 0 ? m / (sd / Math.sqrt(k.length)) : 0;
  const S = x => Object.values(x).reduce((a, b) => a + b, 0) / test.length, win = t > 2, gen = policy.generation + 1;
  return { ...out, win, lossBefore: S(A), lossAfter: S(B), t, policy: { ...(win ? cand : base), generation: gen, history: [...policy.history, { gen, win, source: '실제 기록', events: ok.length, t: +t.toFixed(2) }].slice(-200) } };
}
/** 정책의 실력표: 늘 같은 시험 인구. 세대끼리 견줄 때만 쓰고 학습에는 쓰지 않는다 */
function exam(policy, o) {
  o = { users: 500, rounds: 50, levels: 10, routes: 26, worlds: 6, ...(o || {}) }; const out = {};
  for (let s = 0; s < o.worlds; s++) { const seed = mixSeed(20261222, s), w = world({ catalog: sampleCatalog({ seed, routes: o.routes, levels: o.levels }), users: o.users, seed });
    for (const k of ['bandit', 'oracle']) { const r = run(w, k, { rounds: o.rounds, policy }); out[k] = out[k] || { completion: 0, reward: 0, entropy: 0, early: 0 }; out[k].completion += r.completion / o.worlds; out[k].reward += r.reward / o.worlds; out[k].entropy += r.entropy / o.worlds; out[k].early += r.series.reward.slice(0, 10).reduce((a, b) => a + b, 0) / 10 / o.worlds; } }
  return out;
}
return { TRAITS, POLICIES, HYPER, rng, mixSeed, catalog, sampleCatalog, coldPolicy, checkPolicy, Brain, world, run, compare, compareOnce, merge, harvest, learnLog, duel, evolve, exam, entropy };
});
