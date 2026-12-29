/* The whole show in the real program: its window, its serial port, and the real firmware on an emulated ARM chip.
   Linux only: needs QEMU, Xvfb (or a screen), WebKitWebDriver and tauri-driver.
     xvfb-run -s "-screen 0 1240x800x24" node tests/real.mjs [FIRMWARE.elf] [FOLDER FOR PICTURES] */
import { spawn } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..'), elf = process.argv[2] ?? join(here, '../keyway/firmware/keyway-emu.elf'), pictures = process.argv[3], old = /old/.test(elf);
const wait = ms => new Promise(r => setTimeout(r, ms)), all = [], home = mkdtempSync(join(tmpdir(), 'ofp-home-'));
const run = (what, args, o = {}) => { const p = spawn(what, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true, ...o }); all.push(p); return p; };
process.on('exit', () => all.forEach(p => { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* it has ended */ } }));
function chip() {
  const q = run('qemu-system-arm', ['-M', 'netduinoplus2', '-kernel', elf, '-display', 'none', '-monitor', 'none', '-serial', 'null', '-serial', 'pty']);
  return new Promise(done => { let s = ''; for (const o of [q.stdout, q.stderr]) o.on('data', d => { s += d; const m = s.match(/\/dev\/pts\/\d+/g); if (m) done([q, m.at(-1)]); }); });
}
const [qemu, port] = await chip();
run('tauri-driver', ['--native-driver', '/usr/bin/WebKitWebDriver'], { env: { ...process.env, HOME: home, XDG_DATA_HOME: join(home, 'data'), OFP_STUDIO_PORT: port, LIBGL_ALWAYS_SOFTWARE: '1', WEBKIT_DISABLE_COMPOSITING_MODE: '1' } });
await wait(1500);
const http = async (method, path, body) => { const r = await fetch(`http://127.0.0.1:4444${path}`, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' } }), j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j.value).slice(0, 400)); return j.value; };
const s = await http('POST', '/session', { capabilities: { alwaysMatch: { 'tauri:options': { application: join(here, 'src-tauri/target/release/ofp-studio') } } } }), at = `/session/${s.sessionId}`;
const js = (script, ...args) => http('POST', `${at}/execute/sync`, { script, args });
const until = async (script, what, ms = 25000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await js(`return !!(${script})`)) return; throw new Error(`waited too long for: ${what}. On the screen: ${await js('return document.body.innerText.slice(0, 600)')}`); };
const click = async sel => { await until(`document.querySelector(${JSON.stringify(sel)}) && !document.querySelector(${JSON.stringify(sel)}).disabled`, sel); await js(`document.querySelector(arguments[0]).click()`, sel); };
const words = sel => js(`return document.querySelector(arguments[0])?.innerText ?? ''`, sel);
const type = (sel, v) => js(`const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event('input', { bubbles: true }))`, sel, v);
const picture = async n => { if (pictures) { await wait(250); writeFileSync(join(pictures, `${n}.png`), Buffer.from(await http('GET', `${at}/screenshot`), 'base64')); } };
const idle = () => until('!S.busy', 'the end of the work');
const step = async (what, f) => { const t = Date.now(); await f(); console.log(`ok   ${what} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };
let fail = 0;
try {
  await step('the board is found by itself', async () => { await until('document.documentElement.dataset.ready && S.board && S.now === S.board', 'the board'); assert.match(await words('#side'), /Connected/); await picture('1-read'); });
  await step('it reads the card of the stick', async () => { assert.match(await words('h1'), /UD5-6000/); assert.equal(await js('return Card.profiles(S.now.card).length'), 2); });
  await step('how the formats store a profile', async () => { await click('[data-slot="0"]'); assert.match(await words('table.how'), /12,654 ps/); await picture('2-how'); await click('[data-do="up"]'); });
  await step('a new profile goes on the card', async () => {
    await click('[data-do="new"]'); await type('#f-name', 'HOCAM'); await type('#f-by', 'Mert Efe'); await js(`const e = document.querySelector('#f-source'); e.value = 'label'; e.dispatchEvent(new Event('input', { bubbles: true }))`); await picture('3-new');
    await click('[data-put]'); await until(`document.querySelector('.sheet h2')?.textContent === 'It’s on the card'`, 'the end of writing'); await picture('4-written');
    const steps = await words('.steps'); assert.match(steps, /Built by the board itself/); assert[old ? 'match' : 'doesNotMatch'](steps, /can’t store it yet/);
    await click('[data-cancel]'); await idle(); assert.match(await words('.list'), /HOCAM/); assert.equal(await js('return Card.look(S.now.card).state'), old ? 'empty' : 'right'); await picture('5-after');
  });
  await step('the old card is on the disk', async () => { const d = join(home, 'data/org.pactolus.ofp-studio/old-cards'), f = readdirSync(d); assert.equal(f.length, 1); assert.deepEqual(readFileSync(join(d, f[0])), readFileSync(join(here, '../keyway/cards/teamgroup-6000.spd'))); });
  if (!old) await step('OFP in the table', async () => { await click('[data-slot="1"]'); assert.match(await words('table.how'), /6000 MT\/s[^]*Mert Efe[^]*The box[^]*Fits/); await picture('6-ofp'); });
  await step('damage and repair, ten times', async () => {
    await click('[data-tab="health"]');
    for (let i = 0; i < 10; i++) {
      await click('[data-do="damage"]'); await until(`document.querySelector('.banner.bad') && !S.busy`, 'the damage'); if (!i) await picture('7-damaged');
      await click('[data-do="repair"]'); await until(`document.querySelector('.banner:not(.bad)') && !S.busy`, 'the repair'); assert.match(await words('.banner'), old ? /All four checksums/ : /all 320 bytes/);
    }
    await picture('8-repaired');
  });
  await step('the text goes on the card', async () => {
    await click('[data-tab="file"]'); await type('#text', (await js('return S.text')).replace('cl = 38', 'cl = 39')); assert.match(await words('#makes'), /Line \d+[^]*isn’t allowed/); await picture('9-mistake');
    await type('#text', (await js('return S.text')).replace('cl = 39', 'cl = 40')); await picture('10-text'); await click('[data-do="apply"]'); await until(`document.querySelector('.sheet h2')?.textContent === 'It’s on the card'`, 'the text on the card'); await click('[data-cancel]'); await idle();
    assert.equal(await js('return Card.profiles(S.now.card)[0].ticks[0]'), 40);
  });
  await step('a new card with one name', async () => {
    await click('[data-do="new"]'); await type('#f-name', 'CMPE 453'); await click('[data-place="new"]'); await click('[data-put]'); await until(`document.querySelector('.sheet h2')?.textContent === 'A new card is on the stick'`, 'the new card'); await click('[data-cancel]'); await idle();
    assert.match(await words('h1'), /KEYWAY-DEMO/); assert.match(await words('.list'), /CMPE 453/); await picture('11-newcard');
  });
  await step('back to the card from before', async () => { await click('[data-do="menu"]'); await click('[data-m="undo"]'); await click('[data-yes]'); await until(`document.querySelector('.sheet h2')?.textContent === 'It’s on the card'`, 'the old card'); await click('[data-cancel]'); await idle(); assert.match(await words('h1'), /UD5-6000/); });
  await step('without a board, the app goes on', async () => { qemu.kill('SIGKILL'); await until('!S.board && S.now === practice', 'the practice stick', 15000); await picture('12-gone'); });
} catch (e) { fail = 1; console.log('FAILED', e.message); await picture('failed').catch(() => {}); }
await http('DELETE', at).catch(() => {});
process.exit(fail);
