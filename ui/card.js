/* Everything about the 1,024 bytes of a card. The numbers come from the Rust code in engine.js; this file only
   carries bytes in and out, and gives names to the answers. It knows nothing about the screen or the board. */
const Card = (() => {
  const k = ENGINE, mem = () => new Uint8Array(k.memory.buffer);
  const CARD = +k.CARD.value, TEXT = +k.TEXT.value, NOTE = +k.NOTE.value, FROM = +k.FROM.value;
  const SIZE = 1024, AREA = [640, 960], OFP = [960, 992];
  const on = card => mem().set(card, CARD), off = () => mem().slice(CARD, CARD + SIZE);
  const say = n => new TextDecoder().decode(mem().subarray(TEXT, TEXT + n));
  const type = s => { const b = new TextEncoder().encode(s); if (b.length > 65536) return -1; mem().set(b, TEXT); return b.length; };
  const notes = () => new Uint16Array(k.memory.buffer, NOTE, 23);

  const WHY = {
    1: 'This isn’t a healthy DDR5 card of 1,024 bytes', 2: 'The file must start with ofp = "0.1"', 3: 'OFP doesn’t know this form', 4: 'OFP doesn’t know this word here',
    5: 'This is in the file twice', 6: 'This value isn’t allowed', 7: 'A required value is missing', 8: 'A file needs one or two profiles, and at least one in each format',
    9: 'The card has no fast profile', 10: 'The file is too long', 11: 'The card holds a voltage that OFP doesn’t allow', 12: 'This [[unknown]] writes a byte that it must not touch, for example a voltage',
    13: 'The card holds something that OFP can’t describe, such as a third XMP profile', 14: 'By chance, the EXPO bytes would also be an XMP profile. Change tRAS a little',
  };
  const PUT = { 1: 'The card is damaged', 2: 'The maker or an XMP user profile already uses this place on the card', 3: 'A value isn’t allowed in an OFP profile',
    4: 'XMP or EXPO on this card says something else', 5: 'By chance, these bytes would also be an XMP user profile. Change the name a little' };
  const STATES = ['empty', 'taken', 'damaged', 'changed', 'contradicts', 'right'];
  const SOURCES = ['', 'label', 'report', 'card', 'measured'];
  const fail = r => ({ error: WHY[r & 255] ?? 'This doesn’t work', code: r & 255, line: r >>> 8 & 0x7fffff });

  /** The file on the card: { card, from } or { error, line }. */
  function write(card, text) {
    on(card);
    const n = type(text), r = n < 0 ? 10 : k.write(n) >>> 0;
    return r ? fail(r) : { card: off(), from: mem().slice(FROM, FROM + 320) };
  }
  /** The card as a file: { text } or { error }. */
  function read(card) {
    on(card);
    const r = k.read() >>> 0;
    if (!(r >>> 31)) return { text: say(r) };
    const no = fail(r & 0x7fffffff);
    // The rules say "no fast profile" (9) also for a card with only XMP profile 3 or a user profile. But that card isn't empty.
    return no.code === 9 && (card.subarray(...AREA).some(Boolean) || look(card).state === 'taken') ? fail(13) : no;
  }
  /** One true or false for XMP header, XMP profile 1, XMP profile 2 and EXPO. */
  const check = card => { on(card); const r = k.check(); return [1, 2, 4, 8].map(b => !!(r & b)); };
  function heal(card) {
    on(card);
    const r = k.heal();
    return { card: off(), broken: r & 15, healed: r >> 4 & 15, left: r >> 8 & 15, namesLost: !!(r >> 12 & 1) };
  }
  /** A card without a maker and a serial number, with this model name. */
  function blank(card, name) { on(card); const r = k.unbrand(type(name)); return r ? { error: PUT[1] } : { card: off() }; }

  /** The OFP profile: { state, profile }. */
  function look(card) {
    on(card);
    const state = STATES[k.look()], n = [...notes()];
    if (!n[2]) return { state };
    const [second, source, speed, cl, trcd, trp, tras, vdd, vddq, y, m, d, ...by] = n, two = v => String(v).padStart(2, '0');
    return { state, profile: { slot: second, source: SOURCES[source], speed, ticks: [cl, trcd, trp, tras], vdd, vddq, date: m ? `20${two(y)}-${two(m)}-${two(d)}` : '', by: String.fromCharCode(...by).trimEnd() } };
  }
  /** Turkish and other letters become the nearest ASCII letters, because a card has room for nothing else. */
  const ascii = s => s.replace(/ı/g, 'i').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^ -~]/g, '?').replace(/["\\]/g, "'");
  function put(card, p) {
    on(card);
    const [y, m, d] = p.date ? p.date.split('-').map(Number) : [2000, 0, 0], by = ascii(p.by ?? '').slice(0, 11).padEnd(11);
    notes().set([p.slot, Math.max(0, SOURCES.indexOf(p.source)), p.speed, ...p.ticks, p.vdd, p.vddq, y - 2000, m, d, ...[...by].map(c => c.charCodeAt(0))]);
    const r = k.put();
    return r ? { error: PUT[r] } : { card: off() };
  }
  const drop = card => { on(card); k.remove(); return off(); };

  /** What the public half says about the stick. */
  function about(card) {
    on(card);
    const a = Object.fromEntries(say(k.facts()).split('\n').filter(Boolean).map(l => { const i = l.indexOf('|'); return [l.slice(0, i), l.slice(i + 1)]; }));
    return { part: (a.part ?? '').trim(), maker: a.maker ?? '', gb: +a.gb || 0, rate: +a.rate || 0, kind: a.kind ?? '' };
  }

  const u16 = (c, at) => c[at] | c[at + 1] << 8, volt = b => (b >> 5) * 1000 + (b & 31) * 50;
  const has = { xmp: c => c[640] === 0x0c && c[641] === 0x4a && c[642] === 0x30, expo: c => c[832] === 69 && c[833] === 88 && c[834] === 80 && c[835] === 79 };
  /** What one format stores for profile 0 or 1, with the place of every value. null if it has none. */
  function stored(card, format, slot) {
    const x = format === 'xmp', at = x ? 704 + 64 * slot : 842 + 40 * slot, clock = x ? at + 5 : at + 4, time = x ? at + 13 : at + 6;
    if (!has[format](card) || !u16(card, clock)) return null;
    const name = 654 + 16 * slot, volts = x ? at + 1 : at, pump = x ? at : at + 2;
    return {
      tick: { at: clock, v: u16(card, clock) }, times: [0, 1, 2, 3].map(i => ({ at: time + 2 * i, v: u16(card, time + 2 * i) })),
      vdd: { at: volts, v: volt(card[volts]) }, vddq: { at: volts + 1, v: volt(card[volts + 1]) }, vpp: { at: pump, v: volt(card[pump]) },
      name: x ? { at: name, v: String.fromCharCode(...card.subarray(name, name + 16)).replace(/[\0 ]+$/, '').replace(/[^ -~]/g, '?') } : null,
    };
  }
  const nearest = (v, step, low, high) => Math.min(high, Math.max(low, Math.round(v / step) * step));
  /** One profile in the numbers that people use, or null. */
  function profile(card, slot) {
    const xmp = stored(card, 'xmp', slot), expo = stored(card, 'expo', slot), one = xmp ?? expo;
    if (!one) return null;
    const note = look(card), mine = note.profile?.slot === slot && note.state !== 'changed' ? note.profile : null, t = one.tick.v;
    let speed = mine?.speed ?? 0;
    for (let s = 3200; !speed && s <= 12800; s += 100) if (Math.floor(2e6 / s) === t) speed = s;
    speed ||= nearest(2e6 / t, 1, 3200, 12800);
    const ticks = mine?.ticks ?? one.times.map((x, i) => i ? nearest(x.v / t, 1, 1, 999) : nearest(x.v / t, 2, 20, 98));
    return { slot, name: xmp?.name.v ?? '', speed, ticks, vdd: one.vdd.v, vddq: one.vddq.v, xmp, expo, note: note.profile?.slot === slot ? note : null };
  }
  const profiles = card => [0, 1].map(s => profile(card, s)).filter(Boolean);

  /* ---- a file as text: the app changes whole [[profile]] blocks and leaves everything else as it was ---- */
  /** The text of one new profile. */
  const block = p => ['[[profile]]', `name = "${ascii(p.name).slice(0, 16)}"`, `speed = ${p.speed}`, `cl = ${p.ticks[0]}`, `trcd = ${p.ticks[1]}`, `trp = ${p.ticks[2]}`, `tras = ${p.ticks[3]}`,
    `vdd_mv = ${p.vdd}`, ...(p.vddq === p.vdd ? [] : [`vddq_mv = ${p.vddq}`])].join('\n') + '\n';
  const evidence = p => p.source ? `\n[evidence]\nkind = "${p.source}"\n${p.by ? `by = "${ascii(p.by)}"\n` : ''}${p.date ? `date = "${p.date}"\n` : ''}` : '';
  /** A complete file with only this profile. */
  const file = p => `ofp = "0.1"\n\n${block(p)}${evidence(p)}`;
  /** The card with `p` in its place: XMP, EXPO, and the OFP profile if there is room. */
  function add(card, p, { fresh = false, model = 'OFP STUDIO' } = {}) {
    let base = card, text;
    if (fresh) { const b = blank(card, model); if (b.error) return b; base = b.card; }
    if (fresh || !profiles(card).length) text = `ofp = "0.1"\n\n${block(p)}`;
    else {
      const old = read(card);
      if (old.error) return { error: old.error };
      // The parts of the file: what stands before the first profile, then one part for each profile, then the rest.
      const parts = old.text.split(/^(?=\[\[profile\]\]$)/m), last = parts.at(-1), cut = last.search(/^\[(?!\[profile\]\]|profile\.)/m);
      const rest = cut < 0 ? '' : last.slice(cut);
      if (cut >= 0) parts[parts.length - 1] = last.slice(0, cut);
      // An [[unknown]] belongs to the old bytes. It stays only if its bytes aren't in the profile that goes.
      const own = p.slot ? [[768, 832], [882, 922], [670, 686]] : [[704, 768], [842, 882], [654, 670]];
      const keep = rest.split(/^(?=\[)/m).filter(b => { const at = b.match(/^\[\[unknown\]\][^]*?^at = (\d+)/m); return !at || !own.some(([a, z]) => +at[1] >= a && +at[1] < z); }).join('');
      parts[1 + p.slot] = block(p) + '\n';
      text = parts.join('').trimEnd() + '\n' + (keep ? '\n' + keep : '');
    }
    const done = write(base, text);
    if (done.error) return done;
    const clean = drop(done.card), noted = put(clean, p);
    return { card: noted.card ?? clean, note: noted.error ?? null, text: text + (keepsEvidence(text) ? '' : evidence(p)) };
  }
  const keepsEvidence = t => /^\[evidence\]/m.test(t);
  /** What a file says about its origin, for the OFP profile. */
  function origin(text) {
    const part = text.split(/^\[evidence\][ \t]*(?:#.*)?$/m)[1] ?? '', get = key => part.match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*"([^"]*)"`, 'm'))?.[1] ?? '';
    const date = get('date');
    return { source: SOURCES.includes(get('kind')) ? get('kind') : '', by: get('by'), date: /^20\d\d-\d\d-\d\d$/.test(date) ? date : '' };
  }
  const BLOCKS = [[640, 702], [704, 766], [768, 830], [832, 958]];
  return { SIZE, AREA, OFP, BLOCKS, write, read, check, heal, blank, look, put, drop, about, stored, profile, profiles, add, file, block, evidence, origin, ascii };
})();
if (typeof module !== 'undefined') module.exports = Card;
