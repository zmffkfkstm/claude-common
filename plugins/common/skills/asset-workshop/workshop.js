#!/usr/bin/env node
/* 게임 리소스 공방 — 명령줄 도구
   같은 폴더의 workshop.html 을 그대로 써서 효과음·이펙트·UI·3D 캐릭터 파일을 뽑는다.
   - 효과음: Node 만으로 합성 (브라우저 필요 없음)
   - 이펙트·3D: Playwright(크로미움)로 페이지를 열어 렌더
   사용법은 `node workshop.js help` */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const HTML = path.join(__dirname, 'workshop.html');
const THREE_VER = '0.170.0';
const CACHE = path.join(os.homedir(), '.cache', 'asset-workshop');

const HELP = `게임 리소스 공방 명령줄 도구

  node workshop.js list                         만들 수 있는 것·스타일 목록
  node workshop.js sfx <id> [옵션]              효과음 WAV
      --seed N  --n 개수  --pitch 반음  --tempo %  --bass 옥타브  --reverb %  --crush 8비트%
  node workshop.js sfx --recipe <파일.json 또는 JSON>   채팅으로 만든 레시피를 WAV 로
  node workshop.js vfx <id> [옵션]              이펙트 PNG (애니메이션은 가로 시트)
      --size 128|256|512  --color #rrggbb  --seed N  --n 개수
  node workshop.js ui <id> [옵션]               UI PNG (버튼은 4상태, 탭 2상태를 가로로)
      --seed N
  node workshop.js ui --recipe <파일.json 또는 JSON>   {"kind":"button","material":"wood","base":"#hex","text":"시작",...}
  node workshop.js hero [옵션]                  3D 캐릭터 한 장 (기본: 검사 E)
      --mode idle|walk|ready  --view front|q34|side|back|<라디안>
      --elev 0.12  --dist 5.4  --t 0~1  --bg none|field|dark  --size 512
      --skin base|crimson|teal|night|mage|monk (기본|심홍|청록|밤하늘|도사|승려)  --cloak #hex --capelet #hex --scarf #hex --eye #hex
      --look '{"hatType":"hood","weapon":"staff","lantern":false,"headScale":1.2,"cloak":"#33264f"}'
  node workshop.js offline [--out 파일.html]    인터넷·Claude 없이 도는 한 파일짜리 페이지 (three.js 내장)
      PC 에서 더블클릭하면 브라우저로 열린다. 채팅은 페이지가 아는 말만(토큰 0), 못 하는 말은 개선 요청으로 쌓임
  node workshop.js web --out <폴더>             웹 판 폴더 (GitHub Pages 용: index.html·앱 정보·아이콘·오프라인 캐시)
      휴대폰에서 주소를 열고 "홈 화면에 추가" → 앱처럼 실행. 인터넷이 되면 참고 자료(위키미디어 공용) 찾기도 됨
  node workshop.js hero-sheet [옵션]            3D 시트 (가로로 이어 붙임)
      --kind walk|idle|ready|turn  --frames 8  --size 256 (나머지는 hero 와 같음)
  node workshop.js basket <바구니> [옵션]        작업 바구니를 같은 설정으로 다시 뽑기 (+ basket_manifest.json)
      <바구니> = '게임에 보내기'로 복사한 글을 담은 파일 · JSON 글자 · basket.json · basket_<게임>.zip
      --game 이름 (그 게임 항목만)  --ids a,b (고른 항목만)  --list (뽑지 않고 목록만)

  공통: --out <폴더 또는 파일>  (기본: ./workshop_out)
        --style lantern|pastel|neon|dark|pixel|forest   다른 게임 풍으로 (색·재질·소리·도트, 파일 이름 앞말)
  예)  node workshop.js sfx coin --n 3
       node workshop.js vfx flame --size 256 --color #ffb347
       node workshop.js hero --view side --mode ready --bg dark
       node workshop.js hero-sheet --kind turn --size 512
       node workshop.js ui btn_gold --style pastel
       node workshop.js vfx boom --style pixel`;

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
  if (/\.(wav|png|html)$/i.test(out)) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); return path.resolve(out) }
  fs.mkdirSync(out, { recursive: true }); return path.resolve(out, def);
}
function multi(file, i, n) { return n > 1 ? file.replace(/(\.\w+)$/, `_v${i + 1}$1`) : file }

