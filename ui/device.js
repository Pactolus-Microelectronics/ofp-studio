/* Where a card can be: on the Keyway board, on the practice stick inside the app, or in a file.
   All three have the same functions, so the screens don't need to know which one it is. */
const Device = (() => {
  const hex = b => b.toString(16).toUpperCase().padStart(2, '0');
  const bytes = s => Uint8Array.from(s.match(/../g), x => parseInt(x, 16));
  const same = (a, b, from = 0, to = a.length) => { for (let i = from; i < to; i++) if (a[i] !== b[i]) return false; return true; };
  const wait = ms => new Promise(done => setTimeout(done, ms));
  class Trouble extends Error {}

  /** Five bytes that a repair can bring back: inside a block with a healthy twin, and never its checksum. */
  function bruises(card) {
    const from = 842, to = Card.stored(card, 'expo', 1) ? 906 : 866, spots = new Set();
    while (spots.size < 5) spots.add(from + Math.floor(Math.random() * (to - from)));
    return [...spots].sort((a, b) => a - b).map(at => [at, card[at] ^ (1 + Math.floor(Math.random() * 255))]);
  }

  /** Speaks the text protocol of the Keyway board. `link.ask(line)` gives the JSON of the answer. */
  class Board {
    constructor(link) { this.link = link; this.kind = link.kind; this.id = link.kind; this.card = null; this.healthy = null; this.info = {}; this.names = []; this.ofp = null; this.booted = false; }
    get title() { return this.kind === 'board' ? 'Keyway board' : 'Practice stick'; }
    /** The answer, also if it is an error. The page sets `booted` when the board began again: then a job must not go on. */
    async hear(line) {
      if (this.booted) throw new Trouble('The board was switched on again.');
      const a = await this.link.ask(line);
      this.onwork?.(line, a.work ?? '');
      // The board repeats the word of the question. Another word is an old answer that came too late.
      if (a.r !== 'err' && a.r !== line.split(' ')[0]) throw new Trouble('The board answered another question.');
      return a;
    }
    async ask(line) {
      const a = await this.hear(line);
      if (a.r === 'err') throw new Trouble(`The board says: ${a.m}`);
      return a;
    }
    async open() {
      this.info = await this.ask('hello');
      this.names = (await this.ask('map')).slots;
      await this.load();
      await this.lights();
    }
    /** Opens the board again: after an error nobody knows how far the job came, and after a boot it can hold other cards. */
    async again() {
      for (let left = 2; ; left--) try {
        await wait(300); // an answer that is still on its way belongs to nobody
        this.booted = false;
        await this.open();
        if (this.booted) throw new Trouble('The board was switched on again.');
        return;
      } catch (e) { if (!left || /silent/.test(e.message ?? e)) throw e; }
    }
    /** The card in place `n`. Half a card, or the one of another place, isn't one. */
    async dump(n) {
      const a = await this.ask(`dump ${n}`);
      if (!/^[0-9A-F]{2048}$/i.test(a.hex) || (a.s ?? +n) !== +n) throw new Trouble('The board didn’t send the whole card.');
      return bytes(a.hex);
    }
    async load() {
      const card = await this.dump(8);
      if (!this.card || !same(this.card, card)) this.card = card;
      if (Card.check(this.card).every(Boolean)) this.healthy = this.card;
      else if (this.healthy && !same(this.card, this.healthy, 0, 640)) this.healthy = null; // that was another stick
      return this.card;
    }
    /** The board checks its four blocks itself, and its lights show the answer. */
    lights() { return this.ask('check'); }
    async poke(at, value) { await this.ask(`poke ${at} ${hex(value)}`); }
    async damage() {
      const spots = bruises(this.card);
      for (const [at, v] of spots) await this.poke(at, v);
      await this.lights(); await this.load();
      return spots.length;
    }
    async repair() {
      const r = await this.ask('heal');
      await this.lights(); await this.load();
      return { broken: r.broken, healed: r.healed, left: r.left, namesLost: !!r.names };
    }
    async choose(n) { await this.ask(`plug ${n}`); this.healthy = null; await this.load(); await this.lights(); }
    /** A new blank card begins with card 1 of the board, and gets this model name there. */
    get model() { return 'KEYWAY-DEMO'; }
    async blankFrom() { return this.dump(1); }
    /** Only XMP, EXPO and OFP can be written byte by byte. So for the card of another stick, the board must know that stick. */
    async stickOf(want) {
      for (const [n] of this.names) if (same(await this.dump(n), want, 0, 640)) { await this.ask(`plug ${n}`); return this.load(); }
      throw new Trouble('This is the card of another stick, and the board doesn’t know that stick.');
    }
    /** Puts a finished card on the stick. `say(step)` hears how far it is. */
    async put(want, { text, fresh, say = () => {} }) {
      if (!fresh && !same(this.card, want, 0, 640)) await this.stickOf(want);
      const was = this.card, file = text.split('\n').filter(l => l.trim() && !l.startsWith('#'));
      say('formats');
      // The board builds XMP and EXPO itself from the text. If the text is too long for it, or its answer differs, every byte goes alone.
      let built = false;
      if (file.join('\n').length < 2000 && file.every(l => l.length < 400) && file.every(l => /^[ -~]*$/.test(l))) {
        await this.ask('src');
        for (const l of file) await this.ask(`src ${l}`);
        built = (await this.ask(fresh ? 'make' : 'write')).err === 0;
      }
      let now = await this.load();
      if (!same(now, want, 0, 640)) throw new Trouble('The public half of the card isn’t the expected one, so nothing more was written.');
      for (let at = 640; at < 960; at++) if (now[at] !== want[at]) { built = false; await this.poke(at, want[at]); }
      say('ofp');
      this.ofp = true;
      for (let at = 960; at < 992 && this.ofp; at++) if (now[at] !== want[at]) {
        const a = await this.hear(`poke ${at} ${hex(want[at])}`);
        if (a.r === 'err') this.ofp = false; // a firmware that ends at byte 959
      }
      say('verify');
      now = await this.load(); await this.lights();
      if (!same(now, want, 0, 960) || (this.ofp && !same(now, want))) throw new Trouble('Some bytes came back different. Restore the old card, and check the wires.');
      return { ofp: this.ofp, built, was };
    }
  }

  /** The practice stick answers like the board, so everything can be tried without one. */
  class Practice {
    constructor(card) { this.kind = 'practice'; this.first = card; this.stick = card.slice(); this.text = ''; }
    async ask(line) {
      const [word, a, b] = line.split(' ');
      await wait(word === 'src' || word === 'poke' ? 6 : 60);
      switch (word) {
        case 'hello': return { r: 'hello', fw: 'practice', mv: 0, max: 0, typed: 0, real: [] };
        case 'map': return { r: 'map', slots: [[1, Card.about(this.first).part]] };
        case 'dump': return { r: 'dump', hex: Array.from(a === '1' ? this.first : this.stick, hex).join('') };
        case 'plug': this.stick = this.first.slice(); return { r: 'plug' };
        case 'check': return { r: 'check' };
        case 'heal': { const r = Card.heal(this.stick); this.stick = r.card; return { r: 'heal', broken: r.broken, healed: r.healed, left: r.left, names: +r.namesLost }; }
        case 'src': this.text = line.length > 4 ? `${this.text}${line.slice(4)}\n` : ''; return { r: 'src' };
        case 'write': case 'make': {
          const base = word === 'make' ? Card.blank(this.first, 'KEYWAY-DEMO').card : this.stick, w = Card.write(base, this.text);
          if (!w.error) this.stick = w.card;
          return { r: word, err: w.error ? 1 : 0 };
        }
        case 'poke': this.stick = this.stick.slice(); this.stick[+a] = parseInt(b, 16); return { r: 'poke' };
        default: return { r: 'err', m: 'unknown command' };
      }
    }
  }

  /** A card in a file. Changes stay in the app until the person saves them. */
  class File {
    constructor(name, card) { this.kind = 'file'; this.id = `file ${Math.random()}`; this.name = name; this.card = card; this.saved = card; this.healthy = Card.check(card).every(Boolean) ? card : null; this.ofp = true; }
    get title() { return this.name; }
    get dirty() { return !same(this.card, this.saved); }
    get model() { return 'OFP STUDIO'; }
    async load() { return this.card; }
    async lights() {}
    async blankFrom() { return this.card; }
    async damage() { const c = this.card.slice(), spots = bruises(c); for (const [at, v] of spots) c[at] = v; this.card = c; return spots.length; }
    async repair() { const r = Card.heal(this.card); this.card = r.card; if (!r.left) this.healthy = r.card; return r; }
    async put(want, { say = () => {} }) {
      const was = this.card;
      for (const s of ['formats', 'ofp', 'verify']) { say(s); await wait(160); }
      this.card = this.healthy = want;
      return { ofp: true, built: false, was };
    }
  }
  return { Board, Practice, File, Trouble, same, hex };
})();
if (typeof module !== 'undefined') module.exports = Device;
