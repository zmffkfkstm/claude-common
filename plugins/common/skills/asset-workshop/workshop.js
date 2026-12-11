#!/usr/bin/env node
/* 등불상단 공방 — 명령줄 도구
   같은 폴더의 workshop.html 을 그대로 써서 효과음·이펙트·3D 캐릭터 파일을 뽑는다.
   - 효과음: Node 만으로 합성 (브라우저 필요 없음)
   - 이펙트·3D: Playwright(크로미움)로 페이지를 열어 렌더
   사용법은 `node workshop.js help` */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const HTML = path.join(__dirname, 'workshop.html');
const THREE_VER = '0.170.0';
const CACHE = path.join(os.homedir(), '.cache', 'asset-workshop');

const HELP = `등불상단 공방 명령줄 도구

  node workshop.js list                         만들 수 있는 것 목록
  node workshop.js sfx <id> [옵션]              효과음 WAV
      --seed N  --n 개수  --pitch 반음  --tempo %  --bass 옥타브  --reverb %
  node workshop.js sfx --recipe <파일.json 또는 JSON>   채팅으로 만든 레시피를 WAV 로
  node workshop.js vfx <id> [옵션]              이펙트 PNG (애니메이션은 가로 시트)
      --size 128|256|512  --color #rrggbb  --seed N  --n 개수
  node workshop.js hero [옵션]                  3D 검사 한 장
      --mode idle|walk|ready  --view front|q34|side|back|<라디안>
      --elev 0.12  --dist 5.4  --t 0~1  --bg none|field|dark  --size 512
      --skin base|crimson|teal|night (기본|심홍|청록|밤하늘)  --cloak #hex --capelet #hex --scarf #hex --eye #hex
  node workshop.js hero-sheet [옵션]            3D 시트 (가로로 이어 붙임)
      --kind walk|idle|ready|turn  --frames 8  --size 256 (나머지는 hero 와 같음)

  공통: --out <폴더 또는 파일>  (기본: ./workshop_out)
  예)  node workshop.js sfx coin --n 3
       node workshop.js vfx flame --size 256 --color #ffb347
       node workshop.js hero --view side --mode ready --bg dark
       node workshop.js hero-sheet --kind turn --size 512`;

function args(a) {
  const o = { _: [] };
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith('--')) { const k = a[i].slice(2), v = a[i + 1]; if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++ } }
    else o._.push(a[i]);
  }
  return o;
}
const num = (v, d) => v === undefined || v === true ? d : Number(v);
function outPath(o, def) {
  const out = o.out || 'workshop_out';
  if (/\.(wav|png)$/i.test(out)) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); return path.resolve(out) }
  fs.mkdirSync(out, { recursive: true }); return path.resolve(out, def);
}
function multi(file, i, n) { return n > 1 ? file.replace(/(\.\w+)$/, `_v${i + 1}$1`) : file }

/* ---------- 효과음: 페이지의 엔진 부분만 떼어 Node 에서 실행 ---------- */
function engine() {
  const s = fs.readFileSync(HTML, 'utf8'), a = s.indexOf('/*ENGINE*/'), b = s.indexOf('/*END*/');
  if (a < 0 || b < 0) throw new Error('workshop.html 에서 효과음 엔진을 찾지 못했어요');
  return new Function(s.slice(a, b) + '\nreturn {SR,PRE,render,fromRecipe};')();
}
function wav(f, SR) {
  const n = f.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, f[i])); b.writeInt16LE(Math.round(x < 0 ? x * 32768 : x * 32767), 44 + i * 2) }
  return b;
}
function sfx(o) {
  const E = engine();
  let p, id = o._[1];
  if (typeof o.recipe === 'string') { // 채팅에서 '레시피 복사' 한 JSON (파일 경로 또는 JSON 글자 그대로)
    const t = fs.existsSync(o.recipe) ? fs.readFileSync(o.recipe, 'utf8') : o.recipe;
    p = E.fromRecipe(JSON.parse(t)); id = p.id;
  } else p = E.PRE.find(x => x.id === id);
  if (!p) throw new Error(`없는 효과음: ${id}\n  목록: ${E.PRE.map(x => x.id).join(', ')}`);
  const m = { p: num(o.pitch, 0), t: num(o.tempo, 100), b: num(o.bass, 0), r: num(o.reverb, 0) };
  const n = num(o.n, 1), seed = num(o.seed, 1), files = [];
  for (let i = 0; i < n; i++) {
    const f = multi(outPath(o, `sfx_${id}.wav`), i, n);
    fs.writeFileSync(f, wav(E.render(p, seed + i, m), E.SR)); files.push(f);
  }
  return files;
}