/* ---------- 효과음: 페이지의 엔진 부분만 떼어 Node 에서 실행 ---------- */
function engine() {
  const s = fs.readFileSync(HTML, 'utf8'), a = s.indexOf('/*ENGINE*/'), b = s.indexOf('/*END*/');
  if (a < 0 || b < 0) throw new Error('workshop.html 에서 효과음 엔진을 찾지 못했어요');
  return new Function(s.slice(a, b) + '\nreturn {SR,PRE,render,fromRecipe,DICT};')();
}
function styles() {
  const s = fs.readFileSync(HTML, 'utf8'), a = s.indexOf('const STYLES='), b = s.indexOf('\nlet ST=', a);
  if (a < 0 || b < 0) return { lantern: { name: '기본', prefix: '', sfx: {} } };
  return new Function(s.slice(a, b) + '\nreturn STYLES;')();
}
function style(o) {
  if (o.style === undefined) return { id: 'lantern', prefix: '', sfx: {} };
  const S = styles(), d = S[o.style];
  if (!d) throw new Error(`없는 스타일: ${o.style}\n  목록: ${Object.keys(S).join(', ')}`);
  return { id: o.style, ...d };
}
const pre = st => st.prefix ? st.prefix + '_' : '';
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
  if (!p) { const d = E.DICT.find(x => x[0] === id); if (d) p = E.fromRecipe({ ...d[3](), id: 'd_' + d[0], name: d[1] }) }
  if (!p) throw new Error(`없는 효과음: ${id}\n  목록: ${E.PRE.map(x => x.id).join(', ')}\n  소리 사전: ${E.DICT.map(x => x[0]).join(', ')}`);
  const st = style(o), d = st.sfx || {};
  const m = { p: num(o.pitch, 0), t: num(o.tempo, 100), b: num(o.bass, d.b || 0), r: num(o.reverb, d.r || 0), c: num(o.crush, d.c || 0) };
  const n = num(o.n, 1), seed = num(o.seed, 1), files = [];
  for (let i = 0; i < n; i++) {
    const f = multi(outPath(o, `${pre(st)}sfx_${id}.wav`), i, n);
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
    await page.waitForFunction(() => window.WORKSHOP && window.WORKSHOP.vfx && window.WORKSHOP.style, null, { timeout: 15000 });
    if (needThree) {
      const ok = await page.evaluate(() => new Promise(res => { const w = () => window.WORKSHOP.hero ? window.WORKSHOP.hero.ready.then(res) : setTimeout(w, 50); w() }));
      if (!ok) throw new Error('three.js 를 불러오지 못했어요 (npm 또는 jsdelivr 에 접속이 안 돼요)');
    }
    if (withPage.style && withPage.style !== 'lantern') await page.evaluate(id => WORKSHOP.style.set(id), withPage.style);
    const out = await fn(page);
    if (errs.length) console.error('페이지 오류:', errs.join(' / '));
    return out;
  } finally { if (browser) await browser.close(); srv.close() }
}
const png = (f, d) => fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));

async function vfx(o) {
  const id = o._[1], n = num(o.n, 1), size = num(o.size, 256), seed = num(o.seed, 1), st = style(o); withPage.style = st.id;
  return withPage(async page => {
    const list = await page.evaluate(() => WORKSHOP.vfx.list());
    if (!list.find(x => x.id === id)) throw new Error(`없는 이펙트: ${id}\n  목록: ${list.map(x => x.id).join(', ')}`);
    const files = [];
    for (let i = 0; i < n; i++) {
      const f = multi(outPath(o, `${pre(st)}vfx_${id}_${size}.png`), i, n);
      png(f, await page.evaluate(a => WORKSHOP.vfx.png(a.id, a), { id, size, seed: seed + i, color: o.color === true ? undefined : o.color }));
      files.push(f);
    }
    return files;
  });
}

