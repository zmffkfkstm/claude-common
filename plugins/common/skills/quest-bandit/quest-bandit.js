#!/usr/bin/env node
/* 퀘스트 밴딧 시뮬레이터 명령줄 도구. 계산은 모두 engine.js 가 한다. */
const fs = require('fs'), path = require('path'), os = require('os'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const Q = require('./engine.js');
if (!isMainThread) { parentPort.postMessage(Q.compareOnce(workerData.o, workerData.s)); return; }

const HELP = `퀘스트 밴딧 시뮬레이터
  node quest-bandit.js sim   [--users 3000] [--rounds 50] [--routes 26] [--levels 10] [--seeds 3] [--seed 1] [--skill 4.2]
                             [--catalog 게임.json] [--kinds bandit,fixed,stair,random,oracle] [--diversity n] [--aim 0~1]
                             [--out 결과.json] [--log 기록.jsonl]      비교 (밴딧·고정·계단·무작위·정답지)
  node quest-bandit.js sweep [sim 과 같은 옵션]                       다양성 손잡이를 0~4 로 바꿔 가며 획일화와 보상을 비교
  node quest-bandit.js train [--gens 8] [--users 500] [--from-cold]   가상 유저로 세대 학습 → 정책 파일 갱신
  node quest-bandit.js learn --catalog 게임.json --log 기록.jsonl --state 상태.json   실제 플레이 기록으로 학습 (이긴 정책은 --save)
  node quest-bandit.js promote <정책.json>                            다른 데서 학습한 정책을 지금 정책과 겨뤄 이기면 채택
  node quest-bandit.js exam                                           정책 실력표 (늘 같은 시험 인구)
  node quest-bandit.js init <폴더> [--engine js|godot]                내 게임에 넣을 파일 복사 (엔진·정책·루트 목록 견본)
  node quest-bandit.js web --out <폴더>                               웹 판 한 파일 만들기
공통: --policy <파일> (기본: 스킬 폴더의 policy.json). train·promote 는 --save <파일> 로 다른 곳에 저장할 수 있다.`;
const A = process.argv.slice(2), cmd = A.shift(), o = { _: [] };
while (A.length) { const a = A.shift(); if (a.startsWith('--')) o[a.slice(2)] = A.length && !A[0].startsWith('--') ? A.shift() : true; else o._.push(a); }
const num = (k, d) => { if (o[k] === undefined) return d; const v = Number(o[k]); if (o[k] === true || !Number.isFinite(v)) throw new Error(`--${k} 에 숫자가 필요합니다`); return v; };
const need = k => { if (!o[k] || o[k] === true) throw new Error(`--${k} 가 필요합니다`); return o[k]; };
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')), HOME = path.join(__dirname, 'policy.json');
const write = (f, d) => { fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(d, null, 1) + '\n'); fs.renameSync(f + '.tmp', f); };
const policy = () => Q.checkPolicy(read(o.policy || HOME)), pct = x => (x * 100).toFixed(1) + '%';
const wide = s => [...s].reduce((a, c) => a + (c.charCodeAt(0) > 0x1100 ? 2 : 1), 0), pad = (s, n) => ' '.repeat(Math.max(0, n - wide(s))) + s;
const table = rows => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => wide(String(r[i]))))); for (const r of rows) console.log(r.map((c, i) => i ? pad(String(c), w[i]) : String(c) + ' '.repeat(w[0] - wide(String(c)))).join('  ')); };
const setup = () => ({ catalog: o.catalog ? Q.catalog(read(o.catalog)) : Q.sampleCatalog({ seed: num('seed', 1), routes: num('routes', 26), levels: num('levels', 10) }), users: num('users', 3000), rounds: num('rounds', 50), seed: num('seed', 1), skill: num('skill', undefined), policy: policy(), aim: num('aim', undefined), diversity: num('diversity', undefined), kinds: typeof o.kinds === 'string' ? o.kinds.split(',') : undefined });
/** 되풀이를 코어 수만큼 나눠 돌린다. 결과는 한 번에 돌린 것과 같다 */
async function compare(jobs) {
  const out = Array(jobs.length); let i = 0;
  const go = async () => { while (i < jobs.length) { const j = i++; out[j] = await new Promise((ok, no) => { const w = new Worker(__filename, { workerData: jobs[j] }); w.once('message', ok); w.once('error', no); }); } };
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, os.availableParallelism() - 1)) }, go)); return out;
}
const head = ['규칙', '완료율', '유저당 보상', '루트 엔트로피', '실효 루트 수', '1위 루트', '상위 3개', '1인당 루트 수'];
const row = (r, n) => [n || r.name, pct(r.completion), r.reward.toFixed(1) + (r.sd.reward ? ' ±' + r.sd.reward.toFixed(1) : ''), r.entropy.toFixed(3), r.effectiveRoutes.toFixed(1), pct(r.topShare), pct(r.top3Share), r.personalRoutes.toFixed(1)];

