/* OFP Studio: the screens. card.js knows the bytes, device.js knows where the card is. */
'use strict';
const $ = s => document.querySelector(s), esc = Stick.esc, layer = $('#layer'), siren = $('#alarm');
const svg = (d, fill) => `<svg viewBox="0 0 20 20" fill="${fill ? 'currentColor' : 'none'}" ${fill ? '' : 'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${d}</svg>`;
const ICON = {
  stick: svg('<path d="M2.5 5.5h15v3a1.2 1.2 0 0 0 0 2.4v3.6h-15v-3.6a1.2 1.2 0 0 0 0-2.4z"/><path d="M5.6 8.2h2.2v3H5.6zM10.6 8.2h3.8v3h-3.8zM5 14.5v2M8.3 14.5v2M11.7 14.5v2M15 14.5v2"/>'),
  file: svg('<path d="M5 2.8h6.2L15 6.6v10.6H5zM11 3v3.8h3.8"/>'), plus: svg('<path d="M10 4v12M4 10h12"/>'), person: svg('<circle cx="10" cy="7" r="3.2"/><path d="M3.8 16.8c.6-3 3-4.6 6.2-4.6s5.600 1.600 6.200 4.600"/>'),
  open: svg('<path d="M2.8 15.800V5.200h4.700l1.600 1.900h8.100v8.700z"/>'), next: svg('<path d="m7.500 4.500 5.500 5.500-5.500 5.500"/>'), back: svg('<path d="M12.500 4.500 7 10l5.500 5.500"/>'), shut: svg('<path d="m5 5 10 10M15 5 5 15"/>'),
  more: svg('<circle cx="4.500" cy="10" r="1.500"/><circle cx="10" cy="10" r="1.500"/><circle cx="15.500" cy="10" r="1.500"/>', 1),
  ok: svg('<circle cx="10" cy="10" r="8"/><path d="m6.500 10.300 2.400 2.400 4.700-5.200"/>'), bad: svg('<circle cx="10" cy="10" r="8"/><path d="M10 5.800v5M10 13.900v.1"/>'), done: svg('<circle cx="10" cy="10" r="8" fill="currentColor" stroke="none"/><path d="m6.500 10.300 2.400 2.400 4.700-5.200" stroke="var(--sheet)"/>'),
  seal: svg('<path d="M10 2.500l2 1.600 2.500-.1.700 2.400 2.100 1.500L16.500 10l.8 2.100-2.100 1.500-.7 2.400-2.500-.1-2 1.600-2-1.600-2.500.1-.7-2.400-2.100-1.500.8-2.100-.8-2.100 2.100-1.500.7-2.400 2.500.1z"/><path d="m7.300 10.200 1.900 1.900 3.500-3.800"/>'),
};
const FORMATS = { xmp: 'XMP', expo: 'EXPO', ofp: 'OFP' };
const SOURCES = { measured: 'I tested it', label: 'Printed on the box', report: 'A maker’s report', card: 'Another card', '': 'Not stated' };
/* Speeds that real sticks use. The timings and voltages come from copies of real cards. */
const STARTS = [
  { label: '5600, CL 40', speed: 5600, ticks: [40, 40, 40, 84], vdd: 1200, from: 'a TEAMGROUP 6000 kit, its second profile' },
  { label: '6000, CL 38', speed: 6000, ticks: [38, 38, 38, 78], vdd: 1250, from: 'a TEAMGROUP 6000 kit' },
  { label: '8000, CL 38', speed: 8000, ticks: [38, 48, 48, 84], vdd: 1450, from: 'a DDR5-8000 kit' },
];
const TICKS = ['CL', 'tRCD', 'tRP', 'tRAS'], comma = n => n.toLocaleString('en-US'), volts = mv => (mv / 1000).toFixed(2), today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const day = d => d ? new Date(`${d}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
/** The highest voltage that a profile asks for, in XMP or EXPO. A person must see this one first. */
const highest = p => Math.max(...[p.xmp, p.expo].flatMap(q => q ? [q.vdd.v, q.vddq.v] : []));
/** The voltages of one format. VDDQ and VPP stand there only if they aren't the usual ones: the same as VDD, and 1.80 V. */
const power = q => `${volts(q.vdd.v)} V${q.vddq.v === q.vdd.v ? '' : `, VDDQ ${volts(q.vddq.v)} V`}${q.vpp.v === 1800 ? '' : `, VPP ${volts(q.vpp.v)} V`}`;
const name = p => p.name || `Profile ${p.slot + 1}`;

/* ---- small things that this computer remembers: profiles, the name, the look ---- */
const memory = {
  get(key, or) { try { return JSON.parse(localStorage.getItem(`ofp.${key}`)) ?? or; } catch { return or; } },
  set(key, v) { try { localStorage.setItem(`ofp.${key}`, JSON.stringify(v)); } catch { /* a page without storage */ } },
};

const S = { tab: 'profiles', slot: null, now: null, board: null, files: [], mine: memory.get('mine', []), busy: false, text: null, textFor: null, result: null, undo: null, alarm: memory.get('alarm', 0) };
const practice = new Device.Board(new Device.Practice(Uint8Array.from(atob(START_CARD), c => c.charCodeAt(0))));
const fine = () => Card.check(S.now.card).every(Boolean);

/* ---- the parts of the chip: each one lights up while the board uses it ---- */
/* The number is the week of our course. The board names the weeks whose parts are real, in `hello`. The small
   screen has no word of its own there; it is on the board together with the lights (3). */
const PARTS = [['USART', 5, 'Talks to this computer'], ['Interrupts', 8, 'Catch every byte that comes in'], ['SPI', 6, 'Reads and writes the F-RAM'], ['Cortex-M4', 11, 'Calculates the checksums, and runs everything'],
  ['ADC', 7, 'Watches the 1.8 V of the F-RAM'], ['PWM', 10, 'Drives the four lights'], ['I2C', 3, 'Draws the small screen'], ['Button', 4, 'Damages and repairs the card without a computer']];
const lit = {};
function light(...ids) { for (const id of ids) { const e = document.getElementById(`part-${id}`); if (!e || e.classList.contains('idle')) continue; lit[id] = Date.now(); e.style.animationDelay = '0s'; e.classList.remove('lit'); void e.offsetWidth; e.classList.add('lit'); } }
function atWork(line, work) {
  light('USART', 'Interrupts', ...(/^~fram [rw]/m.test(work) ? ['SPI'] : []), ...(/^~crc/m.test(work) || /^(heal|write|make|read)\b/.test(line) ? ['Cortex-M4'] : []), ...(/^~light/m.test(work) ? ['PWM'] : []), ...(line === 'hello' ? ['ADC'] : []), ...(/^(check|heal|write|make|plug)\b/.test(line) ? ['I2C'] : []));
}

/* ---- the screens ---- */
/** What the board says about its F-RAM. Without it, the cards stand in ordinary memory and are gone without power. */
const wire = i => i.typed && /^(0{8}|F{8})$/.test(i.fram) ? 'F-RAM is silent: check its wires' : i.typed && i.mv ? `Connected, F-RAM ${volts(i.mv)} V` : 'Connected, without the F-RAM';
function drawSide() {
  const item = (id, icon, title, sub, o = {}) => `<button class="item" data-go="${esc(id)}" ${S.now?.id === id ? 'aria-current="true"' : ''} ${o.off ? 'disabled' : ''}>${icon}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span>${o.dot ? '<i></i>' : ''}</button>`;
  const shut = (what, i, label) => `<button class="shut" data-${what}="${i}" aria-label="${esc(label)}">${ICON.shut}</button>`;
  const b = S.board;
  $('#side').innerHTML = `
    <section><h2>Sticks</h2>
      ${item('board', ICON.stick, 'Keyway board', b ? wire(b.info) : 'Plug it in to use it', { off: !b, dot: !!b })}
      ${item('practice', ICON.stick, 'Practice stick', 'Try everything here')}</section>
    ${b ? `<section><h2>Working on the board</h2><div class="parts">${PARTS.map(([id, week, words]) => `<span id="part-${id}" class="${b.info.real?.includes(week) ? '' : 'idle'} ${Date.now() - (lit[id] ?? 0) < 1100 ? 'lit' : ''}" style="animation-delay:-${Date.now() - (lit[id] ?? 0)}ms" title="${words}">${id}</span>`).join('')}</div></section>` : ''}
    ${S.files.length ? `<section><h2>Files</h2>${S.files.map((f, i) => `<div class="row-item">${item(f.id, ICON.file, f.name, f.dirty ? 'Changed, not saved yet' : Card.about(f.card).part || 'Card')}${shut('shut', i, `Close ${f.name}`)}</div>`).join('')}</section>` : ''}
    <section><h2>My profiles</h2>
      ${S.mine.length ? S.mine.map((p, i) => `<div class="row-item"><button class="item" data-use="${i}">${ICON.person}<span><b>${esc(p.name)}</b><small>${p.speed} MT/s, CL ${p.ticks[0]}</small></span></button>${shut('forget', i, `Remove ${p.name}`)}</div>`).join('') : '<p>Profiles that you save appear here, ready for the next stick.</p>'}</section>
    <footer><button class="item" data-do="open">${ICON.open}<span><b>Open a file</b><small>A card or a profile</small></span></button></footer>`;
}
function state() {
  const good = fine(), n = Card.look(S.now.card);
  if (!good || Card.read(S.now.card).code === 1) return ['bad', 'Damaged', ICON.bad]; // 1: also the checksum of the public half
  if (n.state === 'changed') return ['warn', 'Changed after sealing', ICON.bad];
  if (n.state === 'damaged' || n.state === 'contradicts') return ['warn', 'OFP profile damaged', ICON.bad];
  return ['', n.state === 'right' ? 'Healthy and sealed' : 'Healthy', n.state === 'right' ? ICON.seal : ICON.ok];
}
/** For a card without a profile that the app can show: why, or null if it really has none (9). */
const unknown = card => { const r = Card.read(card); return r.code && r.code !== 9 ? r.error : null; };
function stage() {
  const card = S.now.card, good = fine(), base = !good && S.now.healthy ? S.now.healthy : card, all = Card.profiles(base), a = Card.about(card), n = Card.look(base);
  const p = all.find(x => x.slot === S.slot) ?? all.find(x => x.note?.state === 'right') ?? all[0];
  const by = n.state === 'right' && p && n.profile.slot === p.slot && n.profile.by ? `Made by ${n.profile.by}${n.profile.date ? `, ${day(n.profile.date)}` : ''}` : [a.maker, a.part].filter(Boolean).join('  ');
  return `<div class="stage" id="stage">${Stick.draw(p ? { name: name(p), line: `DDR5-${p.speed}   CL${p.ticks.join('-')}   ${volts(highest(p))} V`, small: by, state: good ? '' : 'hurt', words: `A RAM stick. Its label says ${name(p)}, DDR5-${p.speed}` }
    : { name: `DDR5-${a.rate}`, line: unknown(base) ? 'No profile that can be shown' : 'No fast profile yet', small: by, state: good ? '' : 'hurt', words: 'A RAM stick without a fast profile that can be shown' })}</div>`;
}
const tags = p => `<span class="tags">${p.xmp ? '<span class="tag xmp">XMP</span>' : ''}${p.expo ? '<span class="tag expo">EXPO</span>' : ''}${p.note && p.note.state !== 'damaged' ? `<span class="tag ofp">OFP</span>` : ''}</span>`;
function head() {
  const a = Card.about(S.now.card), [cls, words, icon] = state();
  return `<div class="head"><div><h1>${esc(a.part || S.now.title)}</h1><p>${[a.maker, a.gb ? `${a.gb} GB` : '', a.rate ? `basic speed DDR5-${a.rate}` : ''].filter(Boolean).map(esc).join(', ')}</p></div><div class="state ${cls}">${icon}${words}</div></div>`;
}
function profilesView() {
  const all = Card.profiles(S.now.card), why = unknown(S.now.card);
  if (!all.length) return `<div class="list"><div class="empty">${why ? `<b>No profile that this app can show</b>${why}.` : `<b>No fast profile on this card yet</b>With this card, the stick runs at the basic speed of DDR5-${Card.about(S.now.card).rate}.`}<br><button class="btn go" data-do="new">New profile</button></div></div>`;
  const sealed = all.some(p => p.note?.state === 'right');
  return `<div class="list">${all.map(p => `<button class="profile" data-slot="${p.slot}"><span><b>${esc(name(p))}</b><span class="quiet">${p.ticks.join('-')}, ${volts(highest(p))} V</span></span>${tags(p)}<span class="speed num">${p.speed} <small>MT/s</small></span>${ICON.next}</button>`).join('')}</div>
    <p class="note">${sealed ? 'A PC uses the XMP or EXPO copy. The OFP copy is for people: it says who made the profile and where its numbers come from. Its seal finds accidental changes.' : 'Choose a profile to see how XMP and EXPO store it. A new profile also gets an OFP copy, which people can read.'}</p>`;
}
function howView() {
  const card = S.now.card, p = Card.profile(card, S.slot);
  if (!p) { S.slot = null; return head() + profilesView(); }
  const { xmp, expo } = p, n = p.note?.profile && p.note.state !== 'damaged' ? p.note.profile : null, hx = (at, len) => Array.from(card.subarray(at, at + len), Device.hex).join(' ');
  const none = (cls, words = 'No place for it') => `<td class="none ${cls}">${words}</td>`;
  const cell = (cls, main, at, len, more) => `<td class="${cls}"><b>${main}</b><span class="mono">${hx(at, len)}${more ? ' …' : ''}</span></td>`;
  const X = (v, ...a) => xmp ? cell('', v(xmp), ...a) : none('', 'Not on this card'), E = (v, ...a) => expo ? cell('', v(expo), ...a) : none('', 'Not on this card'), O = (v, ...a) => n ? cell('ofp-col', v(n), ...a) : '';
  const O0 = words => n ? none('ofp-col', words) : '';
  let first = true;
  const offer = () => { if (n || !first) return ''; first = false; return `<td class="ofp-col offer" rowspan="8"><b>No OFP copy yet</b>It adds the speed as people say it, and a seal. Who made the profile stays “Not stated”.<br><button class="btn go" data-do="stamp">Add the OFP copy</button></td>`; };
  const row = (title, words, x, e, o) => `<tr><th scope="row">${title}<small class="quiet" style="display:block;font-weight:450;font-size:.84rem">${words}</small></th>${x}${e}${o}${offer()}</tr>`;
  const three = q => q.times.slice(1).map(t => t.v).join(', ') + ' ps';
  return `<button class="back" data-do="up">${ICON.back}All profiles</button>
    <div class="head"><div><h1>${esc(name(p))}</h1><p>The same profile in every format on this card, with its real bytes</p></div></div>
    <table class="how"><colgroup><col class="what"><col><col><col></colgroup><thead><tr><th></th><th>XMP<small>Intel, for the PC</small></th><th>EXPO<small>AMD, for the PC</small></th><th class="ofp-col">OFP<small>Open, for people</small></th></tr></thead><tbody>
    ${row('Speed', 'Million transfers a second, 2 per tick', X(q => `${q.tick.v} ps for a tick`, xmp?.tick.at, 2), E(q => `${q.tick.v} ps for a tick`, expo?.tick.at, 2), O(q => `${q.speed} MT/s`, 964, 2))}
    ${row('CL', 'Ticks to the first data, if the row is open', X(q => `${comma(q.times[0].v)} ps`, xmp?.times[0].at, 2), E(q => `${comma(q.times[0].v)} ps`, expo?.times[0].at, 2), O(q => q.ticks[0], 966, 1))}
    ${row('tRCD, tRP, tRAS', 'To open a row, close it, keep it open', X(three, xmp?.times[1].at, 6), E(three, expo?.times[1].at, 6), O(q => q.ticks.slice(1).join(', '), 967, 3))}
    ${row('Voltage', 'Ordinary DDR5 uses 1.10 V', X(power, xmp?.vdd.at, 1), E(power, expo?.vdd.at, 1), O(q => `${volts(q.vdd)} V${q.vddq === q.vdd ? '' : `, VDDQ ${volts(q.vddq)} V`}`, 970, 1))}
    ${row('Name', 'What its maker calls it', xmp && !xmp.name.v ? none('', 'Empty') : X(q => esc(q.name.v), xmp?.name.at, 5, 1), none(''), O0('Uses the one in XMP'))}
    ${row('Made by', 'And on which day', none(''), none(''), n?.by || n?.date ? O(q => esc([q.by, q.date && new Date(`${q.date}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(', ')), 972, 6, 1) : O0('Not stated'))}
    ${row('Numbers from', 'How far you can trust them', none(''), none(''), n?.source ? O(q => ({ label: 'The box', report: 'A maker’s report', card: 'Another card', measured: 'A test' })[q.source], 963, 1) : O0('Not stated'))}
    ${row('Seal', 'Finds accidental changes in XMP and EXPO', none('', 'Only its own checksum'), none('', 'Only its own checksum'), O(() => p.note.state === 'right' ? 'Fits' : 'Broken', 986, 4))}
    </tbody></table>
    <p class="note">XMP and EXPO keep times in picoseconds, for the computer, and we found no official public description of their bytes. Every byte of OFP is explained in public.</p>
    <div style="display:flex;gap:.6rem;margin-top:1rem;flex-wrap:wrap"><button class="btn" data-do="edit">Use as a start for a new one</button><button class="btn" data-do="share">Save as a text file</button><button class="btn" data-do="mine">Add to my profiles</button></div>`;
}
function healthView() {
  const card = S.now.card, ok = Card.check(card), n = Card.look(card), was = S.now.healthy, hurt = at => was && was !== card && was[at] !== card[at] ? 'hurt' : '';
  const all = ok.every(Boolean), r = S.result, blocks = ['the XMP names', 'XMP profile 1', 'XMP profile 2', 'EXPO'].filter((_, i) => !ok[i]).join(' and ');
  const count = was && !all ? card.subarray(640, 960).reduce((n, b, i) => n + (b !== was[640 + i]), 0) : 0, wrongs = count ? `${count} ${count === 1 ? 'byte is' : 'bytes are'} wrong, in ${blocks}` : `Damaged: ${blocks}`;
  const cells = (from, to, color) => { let s = ''; for (let at = from; at < to; at++) s += `<i class="${card[at] ? 'on' : ''} ${hurt(at)}" title="Byte ${at}: ${Device.hex(card[at])}"></i>`; return `<div class="cells" style="--c:var(${color})">${s}</div>`; };
  const used = [true, !!Card.stored(was ?? card, 'xmp', 0), !!Card.stored(was ?? card, 'xmp', 1), !!(Card.stored(was ?? card, 'expo', 0) || Card.stored(was ?? card, 'expo', 1))];
  used[0] = used[1] || used[2];
  const twins = Card.stored(card, 'xmp', 0) && Card.stored(card, 'expo', 0);
  const say = (good, use) => !good ? '<span class="ok bad">Damaged</span>' : use ? '<span class="ok">Healthy</span>' : '<span class="ok off">Not used</span>';
  const own = { empty: '<span class="ok off">Not used</span>', taken: '<span class="ok off">Not ours</span>', damaged: '<span class="ok bad">Damaged</span>', changed: '<span class="ok warn">Seal broken</span>', contradicts: '<span class="ok bad">Contradicts</span>', right: '<span class="ok">Seal fits</span>' }[n.state];
  const banner = !all ? `<div class="banner bad"><div><b>${wrongs}</b>${r?.left ? 'There is no healthy twin to copy from. The menu can restore the card from before.' : 'XMP and EXPO hold the same numbers, so one can bring the other back.'}</div><button class="btn go" data-do="repair" ${r?.left ? 'disabled' : ''}>Repair</button></div>`
    : n.state === 'changed' ? `<div class="banner warn"><div><b>The seal is broken</b>${r?.healed ? r.namesLost ? 'The numbers are back, but only XMP had the names, so they are new. A new seal says that you agree.' : 'All checksums fit again. But on this card, XMP and EXPO weren’t exactly the same, so the repaired block isn’t byte for byte the old one.' : 'The checksums fit, but XMP or EXPO isn’t what it was when this profile was made.'}</div><button class="btn" data-do="stamp">Seal it again</button></div>`
      : r?.healed ? `<div class="banner"><div><b>Repaired</b>${n.state === 'right' ? 'The seal fits again, so all 320 bytes of XMP and EXPO are the old ones.' : 'All four checksums fit again.'}</div><button class="btn" data-do="damage">Damage 5 bytes again</button></div>`
        : `<div class="banner"><div><b>All profiles are healthy</b>${n.state === 'right' ? 'Four checksums and the OFP seal fit.' : 'All four checksums fit.'}${twins ? '' : all && (used[0] || used[3]) ? ` This card has only ${used[0] ? 'XMP' : 'EXPO'}, so nothing could repair it.` : ''}</div>${twins ? '<button class="btn" data-do="damage">Damage 5 bytes to test the repair</button>' : ''}</div>`;
  const line = (title, sub, body, end) => `<div class="blk"><div><b>${title}</b><small>${sub}</small></div>${body}${end}</div>`;
  return `${banner}<div class="list blocks">
    ${line('XMP, names', 'Only place for the names', cells(640, 704, '--intel-dot'), say(ok[0], used[0]))}${line('XMP, profile 1', 'Twin of EXPO', cells(704, 768, '--intel-dot'), say(ok[1], used[1]))}${line('XMP, profile 2', 'Twin of EXPO', cells(768, 832, '--intel-dot'), say(ok[2], used[2]))}${line('EXPO', 'Both profiles', cells(832, 960, '--amd-dot'), say(ok[3], used[3]))}${line('OFP', 'Who, when, and the seal', cells(960, 992, '--own'), own)}</div>
    <p class="note">One square is one byte. Grey squares are zero.</p>`;
}
function fileView() {
  if (S.textFor !== S.now.card) { const r = Card.read(S.now.card); S.text = r.text ?? ''; S.textError = r.error; S.textFor = S.now.card; }
  return `<div class="filepage"><div class="paper"><ol id="lines"></ol><textarea id="text" spellcheck="false" autocomplete="off" aria-label="The profile file">${esc(S.text)}</textarea></div><div class="makes" id="makes"></div></div>`;
}
/** Checks the text while the person types. It never redraws the text itself. */
function checkText() {
  const box = $('#text'); if (!box) return;
  S.text = box.value;
  const count = S.text.split('\n').length, r = Card.write(S.now.card, S.text), out = r.card;
  box.style.height = `${count * 1.65 * .98 + 3}rem`;
  $('#lines').innerHTML = Array.from({ length: count }, (_, i) => `<li class="${r.line === i + 1 ? 'hit' : ''}">${i + 1}</li>`).join('');
  const changed = out && !Device.same(out, S.now.card, 640, 960), all = out ? Card.profiles(out) : [], some = f => all.map(p => p[f]).filter(Boolean);
  const bytes = f => { const s = some(f)[0]; return s ? Array.from(out.subarray(s.times[0].at, s.times[0].at + 8), Device.hex).join(' ') : ''; };
  $('#makes').innerHTML = r.error ? `<div class="wrong"><b>${r.line ? `Line ${r.line}` : 'This file can’t be used'}</b><br>${esc(r.error)}.</div><p>The card stays as it is until the file is right.</p>`
    : `<h2>One text, every format</h2><p>Change a number on the left. The app writes it in the language of each company.</p><div class="list">${all.map(p => `<div class="made wide"><b>${esc(name(p))}</b><span class="quiet">${p.speed} MT/s, ${p.ticks.join('-')}, ${volts(highest(p))} V</span></div>`).join('')}</div>
      <div class="list"><div class="made"><span class="tag xmp">XMP</span><span>${some('xmp').length ? 'Intel’s 192 bytes' : 'Not in this file'}</span>${bytes('xmp') ? `<span class="mono">${bytes('xmp')} …</span>` : ''}</div><div class="made"><span class="tag expo">EXPO</span><span>${some('expo').length ? 'AMD’s 128 bytes' : 'Not in this file'}</span>${bytes('expo') ? `<span class="mono">${bytes('expo')} …</span>` : ''}</div><div class="made"><span class="tag ofp">OFP</span><span>32 bytes for people, with a new seal</span></div></div>
      <div class="acts"><button class="btn go" data-do="apply" ${changed ? '' : 'disabled'}>Put on the card</button><button class="btn" data-do="savetext">Save the text</button></div>${changed ? '' : '<p style="margin-top:.8rem">The card already holds this file.</p>'}`;
}
function draw() {
  drawSide();
  if (!S.now?.card) return;
  const act = document.activeElement, keep = act?.dataset?.do ?? act?.dataset?.tab;
  const y = $('.scroll')?.scrollTop ?? 0, tab = (id, words) => `<button data-tab="${id}" aria-pressed="${S.tab === id}">${words}</button>`;
  $('#main').innerHTML = `<div class="tools"><div class="seg" role="group" aria-label="View">${tab('profiles', 'Profiles')}${tab('health', 'Health')}${tab('file', 'Text')}</div>
      <button class="btn icon" data-do="menu" aria-label="More" aria-haspopup="menu">${ICON.more}</button>${S.now.kind === 'file' ? `<button class="btn" data-do="savecard" ${S.now.dirty ? '' : 'disabled'}>Save the card</button>` : ''}<button class="btn go" data-do="new" ${fine() ? '' : 'disabled'}>New profile</button></div>
    ${S.tab === 'file' ? fileView() : `<div class="scroll">${S.tab === 'health' || S.slot === null ? stage() : ''}<div class="body">${S.tab === 'health' ? healthView() : S.slot === null ? head() + profilesView() : howView()}</div></div>`}`;
  if (S.tab === 'file') checkText(); else if (S.keepScroll) $('.scroll').scrollTop = y;
  S.keepScroll = false;
  if (keep) $(`[data-do="${keep}"], [data-tab="${keep}"]`)?.focus({ preventScroll: true });
}
let toastTimer;
function toast(words) { const t = $('#toast'); t.textContent = words; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), Math.max(3200, words.length * 60)); }
/** Runs one job at a time, and says in words what went wrong. `on` is where it works: lost() can change S.now before the end. */
async function job(f, on = S.now) {
  if (S.busy) return;
  S.busy = true; $('#stage svg')?.classList.add('busy');
  try {
    const r = await f();
    if (on.booted) throw new Device.Trouble('The board was switched on again.');
    return r;
  } catch (e) {
    if (on.kind === 'board' && on !== S.board) return null; // lost() has said it already
    shutLayer(); S.result = null;
    toast(e instanceof Device.Trouble ? e.message : on.kind === 'board' ? `The board didn’t answer: ${e.message ?? e}` : `That didn’t work: ${e.message ?? e}`);
    if (on.again) await reopen(on);
    return null;
  }
  finally { S.busy = false; if (layer.querySelector('.sheet')) drawSide(); else draw(); }
}
/** Reads again what is really on the board, so that the page never shows the card from before. */
async function reopen(b) {
  const before = b.card;
  try { await b.again(); } catch { if (b === S.board) lost(); return; }
  if (S.now === b && !Device.same(before, b.card)) { S.slot = null; S.result = null; shutLayer(); }
}
/** The board began again: its black button, or its power. */
const restarted = b => job(async () => { toast('The board was switched on again.'); await reopen(b); }, b);

/* ---- sheets ---- */
let shut = null;
function shutLayer() { const s = shut; shut = null; layer.innerHTML = ''; s?.(); }
function sheet(html, small, where = layer) { where.innerHTML = `<div class="veil"><div class="sheet ${small ? 'small' : ''}" role="dialog" aria-modal="true">${html}</div></div>`; }
function ask(title, words, yes, bad) {
  return new Promise(done => {
    sheet(`<h2>${esc(title)}</h2><p class="quiet" style="margin-top:.5rem">${esc(words)}</p><div class="foot"><span class="gap"></span><button class="btn" data-no>Cancel</button><button class="btn ${bad ? 'bad' : 'go'}" data-yes>${esc(yes)}</button></div>`, 1);
    layer.querySelector('[data-yes]').focus();
    shut = () => done(false);
    layer.onclick = e => { if (e.target.closest('[data-yes]')) { shut = null; layer.innerHTML = ''; done(true); } else if (e.target.closest('[data-no]')) shutLayer(); };
  });
}
/** The sheet for a new profile. `p` fills it. */
function newProfile(p) {
  const all = Card.profiles(S.now.card), start = STARTS[1];
  const free = [0, 1].find(s => !all.some(x => x.slot === s)) ?? 1;
  const f = { name: '', speed: start.speed, ticks: [...start.ticks], vdd: start.vdd, by: memory.get('by', ''), source: '', from: '', ...p, slot: p?.slot ?? free, fresh: false };
  f.vddq = f.vdd; f.ticks = [...f.ticks];
  const only = all.length && !all.some(x => x.xmp);
  sheet(`<form class="make" id="make"><div><h2>New profile</h2><div class="form">
      <div><label for="f-name">Name</label><input type="text" class="big" id="f-name" maxlength="16" placeholder="For example HOCAM" autocomplete="off" value="${esc(f.name)}"></div>
      <div><span class="lab">Start with the numbers of a real kit</span><div class="seg" role="group" id="f-start" style="display:grid">${STARTS.map((s, i) => `<button type="button" data-start="${i}">${s.label}</button>`).join('')}</div></div>
      <div><label for="f-speed">Speed</label><div class="slide"><input type="range" id="f-speed" min="3200" max="9600" step="200"><output id="o-speed" class="num"></output></div></div>
      <div><span class="lab">Timings in ticks</span><div class="four">${TICKS.map((t, i) => `<div><div class="step"><button type="button" data-less="${i}" aria-label="${t} down">−</button><input inputmode="numeric" class="num" id="f-t${i}" aria-label="${t}"><button type="button" data-plus="${i}" aria-label="${t} up">+</button></div><small>${t}</small></div>`).join('')}</div></div>
      <div><label for="f-vdd">Voltage</label><div class="slide"><input type="range" id="f-vdd" min="1100" max="1500" step="50"><output id="o-vdd" class="num"></output></div><p class="hint" id="h-vdd"></p></div>
      <div class="pair"><div><label for="f-by">Made by</label><input type="text" id="f-by" maxlength="11" autocomplete="off" value="${esc(f.by)}"></div><div><label for="f-source">Numbers from</label><select id="f-source">${Object.entries(SOURCES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
    </div></div>
    <div class="see"><div id="f-label"></div>
      <div><span class="lab" style="font-weight:600;font-size:.92rem;display:block;margin-bottom:.35rem">Where it goes</span><div class="seg" role="group" style="display:grid" id="f-place">
        ${[0, 1].map(s => `<button type="button" data-place="${s}">Profile ${s + 1}</button>`).join('')}<button type="button" data-place="new">New card</button></div><p class="hint careful" id="h-place" style="margin-top:.45rem"></p></div>
      <dl class="facts" id="f-facts"></dl><p class="careful" id="f-careful"></p></div></form>
    <div class="foot"><button class="btn" data-cancel>Cancel</button><span class="gap"></span><button class="btn" data-keep>Add to my profiles</button><button class="btn go" data-put>Put on the card</button></div>`);
  const q = s => layer.querySelector(s);
  q('#f-source').value = f.source;
  const paint = () => {
    q('#f-speed').value = f.speed; q('#f-vdd').value = f.vdd;
    q('#f-speed').style.setProperty('--at', `${(f.speed - 3200) / 64}%`); q('#f-vdd').style.setProperty('--at', `${(f.vdd - 1100) / 4}%`);
    q('#o-speed').innerHTML = `${f.speed} <small>MT/s</small>`; q('#o-vdd').innerHTML = `${volts(f.vdd)} <small>V</small>`;
    f.ticks.forEach((t, i) => { const box = q(`#f-t${i}`); if (document.activeElement !== box) box.value = t; });
    STARTS.forEach((s, i) => q(`[data-start="${i}"]`).setAttribute('aria-pressed', s.speed === f.speed && s.vdd === f.vdd && s.ticks.join() === f.ticks.join()));
    layer.querySelectorAll('[data-place]').forEach(b => b.setAttribute('aria-pressed', b.dataset.place === (f.fresh ? 'new' : String(f.slot))));
    const old = all.find(x => x.slot === f.slot), known = STARTS.find(s => s.speed === f.speed && s.vdd === f.vdd && s.ticks.join() === f.ticks.join());
    q('#h-place').textContent = f.fresh ? 'A copy of a real card, without its maker and serial number, with only this profile.' : old ? `Replaces ${name(old)}. The app keeps a copy of the old card.` : 'This place is free.';
    q('#h-vdd').textContent = f.vdd === 1100 ? 'The voltage of ordinary DDR5.' : f.vdd <= 1250 ? 'More than the 1.10 V of ordinary DDR5.' : f.vdd <= 1450 ? 'High. Only for sticks that are made for it.' : 'The highest that OFP allows. Only for sticks that are made for it.';
    const ns = 2e6 / f.speed * f.ticks[0] / 1000, text = Card.file(cleaned()), made = Card.write(S.now.card, text);
    q('#f-label').innerHTML = `<svg viewBox="394 22 304 92" style="width:100%;display:block;filter:drop-shadow(0 3px 8px rgb(0 0 0 / .18))">${Stick.draw({ name: f.name || 'Your name here', line: `DDR5-${f.speed}   CL${f.ticks.join('-')}   ${volts(f.vdd)} V`, small: f.by ? `Made by ${f.by}, ${day(today())}` : day(today()), words: '' }).match(/<g><rect class="label"[^]*<\/g>/)[0]}</svg>`;
    q('#f-facts').innerHTML = `<div><dt>First data from an open row</dt><dd class="num">${ns.toFixed(1)} ns</dd></div><div><dt>Most data in a second</dt><dd class="num">${(f.speed * 8 / 1000).toFixed(1)} GB</dd></div><div><dt>Written as</dt><dd>${only && !f.fresh ? 'EXPO and OFP' : 'XMP, EXPO and OFP'}</dd></div>`;
    q('#f-careful').classList.toggle('hot', f.vdd > 1250);
    q('#f-careful').textContent = made.error ? `${made.error}.` : known ? `These numbers come from ${known.from}. Another stick may not run with them.` : 'Only a test shows if a stick runs with these numbers.';
    q('[data-put]').disabled = q('[data-keep]').disabled = !f.name.trim() || !!made.error;
  };
  const cleaned = () => ({ ...f, name: f.name.trim(), vddq: f.vdd, by: f.by.trim(), date: today() });
  const limit = (i, v) => i ? Math.min(255, Math.max(1, v)) : Math.min(98, Math.max(20, v - v % 2));
  q('#make').oninput = e => {
    const t = e.target;
    if (t.id === 'f-name') f.name = t.value; else if (t.id === 'f-by') { f.by = t.value; memory.set('by', t.value); } else if (t.id === 'f-source') f.source = t.value;
    else if (t.id === 'f-vdd') f.vdd = +t.value;
    else if (t.id === 'f-speed') { const was = f.speed; f.speed = +t.value; f.ticks = f.ticks.map((x, i) => limit(i, Math.round(x * f.speed / was / (i ? 1 : 2)) * (i ? 1 : 2))); }
    else if (/^f-t\d$/.test(t.id) && +t.value) f.ticks[t.id.at(-1)] = limit(+t.id.at(-1), Math.floor(+t.value));
    paint();
  };
  q('#make').onsubmit = e => e.preventDefault();
  q('#make').addEventListener('focusout', () => setTimeout(() => layer.querySelector('#make') && paint()));
  shut = () => {};
  layer.onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if ('cancel' in d) return shutLayer();
    if (d.start) { const s = STARTS[d.start]; f.speed = s.speed; f.vdd = s.vdd; f.ticks = [...s.ticks]; }
    if (d.less) f.ticks[d.less] = limit(+d.less, f.ticks[d.less] - (d.less === '0' ? 2 : 1));
    if (d.plus) f.ticks[d.plus] = limit(+d.plus, f.ticks[d.plus] + (d.plus === '0' ? 2 : 1));
    if (d.place) { f.fresh = d.place === 'new'; f.slot = f.fresh ? 0 : +d.place; }
    if ('keep' in d) { keepMine(cleaned()); return shutLayer(); }
    if ('put' in d) { const p2 = cleaned(); shutLayer(); return putProfile(p2, f.fresh); }
    paint();
  };
  paint(); (f.name ? q('[data-put]') : q('#f-name')).focus();
}
function keepMine(p) {
  const one = { name: p.name, speed: p.speed, ticks: [...p.ticks], vdd: p.vdd, vddq: p.vddq ?? p.vdd, by: p.by ?? '', source: p.source ?? '' };
  S.mine = [one, ...S.mine.filter(x => x.name !== one.name)].slice(0, 30); memory.set('mine', S.mine); drawSide(); toast(`${one.name} is in your profiles.`);
}
const STEPS = { keep: ['The old card is safe', 'A copy stays on this computer'], formats: ['XMP and EXPO', 'For the PC'], ofp: ['OFP', 'For people, with the seal'], verify: ['Read back', 'Every byte is compared'] };
/** Puts a finished card in its place, and shows every step. */
async function putCard(want, { text, fresh, title, note }) {
  const now0 = S.now, at = Object.keys(STEPS), seen = {}, paint = (now, end) => {
    const here = at.indexOf(now), list = layer.querySelector('.steps'); if (!list) return;
    list.innerHTML = at.map((k, i) => { const s = end || i < here ? 'done' : i === here ? 'now' : '', skip = k === 'ofp' && seen.skip && s === 'done';
      return `<li class="${skip ? 'skip' : s}">${skip ? ICON.bad : s === 'done' ? ICON.done : s === 'now' ? '<span class="spin"></span>' : '<span class="dot"></span>'}<span>${STEPS[k][0]}<small>${skip ? esc(seen.skip) : k === 'formats' && s === 'done' && seen.built && now0.kind === 'board' ? 'Built by the board itself, from the text' : STEPS[k][1]}</small></span></li>`; }).join('');
  };
  sheet(`<h2>${esc(title)}</h2><ol class="steps"></ol><div class="foot"><span class="gap"></span><button class="btn go" data-cancel disabled>Done</button></div>`, 1);
  layer.onclick = e => { if (e.target.closest('[data-cancel]')) shutLayer(); };
  $('#stage svg')?.classList.add('busy');
  const now = now0, old = now.card;
  paint('keep');
  await Host.keep(`${Card.about(old).part.replace(/[^\w.-]+/g, '_') || 'card'}`, old);
  S.undo = { id: now.id, card: old };
  if (note) seen.skip = note;
  const r = await now.put(want, { text, fresh, say: s => paint(s) });
  if (S.now !== now) return; // the cable is out, and lost() has closed this sheet
  seen.built = r.built;
  if (!r.ofp) seen.skip = 'This board’s firmware can’t store it yet';
  else if (!note && ['empty', 'taken'].includes(Card.look(want).state)) seen.skip = 'Not on this card';
  paint('', true);
  layer.querySelector('h2').textContent = fresh ? 'A new card is on the stick' : 'It’s on the card';
  const b = layer.querySelector('[data-cancel]'); b.disabled = false; b.focus(); shut = draw;
  S.slot = null; S.result = null; S.tab = 'profiles';
  $('#stage svg')?.classList.remove('busy');
}
const putProfile = (p, fresh) => job(async () => {
  await S.now.load();
  const base = fresh ? await S.now.blankFrom() : S.now.card, r = Card.add(base, p, { fresh, model: S.now.model });
  if (r.error) throw new Device.Trouble(r.error);
  await putCard(r.card, { text: r.text, fresh, title: `Writing ${p.name}`, note: r.note });
});
/** Who stands behind the numbers of one profile on the new `card`. If they are the ones of the `old` card, then whoever its OFP copy
    names, or nobody if it has none. Numbers that changed, or a broken seal, belong to the person at this computer, and to no test. */
function credit(card, slot, old) {
  const { state, profile: n } = Card.look(old), own = n?.slot === slot, same = [[704 + 64 * slot, 64], [842 + 40 * slot, 40]].every(([at, long]) => Device.same(card, old, at, at + long));
  if (!same || own && ['changed', 'contradicts'].includes(state)) return { by: memory.get('by', ''), date: today(), source: '' };
  return own && state === 'right' ? { by: n.by, date: n.date, source: n.source } : { by: '', date: '', source: '' };
}
/** The text in the editor goes on the card, and its first profile gets the OFP copy. */
const putText = () => job(async () => {
  const text = S.text, r = Card.write(await S.now.load(), text);
  if (r.error) throw new Device.Trouble(r.error);
  const o = Card.origin(text), clean = Card.drop(r.card), all = Card.profiles(clean), was = Card.look(S.now.card).profile, p = all.find(x => x.slot === was?.slot) ?? all[0];
  const noted = Card.put(clean, { ...p, ...(o.by || o.date || o.source ? o : credit(clean, p.slot, S.now.card)) });
  await putCard(noted.card ?? clean, { text, title: 'Writing the text file', note: noted.error });
});

/* ---- what the buttons do ---- */
const doing = {
  new: () => newProfile(), up: () => { S.slot = null; draw(); }, open: () => $('#pick').click(),
  damage: () => job(async () => { S.result = null; S.tab = 'health'; await S.now.damage(); }),
  repair: () => job(async () => { S.result = await S.now.repair(); if (S.result.left) toast('Not everything could be repaired.'); }),
  stamp: () => {
    const p = Card.profile(S.now.card, S.slot ?? Card.look(S.now.card).profile?.slot ?? 0);
    return job(async () => {
      const r = Card.put(S.now.card, { ...p, ...credit(S.now.card, p.slot, S.now.card) });
      if (r.error) throw new Device.Trouble(r.error);
      const text = Card.read(S.now.card).text ?? '', keep = S.slot;
      await putCard(r.card, { text, title: 'Adding the OFP copy' }); S.slot = keep;
    });
  },
  edit: () => { const p = Card.profile(S.now.card, S.slot); newProfile({ name: '', speed: p.speed, ticks: p.ticks.map(t => Math.min(255, t)), vdd: Math.max(1100, p.vdd), slot: undefined }); },
  share: async () => { const p = Card.profile(S.now.card, S.slot), n = p.note?.profile ?? {}; if (await Host.save(`${(name(p)).replace(/[^\w.-]+/g, '_')}.ofp.toml`, Card.file({ ...p, by: n.by, date: n.date, source: n.source }))) toast('Saved. Anybody can open this file in OFP Studio.'); },
  mine: () => { const p = Card.profile(S.now.card, S.slot), n = p.note?.profile ?? {}; keepMine({ ...p, name: name(p), by: n.by, source: n.source }); },
  apply: putText,
  savetext: async () => { if (await Host.save('profile.ofp.toml', S.text)) toast('Saved.'); },
  savecard: async () => { const c = S.now.card; if (await Host.save(S.now.kind === 'file' ? S.now.name : `${Card.about(c).part.replace(/[^\w.-]+/g, '_') || 'card'}.bin`, c)) { if (S.now.kind === 'file') S.now.saved = c; draw(); toast('Saved. Don’t write it to a real stick yet: nobody has started a PC with a card made this way.'); } },
  menu: showMenu,
};
function showMenu() {
  const b = $('[data-do="menu"]').getBoundingClientRect(), look = document.documentElement.dataset.look, others = S.now.kind === 'board' ? S.now.names : [];
  const one = (id, words, off) => `<button role="menuitem" data-m="${id}" ${off ? 'disabled' : ''}>${esc(words)}</button>`, ofp = !['empty', 'taken'].includes(Card.look(S.now.card).state);
  layer.innerHTML = `<div class="veil" style="background:none"><div class="menu" role="menu" style="top:${b.bottom + 6}px;right:${innerWidth - b.right}px">
    ${one('save', 'Save the card as a file')}${one('undo', 'Restore the card from before', S.undo?.id !== S.now.id)}${one('drop', 'Remove the OFP copy', !ofp)}
    ${others.length > 1 ? `<hr><p>Put another card on the stick</p>${others.map(([n, w]) => one(`plug ${n}`, w)).join('')}` : ''}
    <hr>${one('look', look === 'dark' ? 'Light colours' : 'Dark colours')}${one('about', 'About OFP Studio')}</div></div>`;
  shut = null; layer.querySelector('.menu button:not(:disabled)').focus();
  layer.onclick = async e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (e.target.closest('.menu') && !m) return;
    layer.innerHTML = ''; if (!m) return;
    if (m === 'save') return doing.savecard();
    if (m === 'look') { const next = look === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.look = next; memory.set('look', next); return; }
    if (m === 'about') return about();
    if (m === 'undo') { if (await ask('Restore the card from before?', 'The stick gets every byte that it had before your last change.', 'Restore')) job(async () => { const c = S.undo.card, t = Card.read(c).text ?? ''; await putCard(c, { text: t, title: 'Restoring the old card' }); }); return; }
    if (m === 'drop') return job(async () => { const c = Card.drop(S.now.card); await putCard(c, { text: Card.read(c).text ?? '', title: 'Removing the OFP copy' }); });
    if (m.startsWith('plug ')) return job(async () => { await S.now.choose(+m.slice(5)); S.slot = null; S.result = null; });
  };
}
function about() {
  const b = S.board?.info;
  sheet(`<h2>OFP Studio 0.1</h2><p class="quiet" style="margin:.5rem 0 1rem">Makes fast profiles for DDR5 memory, in XMP, EXPO and Open Fast Profile. By Mert Efe Şensoy, Pactolus Microelectronics. Made with AI help (Claude).</p>
    <p><b>What it can’t do yet.</b> It writes to the Keyway board and to files, and not to the RAM in your computer. Nobody has started a PC with a card that was made here.</p>
    ${b ? `<p class="quiet" style="margin-top:1rem">Board: ${esc(b.fw)}, processor ${esc(b.cpu)}, F-RAM ${esc(b.fram)}${b.mv ? `, supply ${volts(b.mv)} V` : ''}</p>` : ''}
    <p class="quiet" style="margin-top:1rem;font-size:.84rem">Apache 2.0. The practice card is a public copy from ddr5-spd-recovery (MIT, Ubihazard). Typefaces: Inter and JetBrains Mono (OFL). XMP is a trademark of Intel, EXPO of AMD. This app isn’t connected to either.</p><div class="foot"><span class="gap"></span><button class="btn go" data-cancel>Close</button></div>`, 1);
  layer.onclick = e => { if (e.target.closest('[data-cancel]')) shutLayer(); }; shut = () => {}; layer.querySelector('[data-cancel]').focus();
}
/** The F-RAM's supply was too high. This order stays until a person has measured. It has its own place over everything else,
    so no job, no other sheet and no lost board can close it or write over it. */
function alarm(mv) {
  S.alarm = Math.max(mv, S.alarm); memory.set('alarm', S.alarm);
  if (siren.innerHTML) return;
  sheet(`<h2>Switch the 1.8 V off now</h2><p class="quiet" style="margin-top:.4rem">The board measured ${volts(S.alarm)} V at the F-RAM. More than 1.89 V can destroy it.</p><ol><li>Pull out the board’s Mini-USB cable.</li><li>Lift the F-RAM out.</li><li>Plug USB in, and measure at the F-RAM’s empty place with the multimeter.</li><li>Put the F-RAM back only if it is between 1.71 and 1.89 V, and with USB pulled out again.</li></ol><div class="foot"><span class="gap"></span><button class="btn" data-yes>I have measured it, and it is right</button></div>`, 1, siren);
  siren.querySelector('.sheet').classList.add('alarm');
  const under = on => { for (const x of ['#side', '#main', '#layer']) $(x).inert = on; }; under(true);
  siren.onclick = e => { if (e.target.closest('[data-yes]')) { S.alarm = 0; memory.set('alarm', 0); siren.innerHTML = ''; under(false); if (!layer.innerHTML) draw(); } };
}

/* ---- opening files ---- */
async function openFile(f) {
  const data = new Uint8Array(await f.arrayBuffer());
  if (/\.(toml|txt)$/i.test(f.name) || (data.length !== 1024 && data.every(b => b > 8 && b < 127))) {
    const text = new TextDecoder().decode(data).replace(/^\ufeff/, '');
    let base = S.now.card, r = Card.write(base, text);
    if (r.error) return toast(`${f.name}: ${r.line ? `line ${r.line}, ` : ''}${r.error}.`);
    const o = Card.origin(text), all = Card.profiles(r.card);
    // The sheet has one voltage and four timings. If the file says more, its text must be seen, and the sheet would lose it.
    const p = all[0], short = { name: p.name, speed: p.speed, ticks: p.ticks.map(t => Math.min(255, t)), vdd: p.vdd }, same = Card.write(base, Card.file({ ...short, vddq: p.vdd })).card;
    if (all.length === 1 && same && Device.same(same, r.card, 640, 960)) return newProfile({ ...short, by: o.by || memory.get('by', ''), source: o.source });
    S.tab = 'file'; S.text = text; S.textFor = S.now.card; return draw();
  }
  if (data.length !== 1024) return toast(`${f.name} has ${comma(data.length)} bytes. A DDR5 card has 1,024.`);
  const about = Card.read(data).error;
  if (data[2] !== 0x12) return toast(`${f.name} isn’t the card of a DDR5 stick.`);
  const file = new Device.File(f.name, data); S.files.push(file); go(file);
  if (about && Card.check(data).every(Boolean) && Card.profiles(data).length) toast(`${about}. You can look at it, but not change it.`);
}
$('#pick').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); };
let over = 0;
addEventListener('dragenter', e => { e.preventDefault(); if (!over++ && !layer.innerHTML && !siren.innerHTML) layer.innerHTML = '<div class="drop">Drop a card or a profile</div>'; });
addEventListener('dragover', e => e.preventDefault());
addEventListener('dragleave', () => { if (!--over && layer.querySelector('.drop')) layer.innerHTML = ''; });
addEventListener('drop', e => { e.preventDefault(); over = 0; if (layer.querySelector('.drop')) layer.innerHTML = ''; const f = e.dataTransfer.files[0]; if (f && !layer.innerHTML && !siren.innerHTML) openFile(f); });