async function ui(o) {
  const st = style(o); withPage.style = st.id;
  let x = o._[1];
  if (typeof o.recipe === 'string') x = JSON.parse(fs.existsSync(o.recipe) ? fs.readFileSync(o.recipe, 'utf8') : o.recipe);
  if (!x) throw new Error('UI id 또는 --recipe 를 주세요 (목록: node workshop.js list)');
  return withPage(async page => {
    if (typeof x === 'string') { const l = await page.evaluate(() => WORKSHOP.ui.list()); if (!l.find(u => u.id === x)) throw new Error(`없는 UI: ${x}\n  목록: ${l.map(u => u.id).join(', ')}`) }
    const n = num(o.n, 1), seed = num(o.seed, 1), files = [];
    for (let i = 0; i < n; i++) {
      const r = await page.evaluate(a => WORKSHOP.ui.png(a.x, { seed: a.seed }), { x, seed: seed + i });
      const f = multi(outPath(o, `${pre(st)}ui_${r.id}_${r.w}x${r.h}${r.cells > 1 ? '_x' + r.cells : ''}${r.nine ? '_9s' + r.nine : ''}.png`), i, n);
      png(f, r.data); files.push(f);
    }
    return files;
  });
}

const VIEW = { front: 0, q34: .6, side: Math.PI / 2, back: Math.PI };
const SKIN_EN = { base: '기본', crimson: '심홍', teal: '청록', night: '밤하늘', mage: '도사', monk: '승려' };
const SKIN_KO = Object.fromEntries(Object.entries(SKIN_EN).map(([a, b]) => [b, a]));
async function heroOpts(o) {
  const look = {};
  for (const k of ['cloak', 'capelet', 'scarf', 'eye', 'trim', 'hat']) if (typeof o[k] === 'string') look[k] = o[k];
  if (typeof o.look === 'string') { try { Object.assign(look, JSON.parse(fs.existsSync(o.look) ? fs.readFileSync(o.look, 'utf8') : o.look)) } catch (e) { throw new Error('--look 은 JSON 이어야 해요: ' + e.message) } }
  const yaw = o.view === undefined ? .6 : (VIEW[o.view] ?? Number(o.view));
  if (Number.isNaN(yaw)) throw new Error('--view 는 front|q34|side|back 또는 라디안 숫자');
  const skin = typeof o.skin === 'string' ? (SKIN_EN[o.skin] || o.skin) : undefined;
  return { mode: o.mode || 'idle', yaw, elev: num(o.elev, Math.abs(yaw - Math.PI / 2) < .01 ? .07 : .12), t: num(o.t, 0), bg: o.bg || 'none', skin, look, ...(o.dist ? { dist: num(o.dist) } : {}) };
}
async function hero(o, sheet) {
  const h = await heroOpts(o), st = style(o); withPage.style = st.id;
  return withPage(async page => {
    const skins = await page.evaluate(() => WORKSHOP.hero.SKINS);
    const tag = (h.skin && h.skin !== '기본' ? '_' + (SKIN_KO[h.skin] || 'skin') : '') + (Object.keys(h.look).length ? '_custom' : '');
    if (h.skin) { if (!skins[h.skin]) throw new Error(`없는 외형: ${h.skin}  (${Object.keys(SKIN_EN).join('|')} 또는 ${Object.values(SKIN_EN).join('|')})`); h.look = { ...skins[h.skin], ...h.look } }
    delete h.skin;
    if (!sheet) {
      const f = outPath(o, `${pre(st)}hero_${h.mode}_${o.view || 'q34'}${tag}.png`);
      png(f, await page.evaluate(a => WORKSHOP.hero.render(a), { ...h, size: num(o.size, 512) })); return [f];
    }
    const kind = o.kind || 'walk', size = num(o.size, kind === 'turn' ? 512 : 256);
    const a = { ...h, size, frames: num(o.frames, 8) };
    if (kind === 'turn') a.views = [0, .6, Math.PI / 2, Math.PI]; else a.mode = kind;
    const f = outPath(o, `${pre(st)}hero_sheet_${kind}${tag}.png`);
    png(f, await page.evaluate(x => WORKSHOP.hero.sheet(x), a)); return [f];
  }, true);
}

