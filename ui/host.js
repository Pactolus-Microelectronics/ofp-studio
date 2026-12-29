/* What only the desktop program can do: the serial port, windows for files, and safe copies on the disk.
   In a browser, for tests and previews, the same functions do the nearest thing that a page may do. */
const Host = (() => {
  const T = window.__TAURI__, call = T && T.core.invoke;
  const listeners = [];
  if (T) T.event.listen('board', e => listeners.forEach(f => f(e.payload)));
  /** A real board behind a serial port. Questions go one after another. */
  class Port {
    constructor(name) { this.kind = 'board'; this.name = name; this.queue = Promise.resolve(); }
    ask(line) {
      const one = this.queue.then(async () => { const [work, answer] = await call('ask', { line }); return { ...JSON.parse(answer), work }; });
      this.queue = one.catch(() => {});
      return one;
    }
  }
  /** For tests: a small server speaks to the emulated chip. */
  class Test extends Port {
    ask(line) {
      const one = this.queue.then(async () => (await fetch(`/ask?${encodeURIComponent(line)}`)).json());
      this.queue = one.catch(() => {});
      return one;
    }
  }
  const b64 = card => btoa(String.fromCharCode(...card));
  return {
    desktop: !!T,
    on: f => listeners.push(f),
    /** For tests: as if the board had sent this line. */
    hear: line => Promise.all(listeners.map(f => f(line))),
    /** The name of a port with a Keyway board, or null. */
    async find() {
      if (T) return call('find_board');
      if (location.hash === '#test-board') return 'test';
      return null;
    },
    async connect(name) { if (T) await call('connect', { name }); return T ? new Port(name) : new Test(name); },
    async disconnect() { if (T) await call('disconnect'); },
    /** Asks where to save. True if it was saved. */
    async save(name, data) {
      const card = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      if (T) return call('save', { name, data: b64(card) });
      if (window.OFP_PREVIEW) { toast('This preview can’t save files. The desktop program can.'); return false; }
      const a = Object.assign(document.createElement('a'), { download: name, href: URL.createObjectURL(new Blob([card])) });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return true;
    },
    /** Keeps the old card before a new one goes over it. */
    async keep(name, card) {
      const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '');
      return T ? call('keep', { name: `${stamp}_${name}`, data: b64(card) }) : true;
    },
  };
})();