/* ---- moving around ---- */
function go(where) { S.now = where; S.slot = null; S.result = null; if (S.tab === 'file') S.textFor = null; draw(); }
document.addEventListener('click', async e => {
  $('#toast').classList.remove('on');
  if (e.target.closest('#layer, #alarm')) return;
  const t = e.target.closest('button'); if (!t || S.busy) return;
  const d = t.dataset;
  if (d.do) return doing[d.do]();
  if (d.tab) { S.tab = d.tab; if (d.tab !== 'profiles') S.slot = null; return draw(); }
  if (d.slot) { S.slot = +d.slot; return draw(); }
  if (d.go) { const to = d.go === 'practice' ? practice : d.go === 'board' ? S.board : S.files.find(f => f.id === d.go); if (to) go(to); return; }
  if (d.use) return newProfile(S.mine[d.use]);
  if (d.forget) { const p = S.mine[d.forget]; if (await ask(`Remove ${p.name}?`, 'It goes out of your profiles. Cards that hold it stay as they are.', 'Remove', 1)) { S.mine = S.mine.filter(x => x !== p); memory.set('mine', S.mine); drawSide(); } return; }
  if (d.shut) { const f = S.files[d.shut]; if (f.dirty && !await ask(`Close ${f.name}?`, 'Your changes aren’t saved.', 'Close without saving', 1)) return; S.files = S.files.filter(x => x !== f); return S.now === f ? go(S.board ?? practice) : drawSide(); }
});
document.addEventListener('input', e => { if (e.target.id === 'text') checkText(); });
document.addEventListener('keydown', e => {
  if (siren.innerHTML) return;
  const open = !!layer.innerHTML;
  if (e.key === 'Escape' && open && !S.busy) { e.preventDefault(); return shutLayer(); }
  if (layer.querySelector('.menu') && /^Arrow(Up|Down)$/.test(e.key)) { const all = [...layer.querySelectorAll('.menu button:not(:disabled)')], i = all.indexOf(document.activeElement); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus(); return e.preventDefault(); }
  if (open && e.key === 'Tab') { const all = [...layer.querySelectorAll('button:not(:disabled), input, select')].filter(x => x.offsetParent), first = all[0], last = all.at(-1); if (e.shiftKey ? document.activeElement === first : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); } return; }
  if (!(e.ctrlKey || e.metaKey) || open || S.busy) return;
  const f = { n: () => fine() && newProfile(), o: doing.open, s: () => S.tab === 'file' ? doing.savetext() : doing.savecard(), 1: () => $('[data-tab="profiles"]').click(), 2: () => $('[data-tab="health"]').click(), 3: () => $('[data-tab="file"]').click() }[e.key.toLowerCase()];
  if (f) { e.preventDefault(); f(); }
});