async function main() {
  if (cmd === 'sim') {
    const c = setup(), n = num('seeds', 3); let log = null;
    if (o.log) { log = fs.openSync(need('log'), 'w'); let buf = []; const flush = () => { fs.writeSync(log, buf.join('')); buf = []; }; Q.compareOnce({ ...c, kinds: ['bandit'], onEvent: ({ policy, ...e }) => { buf.push(JSON.stringify(e) + '\n'); if (buf.length > 5000) flush(); } }, 0); flush(); fs.closeSync(log); }
    const r = Q.merge(await compare(Array.from({ length: n }, (_, s) => ({ o: c, s }))));
    console.log(`유저 ${c.users}명 · 루트 ${c.catalog.routes.length}개 × 난이도 ${c.catalog.levels} · ${c.rounds}회차 · ${n}번 되풀이 · 정책 ${c.policy.generation}세대\n`);
    table([head, ...r.map(x => row(x))]);
    console.log('\n성향별 완료율 (자기 성향 루트를 받은 비율)'); table([['규칙', ...c.catalog.traits], ...r.map(x => [x.name, ...x.byType.map(t => `${pct(t.completion)} (${pct(t.match)})`)])]);
    if (o.out) { const { policy: p, ...rest } = c; write(need('out'), { setup: { ...rest, seeds: n, generation: p.generation }, results: r }); console.log('\n저장: ' + o.out); }
  } else if (cmd === 'sweep') {
    const c = setup(), n = num('seeds', 3), dv = [0, .1, .25, .5, 1, 2, 4], jobs = dv.flatMap(d => Array.from({ length: n }, (_, s) => ({ o: { ...c, kinds: ['bandit'], diversity: d }, s }))), r = await compare(jobs);
    table([['다양성', ...head.slice(1)], ...dv.map((d, i) => row(Q.merge(r.slice(i * n, i * n + n))[0], String(d)))]);
    console.log(`\n지금 정책의 값: ${c.policy.hyper.diversity}`);
  } else if (cmd === 'train') {
    let p = o['from-cold'] ? Q.coldPolicy() : policy(); if (o.aim) p.aim = num('aim'); const save = typeof o.save === 'string' ? o.save : o.policy || HOME, seed = num('seed', Date.now() % 1e9); console.log('씨앗 ' + seed);
    for (let i = 0, n = num('gens', 8); i < n; i++) { const r = Q.evolve(p, { users: num('users', 500), rounds: num('rounds', 50), levels: num('levels', 10), routes: num('routes', 26), catalog: o.catalog ? Q.catalog(read(o.catalog)) : undefined, seed }); p = r.policy; write(save, p);
      console.log(`${r.log.gen}세대 ${r.win ? `교체 +${pct(r.log.gain)} (t ${r.log.t}, 완료율 ${pct(r.log.completion)}, 엔트로피 ${r.log.entropy})` : '유지 — 도전자가 이기지 못함'}`); }
    console.log('저장: ' + save);
  } else if (cmd === 'learn') {
    const cat = read(need('catalog')), sf = need('state'); let bad = 0;
    const ev = fs.readFileSync(need('log'), 'utf8').split('\n').filter(l => l.trim()).map(l => { try { return JSON.parse(l); } catch { bad++; return null; } }).filter(Boolean);
    const r = Q.learnLog(policy(), cat, ev, { state: fs.existsSync(sf) ? read(sf) : undefined }); write(sf, r.state.save());
    console.log(`기록 ${r.used}건 · 유저 ${r.users}명 학습, 버린 줄 ${r.bad + bad}건\n상태 저장: ${sf}`);
    if (r.why) console.log(r.why); else console.log(`안 쓴 유저 예측 오차 ${r.lossBefore.toFixed(4)} → ${r.lossAfter.toFixed(4)} (t ${r.t.toFixed(1)}): ${r.win ? '새 정책이 이김' : '차이가 뚜렷하지 않아 유지'}`);
    if (r.win && typeof o.save === 'string') { write(o.save, r.policy); console.log('정책 저장: ' + o.save); } else if (r.win) console.log('정책까지 저장하려면 --save <파일> 을 붙이세요');
  } else if (cmd === 'promote') {
    const p = policy(), c = Q.checkPolicy(read(o._[0] || need('file'))); if (c.traits !== p.traits) throw new Error('성향 수가 달라 겨룰 수 없습니다');
    const d = Q.duel(p, c, { users: 500, rounds: 50, worlds: 8, seed: num('seed', Date.now() % 1e9) }), win = d.t > 2; console.log(`도전자 ${d.gain >= 0 ? '+' : ''}${pct(d.gain)} (t ${d.t.toFixed(1)}) → ${win ? '채택' : '지금 정책 유지'}`);
    if (win) { const save = typeof o.save === 'string' ? o.save : o.policy || HOME, gen = p.generation + 1; write(save, { ...c, aim: p.aim, minEntropy: p.minEntropy, generation: gen, history: [...p.history, { gen, win, source: '가져온 정책', gain: +d.gain.toFixed(4), t: +d.t.toFixed(2) }].slice(-200) }); console.log('저장: ' + save); }
  } else if (cmd === 'exam') {
    const p = policy(), a = Q.exam(Q.coldPolicy()), b = Q.exam(p), f = x => [pct(x.completion), x.reward.toFixed(1), x.early.toFixed(1), x.entropy.toFixed(3)];
    table([['정책', '완료율', '유저당 보상', '첫 10회차 보상', '루트 엔트로피'], ['백지', ...f(a.bandit)], [p.generation + '세대', ...f(b.bandit)], ['정답지', ...f(b.oracle)]]);
  } else if (cmd === 'init') {
    if (!o._[0]) throw new Error('폴더를 적어 주세요'); const dir = path.resolve(o._[0]), eng = o.engine || 'js'; if (!['js', 'godot'].includes(eng)) throw new Error('--engine 은 js 또는 godot'); fs.mkdirSync(dir, { recursive: true });
    const put = (f, d) => { const t = path.join(dir, f); if (fs.existsSync(t) && f === 'quest_catalog.json') { console.log('그대로 둠: ' + t); return; } fs.writeFileSync(t, d); console.log('만듦: ' + t); };
    eng === 'js' ? put('quest-bandit-engine.js', fs.readFileSync(path.join(__dirname, 'engine.js'))) : put('quest_bandit.gd', fs.readFileSync(path.join(__dirname, 'quest_bandit.gd')));
    put('quest_policy.json', JSON.stringify(policy())); put('quest_catalog.json', JSON.stringify(Q.sampleCatalog({}), null, 1));
  } else if (cmd === 'web') {
    const dir = need('out'); fs.mkdirSync(dir, { recursive: true }); const js = s => s.replace(/<\/script/gi, '<\\/script'), { history, ...p } = policy();
    let h = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8'); for (const [k, v] of [['/*ENGINE*/', js(fs.readFileSync(path.join(__dirname, 'engine.js'), 'utf8'))], ['/*POLICY*/', js(JSON.stringify({ ...p, history }))]]) { if (h.split(k).length !== 2) throw new Error('page.html 에 자리표시 ' + k + ' 가 하나가 아닙니다'); h = h.split(k).join(v); }
    fs.writeFileSync(path.join(dir, 'index.html'), h); console.log('만듦: ' + path.join(dir, 'index.html'));
  } else { console.log(HELP); if (cmd && !['help', '--help', '-h'].includes(cmd)) process.exitCode = 1; }
}
main().catch(e => { console.error('오류: ' + e.message); process.exitCode = 1; });
