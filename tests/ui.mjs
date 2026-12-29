/* Plays the whole show in OFP Studio, and then everything that can go wrong. For Windows, Linux and macOS. It needs Node.js, and
   playwright-core (npm ci --prefix ../open-fast-profile/web).
     node tests/ui.mjs                    the pages in Chrome or Edge, with the practice stick
     node tests/ui.mjs --emu              the same, with the real firmware on the emulated chip (start tests/emu_server.py first)
     node tests/ui.mjs --app              the real Windows program. Start it like this, in PowerShell:
        $env:OFP_STUDIO_PORT="NONE"; $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222"; .\ofp-studio.exe
     --times 20      plays the show so many times          --pictures FOLDER   takes a picture of every screen
     --cards FOLDER  also opens every .spd and .bin file in this folder
   OFP_STUDIO_PORT="NONE" keeps the program away from a real board. */
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..'), web = join(here, '../open-fast-profile/web/'), arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] ?? true; };
const { chromium } = createRequire(web)('playwright-core'), app = !!arg('--app'), emu = !!arg('--emu'), times = +(arg('--times') ?? 3), pictures = arg('--pictures'), cards = arg('--cards'), tmp = mkdtempSync(join(tmpdir(), 'ofp-'));
if (pictures) mkdirSync(pictures, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
let browser, p, url, server;
if (app) { browser = await chromium.connectOverCDP(process.env.CDP ?? 'http://127.0.0.1:9222'); p = browser.contexts()[0].pages()[0]; }
else {
  if (emu) url = 'http://127.0.0.1:8930/#test-board';
  else { server = createServer((q, r) => { try { const f = q.url === '/' ? '/index.html' : q.url, d = readFileSync(join(here, 'ui', f)); r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); } }); await new Promise(ok => server.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${server.address().port}/`; }
  for (const channel of ['chrome', 'msedge']) try { browser = await chromium.launch({ channel }); break; } catch (e) { if (channel === 'msedge') throw e; }
  p = await browser.newPage({ viewport: { width: 1240, height: 800 } });
}
const errors = [];
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
const again = async () => { await (app || p.url() === url ? p.reload() : p.goto(url)); await p.waitForSelector('html[data-ready]'); if (emu) await p.waitForFunction(() => S.board && S.now === S.board); };
const shot = async n => { if (pictures) { await p.waitForTimeout(350); await p.screenshot({ path: join(pictures, `${n}.png`) }); } };
const state = () => p.evaluate(() => Card.look(S.now.card).state), toast = () => p.textContent('#toast');
const finish = async () => { await p.click('[data-cancel]:not([disabled])', { timeout: 30000 }); await p.waitForFunction(() => !S.busy && !document.querySelector('.sheet')); };
const file = (n, d) => { const f = join(tmp, n); writeFileSync(f, d); return f; }, pick = async f => { await p.setInputFiles('#pick', f); await p.waitForTimeout(150); };
/** A board without a cable, in every kind of test: the practice stick answers for it. The page looks for no other one until it's loaded again.
    `odd` can answer in its place, or throw. */
const board = () => p.evaluate(async () => { if (!window.alone) { while (looking) await new Promise(ok => setTimeout(ok, 10)); looking = window.alone = true; } const b = new Device.Board(Object.assign(new Device.Practice(practice.link.first), { kind: 'board' })); await b.open(); S.board = b; go(b); });
const odd = f => p.evaluate(s => { const l = S.board.link, ask = Object.getPrototypeOf(l).ask.bind(l), odd = eval(s); let n = 0; l.ask = async line => await odd(line, () => ask(line), () => ++n, l) ?? ask(line); }, `(${f})`);
const asBoard = () => p.evaluate(() => S.now === S.board && Device.same(S.now.card, S.board.link.stick)), quiet = () => p.waitForFunction(() => !S.busy, null, { timeout: 30000 });
const make = async n => { await p.click('[data-tab="profiles"]'); await p.click('[data-do="new"]'); await p.fill('#f-name', n); await p.click('[data-start="1"]'); await p.click('[data-place="new"]'); await p.click('[data-put]'); };
const step = async (what, f) => { const t = Date.now(); await f(); console.log(`ok   ${what} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };

/** Read, make, compare, damage, repair: exactly the clicks of the talk. */
async function show(i) {
  const n = i ? `HOCAM ${i}` : 'HOCAM', sure = i === 0;
  await p.click('[data-tab="profiles"]'); assert.ok(await p.$$eval('[data-slot]', e => e.length)); if (sure) await shot('1-read');
  await p.click('[data-do="new"]'); await p.fill('#f-name', n); await p.click('[data-start="1"]'); await p.fill('#f-by', 'Mert Efe'); await p.selectOption('#f-source', 'card'); await p.click('[data-place="new"]'); if (sure) await shot('2-new');
  await p.click('[data-put]'); await p.waitForSelector('[data-cancel]:not([disabled])', { timeout: 30000 }); if (sure) await shot('2-written'); assert.equal(await p.textContent('.sheet h2'), 'A new card is on the stick'); await finish();
  assert.equal(await p.textContent('h1'), 'KEYWAY-DEMO'); assert.equal(await state(), 'right');
  await p.click('[data-slot="0"]'); const t = await p.innerText('table.how'); for (const w of ['12,654 ps', '6000 MT/s', 'Mert Efe', 'Another card', 'Fits']) assert.ok(t.includes(w), w); if (sure) await shot('3-compare');
  await p.click('[data-tab="health"]'); await p.click('[data-do="damage"]'); await p.waitForSelector('.banner.bad'); assert.match(await p.textContent('.banner'), /5 bytes are wrong, in EXPO/); if (sure) await shot('4-damage');
  await p.click('[data-do="repair"]'); await p.waitForFunction(() => !S.busy && !document.querySelector('.banner.bad')); assert.match(await p.textContent('.banner'), /all 320 bytes of XMP and EXPO are the old ones/); if (sure) await shot('5-repair');
}
let fail = 0, kept;
try {
  await step('it starts', async () => { if (app) { await p.waitForSelector('html[data-ready]'); kept = await p.evaluate(() => JSON.stringify(localStorage)); await p.evaluate(() => localStorage.clear()); } await again(); });
  await step(`the show, ${times} times`, async () => { for (let i = 0; i < times; i++) await show(i); });
  await step('back to the card from before', async () => { await p.click('[data-do="menu"]'); await p.click('[data-m="undo"]'); await p.click('[data-yes]'); await finish(); });
  await step('the text, with a mistake and without', async () => {
    await p.click('[data-tab="file"]'); const t = await p.inputValue('#text'), cl = t.match(/^cl = (\d+)/m)[1], other = +cl + 2;
    await p.fill('#text', t.replace(/^cl = \d+/m, `cl = ${+cl + 1}`)); assert.match(await p.innerText('#makes'), /Line \d+/); await shot('6-mistake');
    await p.fill('#text', t.replace(/^cl = \d+/m, `cl = ${other}`)); await shot('6-text'); await p.click('[data-do="apply"]'); await finish(); assert.equal(await p.evaluate(() => Card.profiles(S.now.card)[0].ticks[0]), other);
  });
  await step('wrong files', async () => { await pick(file('short.bin', Buffer.alloc(512))); assert.match(await toast(), /1,024/); await pick(file('empty.bin', Buffer.alloc(1024))); assert.match(await toast(), /isn’t the card of a DDR5/); await pick(file('no.ofp.toml', 'ofp = "9"\n')); assert.match(await toast(), /ofp = "0\.1"/); });
  await step('a profile from a friend', async () => {
    await pick(file('one.ofp.toml', 'ofp = "0.1"\n[[profile]]\nname = "<img src=x>"\nspeed = 6400\ncl = 40\ntrcd = 40\ntrp = 40\ntras = 84\nvdd_mv = 1350\n[evidence]\nkind = "measured"\nby = "Ayse Isik"\n'));
    assert.equal(await p.inputValue('#f-name'), '<img src=x>'); assert.equal(await p.inputValue('#f-source'), 'measured'); await p.click('[data-put]'); await finish(); assert.equal(await p.$$eval('#main img, #side img', e => e.length), 0); assert.equal(await p.evaluate(() => Card.look(S.now.card).profile.by), 'Ayse Isik');
  });
  await step('my profiles stay after a restart', async () => { await p.keyboard.press('Control+n'); await p.fill('#f-name', 'ŞENSOY ığüöç'); await p.click('[data-start="2"]'); await p.click('[data-keep]'); await again(); assert.match(await p.textContent('#side'), /ŞENSOY/); await p.click('[data-use="0"]'); assert.equal(await p.textContent('#o-speed'), '8000 MT/s'); await p.keyboard.press('Escape'); });
  await step('the alarm for a high voltage stays', async () => { await p.evaluate(() => Host.hear('~high 2600')); assert.match(await p.textContent('.sheet'), /2\.60 V/); await shot('7-alarm'); await p.keyboard.press('Escape'); assert.ok(await p.$('.alarm')); await again(); assert.ok(await p.$('.alarm')); await p.click('[data-yes]'); assert.equal(await p.$('.alarm'), null); });
  await step('only its own button closes the alarm', async () => {
    const stays = async when => assert.equal(await p.evaluate(() => document.querySelector('.alarm h2')?.textContent), 'Switch the 1.8 V off now', when), hear = l => p.evaluate(l => Host.hear(l), l);
    await board(); await hear('~high 2600'); await hear('gone'); await stays('the cable is out'); await board(); await stays('the board is back'); await p.click('.alarm [data-yes]'); assert.ok(!await p.$('.alarm'));
    await odd((line, ask, n) => { if (line.startsWith('poke 96') && n() === 1) Host.hear('~high 2600'); }); await make('HOCAM'); await p.waitForFunction(() => S.alarm); await quiet(); await stays('the end of a job'); await p.click('.alarm [data-yes]'); await finish(); assert.equal(await state(), 'right');
    await odd((line, ask, n) => { if (line.startsWith('poke')) { if (n() === 3) Host.hear('~high 2600'); else if (S.alarm) throw 'it is silent'; } }); await p.click('[data-tab="health"]'); await p.click('[data-do="damage"]'); await p.waitForFunction(() => S.alarm); await quiet(); await stays('the error of a job'); await p.click('.alarm [data-yes]'); await again();
  });
  await step('the black button', async () => {
    await board(); const first = await p.textContent('h1'); await make('HOCAM'); await finish(); assert.equal(await p.textContent('h1'), 'KEYWAY-DEMO');
    await p.evaluate(() => { S.board.link.stick = S.board.link.first.slice(); return Host.hear('{"r":"boot"}'); }); assert.ok(await asBoard(), 'the page shows the card from before'); assert.equal(await p.textContent('h1'), first);
    await make('HOCAM'); await finish(); await odd((line, ask, n, l) => { if (line.startsWith('poke') && n() === 3) { l.stick = l.first.slice(); Host.hear('{"r":"boot"}'); throw 'it was just switched on again'; } });
    await p.click('[data-tab="health"]'); await p.click('[data-do="damage"]'); await quiet(); assert.ok(await asBoard(), 'in the middle of Damage'); assert.ok(!await p.$('.banner.bad')); await again();
  });
  await step('an error in the middle of a job', async () => {
    const damage = async f => { await board(); await odd(f); await p.click('[data-tab="health"]'); await p.click('[data-do="damage"]'); await quiet(); };
    await damage((line, ask, n) => line.startsWith('poke') && n() === 3 ? { r: 'err', m: 'rubbish' } : null); assert.match(await toast(), /rubbish/); assert.ok(await asBoard()); assert.match(await p.textContent('.banner'), /^2 bytes are wrong, in EXPO/); await again();
    await damage(async (line, ask, n) => line === 'dump 8' && n() === 1 ? { r: 'dump', hex: (await ask()).hex.slice(0, 1600) } : null); assert.ok(await asBoard(), 'half a card'); assert.match(await p.textContent('.banner'), /^5 bytes are wrong/);
    await odd(async (line, ask, n, l) => { if (line === 'heal') { l.late = await ask(); throw 'it is silent'; } if (l.late) { const a = l.late; l.late = null; return a; } }); await p.click('[data-do="repair"]'); await quiet(); assert.ok(await asBoard(), 'an answer that came too late'); assert.ok(!await p.$('.banner.bad')); await again();
  });
  await step('who made it, after a change', async () => {
    const today = await p.evaluate(() => { memory.set('by', 'Mert Efe'); return today(); }), who = async () => p.evaluate(() => { const { state, profile: n } = Card.look(S.now.card); return [state, n?.by, n?.date, n?.source].join('|'); });
    const open = f => p.evaluate(s => { const c = eval(s)(Card.put(practice.link.first, { ...Card.profile(practice.link.first, 0), by: 'Ayse Isik', date: '2026-01-05', source: 'measured' }).card); go(new Device.File('a.bin', c)); }, `(${f})`), text = async (a, b) => { await p.click('[data-tab="file"]'); await p.fill('#text', (await p.inputValue('#text')).replace(a, b)); await p.click('[data-do="apply"]'); await finish(); };
    await open(c => c); assert.equal(await who(), 'right|Ayse Isik|2026-01-05|measured');
    await text(/speed = 5600/, 'speed = 5200'); assert.equal(await who(), 'right|Ayse Isik|2026-01-05|measured', 'only profile 2 changed');
    await text(/vdd_mv = 1250/, 'vdd_mv = 1300'); assert.equal(await who(), `right|Mert Efe|${today}|`, 'another voltage');
    await open(c => { const x = Card.write(Card.drop(c), Card.file({ ...Card.profile(c, 0), vdd: 1400, vddq: 1400 })).card; x.set(c.subarray(960, 992), 960); return x; }); assert.equal(await who(), 'changed|Ayse Isik|2026-01-05|measured');
    await p.click('[data-tab="health"]'); await p.click('.banner [data-do="stamp"]'); await finish(); assert.equal(await who(), `right|Mert Efe|${today}|`, 'Seal it again');
    await open(c => Card.drop(c)); await p.click('[data-slot="0"]'); await p.click('[data-do="stamp"]'); await finish(); assert.equal(await who(), 'right|||', 'Add the OFP copy'); await again();
  });
  await step('a file or a card with a VDDQ of its own', async () => {
    const f = 'ofp = "0.1"\n[[profile]]\nname = "FRIEND"\nspeed = 6000\ncl = 38\ntrcd = 38\ntrp = 38\ntras = 78\nvdd_mv = 1400\nvddq_mv = 1100\n';
    await pick(file('two-voltages.ofp.toml', f)); assert.ok(!await p.$('#f-name'), 'the sheet can’t hold this file'); assert.match(await p.inputValue('#text'), /vddq_mv = 1100/); await p.click('[data-do="apply"]'); await finish();
    assert.deepEqual(await p.evaluate(() => Card.profiles(S.now.card).map(x => [x.vdd, x.vddq])), [[1400, 1100]]); assert.match(await p.textContent('.profile'), /1\.40 V/);
    await p.evaluate(t => go(new Device.File('b.bin', Card.write(practice.link.first, t).card)), f.replace('1400', '1200').replace('1100', '1500')); assert.match(await p.textContent('.stage'), /1\.50 V/); assert.match(await p.textContent('.profile'), /1\.50 V/);
    await p.click('[data-slot="0"]'); assert.match(await p.innerText('table.how'), /1\.20 V, VDDQ 1\.50 V/); await again();
  });
  if (cards) await step('every card in the folder', async () => {
    for (const f of readdirSync(cards).filter(f => /\.(spd|bin)$/i.test(f))) {
      await pick(join(cards, f)); await p.click('[data-tab="profiles"]'); if (!await p.$('[data-slot]')) { console.log(`     ${f}: no fast profile`); continue; }
      await p.click('[data-slot]'); if (await p.$('[data-do="stamp"]')) { await p.click('[data-do="stamp"]'); await finish(); } assert.equal(await state(), 'right', f);
      await p.click('[data-tab="health"]'); if (await p.$('[data-do="damage"]')) { await p.click('[data-do="damage"]'); await p.waitForSelector('.banner.bad'); await p.click('[data-do="repair"]'); await p.waitForFunction(() => !S.busy && !document.querySelector('.banner.bad')); }
      console.log(`     ${f}: ${(await p.innerText('.banner b'))}`);
    }
  });
  if (!app) await step('window sizes, light and dark', async () => {
    for (const look of ['light', 'dark']) { await p.evaluate(l => { document.documentElement.dataset.look = l; }, look); for (const [w, h] of [[1000, 620], [1280, 640], [1536, 740], [1920, 1000]]) { await p.setViewportSize({ width: w, height: h }); for (const t of ['profiles', 'health', 'file']) { await p.click(`[data-tab="${t}"]`); await shot(`8-${look}-${w}-${t}`); } await p.click('[data-do="new"]'); await shot(`8-${look}-${w}-new`); assert.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]), [0, 0]); await p.keyboard.press('Escape'); } }
  });
  assert.deepEqual(errors, [], 'errors on the page');
} catch (e) { fail = 1; console.log('FAILED', e.stack.slice(0, 900)); await shot('failed').catch(() => {}); }
if (app && kept) { await p.evaluate(k => { localStorage.clear(); for (const [n, v] of Object.entries(JSON.parse(k))) localStorage.setItem(n, v); }, kept).catch(() => {}); await p.reload().catch(() => {}); }
console.log(fail ? 'FAILED' : 'everything is ok');
await (app ? Promise.resolve() : browser.close()); server?.close(); process.exit(fail);