/* ---------- 이펙트·3D: Playwright 로 페이지를 열어 렌더 ---------- */
function loadPlaywright() {
  try { return require('playwright') } catch (e) { }
  try { return require(cp.execSync('npm root -g').toString().trim() + '/playwright') } catch (e) { }
  throw new Error('Playwright 가 없어요. 이펙트·3D 는 브라우저로 그려요.\n  설치: npm i -g playwright && npx playwright install chromium\n  (효과음 sfx 는 Playwright 없이 돼요)');
}
function localThree() {
  const dir = path.join(CACHE, 'node_modules', 'three', 'build');
  if (fs.existsSync(path.join(dir, 'three.module.js'))) return path.dirname(dir);
  try {
    fs.mkdirSync(CACHE, { recursive: true });
    cp.execSync(`npm install --silent --no-audit --no-fund --prefix "${CACHE}" three@${THREE_VER}`, { stdio: 'ignore' });
    if (fs.existsSync(path.join(dir, 'three.module.js'))) return path.dirname(dir);
  } catch (e) { }
  return null; // 없으면 CDN 에서 직접 받게 둔다
}
async function withPage(fn, needThree) {
  const pw = loadPlaywright();
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); fs.createReadStream(HTML).pipe(r) });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  let browser;
  try {
    const exe = ['/opt/pw-browsers/chromium'].find(p => { try { return fs.statSync(p).isFile() } catch (e) { return false } });
    try { browser = await pw.chromium.launch() } catch (e) { if (!exe) throw e; browser = await pw.chromium.launch({ executablePath: exe }) }
    const page = await browser.newPage(), errs = [];
    page.on('pageerror', e => errs.push(e.message));
    // 3D 가 필요 없으면 three.js 요청을 바로 끊고, 필요하면 로컬 사본으로 돌린다 (없으면 CDN 그대로)
    const t = needThree ? localThree() : null;
    if (!needThree || t) await page.route(`https://cdn.jsdelivr.net/npm/three@${THREE_VER}/**`, r => {
      if (!t) return r.abort();
      const u = new URL(r.request().url()); r.fulfill({ path: path.join(t, u.pathname.replace(`/npm/three@${THREE_VER}/`, '')), contentType: 'text/javascript' });
    });
    await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    await page.waitForFunction(() => window.WORKSHOP && window.WORKSHOP.vfx, null, { timeout: 15000 });
    if (needThree) {
      const ok = await page.evaluate(() => new Promise(res => { const w = () => window.WORKSHOP.hero ? window.WORKSHOP.hero.ready.then(res) : setTimeout(w, 50); w() }));
      if (!ok) throw new Error('three.js 를 불러오지 못했어요 (npm 또는 jsdelivr 에 접속이 안 돼요)');
    }
    const out = await fn(page);
    if (errs.length) console.error('페이지 오류:', errs.join(' / '));
    return out;
  } finally { if (browser) await browser.close(); srv.close() }
}
const png = (f, d) => fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));

async function vfx(o) {
  const id = o._[1], n = num(o.n, 1), size = num(o.size, 256), seed = num(o.seed, 1);
  return withPage(async page => {
    const list = await page.evaluate(() => WORKSHOP.vfx.list());
    if (!list.find(x => x.id === id)) throw new Error(`없는 이펙트: ${id}\n  목록: ${list.map(x => x.id).join(', ')}`);
    const files = [];
    for (let i = 0; i < n; i++) {
      const f = multi(outPath(o, `vfx_${id}_${size}.png`), i, n);
      png(f, await page.evaluate(a => WORKSHOP.vfx.png(a.id, a), { id, size, seed: seed + i, color: o.color === true ? undefined : o.color }));
      files.push(f);
    }
    return files;
  });
}

