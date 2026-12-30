# OFP Studio

A desktop app for the fast profiles of DDR5 memory. It shows what is on the card (SPD) of a RAM stick, makes new
profiles, and writes each one three times: as Intel XMP 3.0 and AMD EXPO for the computer, and as an
[OFP profile](https://github.com/Pactolus-Microelectronics/open-fast-profile/blob/main/CARD.md) for people. That one says
who made the profile and where its numbers come from. Its seal finds accidental changes.

<img src="docs/ofp-studio.jpg" width="720" alt="OFP Studio with the profile MERT: a table shows the speed, the timings and the voltage in XMP, EXPO and OFP side by side, with the real bytes. The name stands only in XMP. Only OFP says who made the profile and on which day, and has a seal">

The presentation of 30 December 2026: [PDF](presentation/Keyway-presentation.pdf) and
[PowerPoint](presentation/Keyway-presentation.pptx). The PowerPoint has the films inside.

This is version 0.1, a draft. **It writes to the [Keyway board](https://github.com/Pactolus-Microelectronics/keyway) and to
files, and not to the RAM in your computer.** Nobody has started a computer with a card that was made here. Don't write one to
a memory stick: a wrong voltage can damage it, and a wrong card can stop the computer from starting.

## What you can do with it

- **Profiles:** see both profiles of a card, and how each format stores the same numbers, with the real bytes
- **New profile:** choose a name, a speed, timings and a voltage. Then put it on the card, or keep it for the next one
- **Health:** see every byte of the profiles, damage five of them, and repair them from the twin format. The seal shows
  if every byte is back
- **Text:** the fast profiles of the card as a small text file that you can change and share. Its format is
  [Open Fast Profile](https://github.com/Pactolus-Microelectronics/open-fast-profile)

Without a board, the app has a practice stick, and it opens card files of 1,024 bytes (`.bin`, `.spd`). A board with a CP2102
adapter is found by itself. Before the app puts a card on the board, the old one goes into the folder `old-cards` in the app's
data folder. "Damage 5 bytes", "Repair" and choosing another card don't save one. "Restore the card from before" in the menu
brings the last one back, until the app closes.

## Build it

The program needs only this folder. The tests and `build-engine.sh` need all three, side by side. You need Rust 1.88 or newer,
and on Windows the WebView2 Runtime, which Windows 11 has already.

```sh
git clone https://github.com/Pactolus-Microelectronics/open-fast-profile
git clone https://github.com/Pactolus-Microelectronics/keyway
git clone https://github.com/Pactolus-Microelectronics/ofp-studio
cd ofp-studio/src-tauri
cargo build --release
```

The program is then `target/release/ofp-studio.exe`. A build with the GNU toolchain also needs the file `WebView2Loader.dll` next to it.

| Folder | Content |
| --- | --- |
| `ui/` | The pages. `card.js` knows the bytes, `device.js` the board, the practice stick and files, `app.js` the screens |
| `engine/` | The Rust code that calculates everything: `open-fast-profile`, `keyway` and `spdr`. `build-engine.sh` makes `ui/engine.js` of it |
| `src-tauri/` | The desktop program: the window, the serial port, saving files |
| `tests/` | `ui.mjs` plays everything in a browser, with the emulated chip (`emu_server.py`), or in the real Windows program. `real.mjs` does it in the real program on Linux. `native_cross.py` compares the OFP profile with a second tool in Python |

## Tested, and not tested

On 29 December 2026, on Linux, before the last changes of that evening:

- `real.mjs` with the real firmware on QEMU's Cortex-M4: 11 steps, with the firmware before 29 December (it can't store the OFP profile) 10.
- `ui.mjs`: the whole show, 20 times with the real firmware on the emulated chip, wrong files, a too high voltage, and four window sizes.
- `native_cross.py`: 40,000 random OFP profiles on 7 cards, the same answers from Rust and Python.
- In Chrome: the cards of five other products. Three have both formats, and on two of these a repair didn't bring every byte
  back, because the maker's two formats differ a little. The seal shows it.

On Windows 11, the same day: the real program played the whole show 20 times with the practice stick, with 0 errors.
`ui.mjs --emu`: 50 times with the real firmware on the emulated chip.
`native_cross.py`: 20,000 profiles, the same answers.

With the real Keyway board and its firmware of 29 December, on Windows 11, 29 and 30 December: a script clicked through the whole
show six times in the real program (read, make a card, compare, damage five bytes, repair), and each time the seal fitted again. In
five rounds, putting a card on the board took 2 seconds, and damage and repair half a second each. The sixth was slower on purpose,
for a film. That was one board and one laptop.

Not tested: a cable that comes out while the program works with the real board, a second board, macOS, and a real memory stick.

## Licences

Apache 2.0. The practice card in `ui/start.js` is a public copy from
[ddr5-spd-recovery](https://github.com/ubihazard/ddr5-spd-recovery), MIT, copyright Ubihazard: `LICENSES/MIT-ubihazard.txt`. The
typefaces Inter and JetBrains Mono have the SIL Open Font License, in `ui/fonts/`. The engine contains
[spdr](https://github.com/The-Open-Memory-Initiative-OMI/spdr), Apache 2.0. `Cargo.lock` names the other Rust packages, each with
its own licence. In the Windows program, `serialport` and `option-ext` have the MPL 2.0. XMP is a trademark of Intel Corporation. EXPO
and AMD are trademarks of Advanced Micro Devices, Inc. This project isn't connected to, or approved by, Intel, AMD or JEDEC.
Made with AI help (Claude).
