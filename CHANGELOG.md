# Changes

## 0.1.0, 30 December 2026

A draft for comments, like version 0.1.0 of [Open Fast Profile](https://github.com/Pactolus-Microelectronics/open-fast-profile).

- Profiles: both profiles of a card, and how each format stores the same numbers, with the real bytes
- New profile: a name, a speed, timings and a voltage. It goes on the card, or stays for the next one
- Health: every byte of the profiles. Damage five of them, and repair them from the twin format
- Text: the fast profiles of the card as a small text file, to change and to share
- Three places for a card: the [Keyway board](https://github.com/Pactolus-Microelectronics/keyway), the practice stick without a board,
  and card files of 1,024 bytes
- `engine/`: the code that calculates everything, in Rust. `src-tauri/`: the window, the serial port, saving files
- `tests/`: the whole show in a browser, with the emulated chip, or in the real program

Not tested: a cable that comes out while the program works with the real board, a second board, macOS, and a real memory stick.
Nobody has started a computer with a card that was made here.