const VIEW = { front: 0, q34: .6, side: Math.PI / 2, back: Math.PI };
const SKIN_EN = { base: '기본', crimson: '심홍', teal: '청록', night: '밤하늘' };
const SKIN_KO = Object.fromEntries(Object.entries(SKIN_EN).map(([a, b]) => [b, a]));
async function heroOpts(o) {
  const look = {};
  for (const k of ['cloak', 'capelet', 'scarf', 'eye', 'trim', 'hat']) if (typeof o[k] === 'string') look[k] = o[k];
  const yaw = o.view === undefined ? .6 : (VIEW[o.view] ?? Number(o.view));
  if (Number.isNaN(yaw)) throw new Error('--view 는 front|q34|side|back 또는 라디안 숫자');
  const skin = typeof o.skin === 'string' ? (SKIN_EN[o.skin] || o.skin) : undefined;
  return { mode: o.mode || 'idle', yaw, elev: num(o.elev, Math.abs(yaw - Math.PI / 2) < .01 ? .07 : .12), t: num(o.t, 0), bg: o.bg || 'none', skin, look, ...(o.dist ? { dist: num(o.dist) } : {}) };
}
async function hero(o, sheet) {
  const h = await heroOpts(o);
  return withPage(async page => {
    const skins = await page.evaluate(() => WORKSHOP.hero.SKINS);
    const tag = (h.skin && h.skin !== '기본' ? '_' + (SKIN_KO[h.skin] || 'skin') : '') + (Object.keys(h.look).length ? '_custom' : '');
    if (h.skin) { if (!skins[h.skin]) throw new Error(`없는 외형: ${h.skin}  (기본|심홍|청록|밤하늘 또는 base|crimson|teal|night)`); h.look = { ...skins[h.skin], ...h.look } }
    delete h.skin;
    if (!sheet) {
      const f = outPath(o, `hero_${h.mode}_${o.view || 'q34'}${tag}.png`);
      png(f, await page.evaluate(a => WORKSHOP.hero.render(a), { ...h, size: num(o.size, 512) })); return [f];
    }
    const kind = o.kind || 'walk', size = num(o.size, kind === 'turn' ? 512 : 256);
    const a = { ...h, size, frames: num(o.frames, 8) };
    if (kind === 'turn') a.views = [0, .6, Math.PI / 2, Math.PI]; else a.mode = kind;
    const f = outPath(o, `hero_sheet_${kind}${tag}.png`);
    png(f, await page.evaluate(x => WORKSHOP.hero.sheet(x), a)); return [f];
  }, true);
}

async function list() {
  const E = engine();
  console.log('효과음 (sfx):'); for (const p of E.PRE) console.log(`  ${p.id.padEnd(9)} ${p.n}  [${p.cat}${p.loop ? ', 반복' : ''}]`);
  try {
    const v = await withPage(p => p.evaluate(() => WORKSHOP.vfx.list()));
    console.log('이펙트 (vfx):'); for (const t of v) console.log(`  ${t.id.padEnd(9)} ${t.name}${t.frames > 1 ? `  [${t.frames}프레임]` : ''}`);
  } catch (e) { console.log('이펙트 (vfx): 목록을 보려면 Playwright 가 필요해요') }
  console.log('3D (hero): 검사 E — 자세 idle|walk|ready, 외형 기본|심홍|청록|밤하늘');
}

(async () => {
  const o = args(process.argv.slice(2)), c = o._[0];
  try {
    let files;
    if (c === 'list') return await list();
    else if (c === 'sfx') files = sfx(o);
    else if (c === 'vfx') files = await vfx(o);
    else if (c === 'hero') files = await hero(o, false);
    else if (c === 'hero-sheet') files = await hero(o, true);
    else return console.log(HELP);
    for (const f of files) console.log(f);
  } catch (e) { console.error('오류: ' + e.message); process.exit(1) }
})();
