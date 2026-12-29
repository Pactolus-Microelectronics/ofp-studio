#!/usr/bin/env python3
"""The same random OFP profiles for the Rust code of the app and for native.py: do both give the same bytes, and the same words?
  python tests/native_cross.py [COUNT] [CARD ...]      needs Node.js"""
import json, pathlib, random, subprocess, sys
HERE = pathlib.Path(__file__).resolve().parent.parent
OFP = HERE.parent / "open-fast-profile"
sys.path.insert(0, str(OFP))
import native, ofp  # noqa: E402

COUNT = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
cards = [bytes.fromhex("".join(l for l in (OFP / "suite" / "card-a.hex").read_text().splitlines() if not l.startswith("#")))]
cards = [ofp.write_card((OFP / "examples" / "ddr5-6000-cl38.ofp.toml").read_text(), cards[0])[0] if isinstance(ofp.write_card((OFP / "examples" / "ddr5-6000-cl38.ofp.toml").read_text(), cards[0]), tuple) else ofp.write_card((OFP / "examples" / "ddr5-6000-cl38.ofp.toml").read_text(), cards[0])]
cards += [pathlib.Path(p).read_bytes() for p in sys.argv[2:]]
R = random.Random(960)
WHY = {"card": 1, "taken": 2, "value": 3, "contradicts": 4, "chance": 5}


def numbers(card, second):
    for there, volts, clock, times in ((card[640:643] == b"\x0c\x4a\x30", 705 + 64 * second, 709 + 64 * second, 717 + 64 * second), (card[832:836] == b"EXPO", 842 + 40 * second, 846 + 40 * second, 848 + 40 * second)):
        t = native.word(card, clock)
        if there and t:
            return {"speed": next((s for s in range(3200, 12801, 100) if 2000000 // s == t), 2000000 // t), "ticks": [round(native.word(card, times + 2 * i) / t) for i in range(4)], "vdd": native.volt(card[volts]), "vddq": native.volt(card[volts + 1])}
    return {"speed": 6000, "ticks": [38, 38, 38, 78], "vdd": 1250, "vddq": 1250}


jobs = []
for i in range(COUNT):
    card = bytearray(R.choice(cards)); second = R.random() < .4
    n = {"second": int(second), "source": R.randrange(5), **numbers(card, second), "date": R.choice([(0, 0, 0), (26, 12, 29), (R.randrange(100), R.randrange(0, 14), R.randrange(0, 33))]), "by": "".join(chr(R.randrange(32, 127)) for _ in range(R.randrange(12)))}
    if R.random() < .3: n["ticks"][R.randrange(4)] += R.choice([-2, -1, 1, 2])
    if R.random() < .1: n["speed"] += R.choice([-100, 1, 5, 20, 100])
    if R.random() < .1: n[R.choice(["vdd", "vddq"])] += R.choice([-50, 10, 50, 400])
    if R.random() < .15: card[R.randrange(960, 1024)] = R.randrange(256)
    if R.random() < .05: card[R.randrange(1024)] ^= 1 << R.randrange(8)
    after = [(R.randrange(960, 992) if R.random() < .6 else R.randrange(640, 1024), R.randrange(1, 256)) for _ in range(R.choice([0, 0, 1, 2]))]
    jobs.append({"card": bytes(card).hex(), "n": n, "after": after})
js = """
const fs=require('fs'),vm=require('vm');vm.runInThisContext(fs.readFileSync(%r,'utf8')+';globalThis.ENGINE=ENGINE');
const k=ENGINE,C=+k.CARD.value,N=+k.NOTE.value,m=()=>new Uint8Array(k.memory.buffer),hex=()=>Buffer.from(m().slice(C,C+1024)).toString('hex');
const out=JSON.parse(fs.readFileSync(0)).map(({card,n,after})=>{m().set(Buffer.from(card,'hex'),C);const before=k.look();
new Uint16Array(k.memory.buffer,N,23).set([n.second,n.source,n.speed,...n.ticks,n.vdd,n.vddq,...n.date,...[...n.by.padEnd(11)].map(c=>c.charCodeAt(0))]);
const r=k.put(),h=hex();for(const[a,x]of after)m()[C+a]^=x;const s=k.look();return{before,r,h,s,note:[...new Uint16Array(k.memory.buffer,N,23)]}});console.log(JSON.stringify(out));
""" % str(HERE / "ui" / "engine.js")
answers = json.loads(subprocess.run(["node", "-e", js], input=json.dumps(jobs).encode(), capture_output=True, check=True).stdout)
STATES = ["empty", "taken", "damaged", "changed", "contradicts", "right"]
seen, bad = {}, 0
for j, a in zip(jobs, answers):
    card, n = bytes.fromhex(j["card"]), j["n"]
    before = native.look(card)[0]
    new, why = native.put(card, n)
    after = bytearray(new or card)
    for at, x in j["after"]: after[at] ^= x
    state, got = native.look(bytes(after))
    note = [got["second"], got["source"], got["speed"], *got["ticks"], got["vdd"], got["vddq"], *got["date"], *got["by"].encode()] if got else None
    same = (before == STATES[a["before"]], WHY.get(why, 0) == a["r"], (new or card).hex() == a["h"], state == STATES[a["s"]], note is None or note == a["note"])
    if not all(same):
        bad += 1
        if bad < 4: print("DIFFERENT", same, why, a["r"], state, STATES[a["s"]], n)
    seen[why or "written"] = seen.get(why or "written", 0) + 1; seen[state] = seen.get(state, 0) + 1
print(f"{COUNT} random profiles on {len(cards)} cards, {bad} different answers. {seen}")
sys.exit(bad > 0)