/* ---------- 바구니: 페이지의 '게임에 보내기'·zip 목록을 같은 설정으로 다시 뽑는다 ---------- */
const KIND = { sfx: '효과음', vfx: '이펙트', ui: 'UI', hero: '캐릭터' };
function unzipFile(buf, want) { // 압축 안 함(0)·deflate(8) 만
  const z = require('zlib'); let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip 파일이 아니에요');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const m = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8'); p += 46 + nl + xl + cl;
    if (path.basename(name) !== want) continue;
    const d = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.slice(d, d + cs);
    return m === 8 ? z.inflateRawSync(raw) : raw;
  }
  throw new Error(`zip 안에 ${want} 가 없어요`);
}
function readBasket(src) {
  let t = fs.existsSync(src) ? fs.readFileSync(src) : Buffer.from(String(src));
  if (t[0] === 0x50 && t[1] === 0x4b) t = unzipFile(t, 'basket.json');
  t = t.toString('utf8'); const i = t.search(/[[{]/);
  if (i < 0) throw new Error('바구니 JSON 을 찾지 못했어요 (“공방 바구니 … 넣어줘” 다음의 { … } 부분)');
  let j; try { j = JSON.parse(t.slice(i)) } catch (e) { throw new Error('바구니 JSON 이 잘렸거나 깨졌어요: ' + e.message) }
  if (Array.isArray(j)) j = { items: j };
  if (!Array.isArray(j.items)) throw new Error('바구니에 items 가 없어요');
  return j;
}
async function basket(o) {
  if (!o._[1]) throw new Error('바구니를 주세요: 복사한 글을 담은 파일, JSON, basket.json 또는 basket_<게임>.zip');
  const B = readBasket(o._[1]), game = typeof o.game === 'string' ? o.game : B.game;
  let its = B.items.filter(x => x && KIND[x.kind] && x.data && (!game || !x.game || x.game === game));
  if (typeof o.ids === 'string') { const w = o.ids.split(',').map(s => s.trim()); its = its.filter(x => w.includes(x.id)) }
  if (!its.length) throw new Error(`뽑을 항목이 없어요${game ? ` (게임: ${game})` : ''}. 바구니 안 게임: ${[...new Set(B.items.map(x => x && x.game))].join(', ')}`);
  if (o.list) { for (const x of its) console.log(`${x.id}\t${KIND[x.kind]}\t${x.name}\t${x.game || ''}\t${x.style || ''}`); return [] }
  const dir = path.resolve(o.out && o.out !== true ? o.out : 'workshop_out'); fs.mkdirSync(dir, { recursive: true });
  const man = await withPage(async page => {
    const out = [];
    for (const x of its) {
      try {
        const r = await page.evaluate(async x => {
          const f = await WORKSHOP.basket.file(x), u = f.data; let s = '';
          for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
          return { name: f.name, b64: btoa(s) };
        }, x);
        const f = path.join(dir, r.name); fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
        out.push({ id: x.id, kind: x.kind, name: x.name, game: x.game || game, style: x.style, file: f });
      } catch (e) { out.push({ id: x.id, kind: x.kind, name: x.name, game: x.game || game, error: e.message.split('\n')[0] }) }
    }
    return out;
  }, its.some(x => x.kind === 'hero'));
  const mf = path.join(dir, 'basket_manifest.json');
  fs.writeFileSync(mf, JSON.stringify({ tool: 'asset-workshop', game, sent: B.at, made: new Date().toISOString(), items: man }, null, 1));
  for (const m of man) console.error(m.error ? `  ✗ ${KIND[m.kind]} · ${m.name}: ${m.error}` : `  ${KIND[m.kind]} · ${m.name} → ${path.basename(m.file)}`);
  return [...man.filter(m => m.file).map(m => m.file), mf];
}

function single(web) {
  const t = localThree();
  if (!t) throw new Error('three.js 를 받지 못했어요 (registry.npmjs.org 접속 필요)');
  const src = fs.readFileSync(path.join(t, 'build', 'three.module.min.js'), 'utf8'), lic = fs.readFileSync(path.join(t, 'LICENSE'), 'utf8');
  if (/<\/script|<!--/i.test(src)) throw new Error('three.js 안에 HTML 에 넣을 수 없는 글자가 있어요');
  let s = fs.readFileSync(HTML, 'utf8');
  const sw = (a, b) => { if (!s.includes(a)) throw new Error('workshop.html 에서 찾지 못함: ' + a); s = s.replace(a, () => b) }; // 함수로 넘겨야 three.js 안의 $& 같은 글자가 치환 기호로 안 읽힌다
  s = s.replace(/<script type="importmap">[\s\S]*?<\/script>\n?/, '');
  sw("import('three')", 'import(window.__THREE__)');
  if (!web) s = s.replace(/<title>([^<]*)<\/title>/, '<title>$1 (오프라인)</title>');
  sw('<script type="module">', `<!-- three.js ${THREE_VER} 을 이 파일 안에 넣어 인터넷 없이 3D 를 그린다. 아래는 three.js 의 MIT 라이선스 전문.\n${lic.replace(/--/g, '- -')}\n-->\n<script type="text/plain" id="three-src">${src}</script>\n<script>window.__THREE__=URL.createObjectURL(new Blob([document.getElementById('three-src').textContent],{type:'text/javascript'}))</script>\n<script type="module">`);
  if (web) {
    sw('<link rel="preconnect"', `<link rel="manifest" href="manifest.webmanifest">\n<meta name="theme-color" content="#17132a">\n<link rel="icon" href="icon-192.png">\n<link rel="apple-touch-icon" href="icon-180.png">\n<meta name="apple-mobile-web-app-title" content="리소스 공방">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<link rel="preconnect"`);
    s = s.replace(/<\/body>\s*<\/html>\s*$/, () => `<script>if('serviceWorker' in navigator&&window.isSecureContext&&/^https?:$/.test(location.protocol)&&!window.claude)navigator.serviceWorker.register('sw.js').catch(()=>{})</script>\n</body>\n</html>\n`);
  }
  return s;
}
function offline(o) {
  const s = single(false), f = outPath(o, 'resource-workshop-offline.html');
  if (!/\.html$/i.test(f)) throw new Error('--out 은 폴더 또는 .html 파일');
  fs.writeFileSync(f, s); return [f];
}
// 앱 아이콘: 남보라 바탕의 금빛 등불 (가운데 80% 안에 들어가 둥글게 잘려도 보임)
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><radialGradient id="g" cx="50%" cy="52%" r="55%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#ffcf4a"/><stop offset="1" stop-color="#c8742a"/></radialGradient><radialGradient id="h" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffcf4a" stop-opacity=".42"/><stop offset="1" stop-color="#ffcf4a" stop-opacity="0"/></radialGradient></defs><rect width="512" height="512" fill="#17132a"/><circle cx="256" cy="262" r="220" fill="url(#h)"/><path d="M256 72v40" stroke="#ffcf4a" stroke-width="12" stroke-linecap="round"/><rect x="196" y="108" width="120" height="34" rx="10" fill="#8a2f2a"/><rect x="168" y="138" width="176" height="236" rx="80" fill="url(#g)"/><path d="M192 198h128M182 258h148M192 318h128" stroke="#c8742a" stroke-opacity=".55" stroke-width="6"/><rect x="196" y="370" width="120" height="34" rx="10" fill="#8a2f2a"/><path d="M238 404v34M256 404v46M274 404v34" stroke="#d94a3a" stroke-width="8" stroke-linecap="round"/></svg>`;
async function web(o) {
  const dir = path.resolve(o.out && o.out !== true ? o.out : 'workshop_web');
  if (/\.html$/i.test(dir)) throw new Error('--out 은 폴더');
  fs.mkdirSync(dir, { recursive: true });
  const s = single(true), ver = require('crypto').createHash('sha1').update(s).digest('hex').slice(0, 10);
  const w = (n, d) => { const f = path.join(dir, n); fs.writeFileSync(f, d); return f };
  const files = [w('index.html', s), w('.nojekyll', ''),
    w('manifest.webmanifest', JSON.stringify({ name: '게임 리소스 공방', short_name: '리소스 공방', description: '효과음·이펙트·UI·3D 캐릭터를 코드로 만드는 생성기', lang: 'ko', start_url: './', scope: './', display: 'standalone', background_color: '#17132a', theme_color: '#17132a',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }, null, 1)),
    w('sw.js', `/* 게임 리소스 공방 웹 판: 인터넷이 되면 늘 새 판을 받고(네트워크 먼저), 끊기면 마지막으로 받은 판을 연다. 다른 사이트(글꼴·참고 자료) 요청은 건드리지 않는다 */
const C='workshop-${ver}';
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(['./','manifest.webmanifest','icon-192.png'])).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(fetch(q).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(q,c))}return r}).catch(()=>caches.match(q,{ignoreSearch:true}).then(r=>r||(q.mode==='navigate'?caches.match('./'):Response.error()))))});
`)];
  const pw = loadPlaywright(), b = await pw.chromium.launch();
  try {
    for (const n of [512, 192, 180]) {
      const p = await b.newPage({ viewport: { width: n, height: n } });
      await p.setContent(`<html><body style="margin:0">${ICON.replace('<svg ', `<svg width="${n}" height="${n}" `)}</body></html>`);
      files.push(w(`icon-${n}.png`, await p.screenshot({ type: 'png' }))); await p.close();
    }
  } finally { await b.close() }
  return files;
}

async function list() {
  const E = engine();
  console.log('효과음 (sfx):'); for (const p of E.PRE) console.log(`  ${p.id.padEnd(9)} ${p.n}  [${p.cat}${p.loop ? ', 반복' : ''}]`);
  console.log('소리 사전 (sfx, 채팅에서 말로 부르는 것과 같음):'); console.log('  ' + E.DICT.map(d => `${d[0]}(${d[1]})`).join(' '));
  try {
    const v = await withPage(p => p.evaluate(() => ({ v: WORKSHOP.vfx.list(), u: WORKSHOP.ui.list() })));
    console.log('이펙트 (vfx):'); for (const t of v.v) console.log(`  ${t.id.padEnd(9)} ${t.name}${t.frames > 1 ? `  [${t.frames}프레임]` : ''}`);
    console.log('UI (ui):'); for (const u of v.u) console.log(`  ${u.id.padEnd(13)} ${u.name}  [${u.kind}, ${u.w}x${u.h}]`);
  } catch (e) { console.log('이펙트·UI: 목록을 보려면 Playwright 가 필요해요') }
  console.log('3D (hero): 2~3등신 사람형 (기본: 검사 E) — 자세 idle|walk|ready, 외형 ' + Object.keys(SKIN_EN).join('|') + ', 부품은 --look');
  console.log('스타일 (--style):'); for (const [k, d] of Object.entries(styles())) console.log(`  ${k.padEnd(9)} ${d.name}${d.note ? '  — ' + d.note : ''}`);
}

(async () => {
  const o = args(process.argv.slice(2)), c = o._[0];
  try {
    let files;
    if (c === 'list') return await list();
    else if (c === 'sfx') files = sfx(o);
    else if (c === 'vfx') files = await vfx(o);
    else if (c === 'ui') files = await ui(o);
    else if (c === 'offline') files = offline(o);
    else if (c === 'web') files = await web(o);
    else if (c === 'hero') files = await hero(o, false);
    else if (c === 'hero-sheet') files = await hero(o, true);
    else if (c === 'basket') files = await basket(o);
    else return console.log(HELP);
    for (const f of files) console.log(f);
  } catch (e) { console.error('오류: ' + e.message); process.exit(1) }
})();