/* ---- the board comes and goes by itself ---- */
let looking = false, opening = null;
async function lookForBoard() {
  if (looking || S.busy) return;
  looking = true;
  try {
    if (!S.board) {
      const port = await Host.find();
      if (port) {
        const b = opening = new Device.Board(await Host.connect(port));
        await b.again();
        if (!/^keyway/.test(b.info.fw)) throw new Error('This isn’t a Keyway board');
        S.board = b; b.onwork = atWork;
        if (!layer.innerHTML && !S.busy && S.now === practice) go(b); else drawSide();
        toast('The Keyway board is connected.');
      }
    } else {
      const was = wire(S.board.info); S.board.info = await S.board.ask('hello');
      if (S.board.info.typed && S.board.info.max > 1890) alarm(S.board.info.max);
      if (was !== wire(S.board.info)) { const f = document.activeElement?.closest('#side'); if (!f) drawSide(); }
    }
  } catch (e) {
    if (!S.board) await Host.disconnect().catch(() => {});
    else if (e instanceof Device.Trouble || /switched on again/.test(e.message ?? e)) S.board.booted = true;
    else lost();
  }
  looking = false;
  if (S.board?.booted && !S.busy) await restarted(S.board);
}
function lost() {
  const b = S.board; if (!b) return;
  S.board = null; Host.disconnect().catch(() => {});
  if (S.now === b) { shutLayer(); go(practice); }
  drawSide(); toast('The board is gone. Plug it in again, and the app goes on by itself.');
}
/* Lines that the board sends without a question: its button, a too high voltage, or a pulled cable. */
let pressed = false;
Host.on(async line => {
  if (line === 'gone') return lost();
  if (line.startsWith('~high ')) return alarm(+line.slice(6));
  if (line === '{"r":"boot"}') {
    pressed = false;
    const b = S.board ?? opening; if (!b) return;
    b.booted = true; // a job that runs ends at its next question
    return b === S.board && !S.busy ? restarted(b) : undefined;
  }
  if (line.startsWith('~press ')) { pressed = true; return light('Button', 'SPI', 'Cortex-M4', 'PWM', 'I2C'); }
  if (pressed && line.startsWith('{"r":"check"') && S.board && !S.busy) { pressed = false; const b = S.board; await job(async () => { const before = b.card; await b.load(); if (S.now === b && !Device.same(before, b.card)) { const ok = fine(); S.result = ok && !Card.check(before).every(Boolean) ? { healed: 1 } : null; if (!ok) S.tab = 'health'; } }, b); }
});

document.documentElement.dataset.look = memory.get('look', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
(async () => {
  await practice.open(); if (!S.now) go(practice);
  if (S.alarm) alarm(S.alarm);
  await lookForBoard(); setInterval(lookForBoard, 3000);
  document.documentElement.dataset.ready = '1';
})();
