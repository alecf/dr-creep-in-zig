# Dr. Creep in Zig

An art project in software archaeology: the 1984 Commodore 64 game
**The Castles of Dr. Creep** (Ed Hobbs, Broderbund), taken apart byte by
byte, and rebuilt in Zig.

**[Play it in your browser](https://alecf.github.io/dr-creep-in-zig/play/)**:
no download, no disk needed. ·
**[Read the tutorial](https://alecf.github.io/dr-creep-in-zig/tutorial/)**

![Three screens from the Training Castle: the title, "Mummy in a Storm" and "Under Fire"](docs/images/training-castle.png)

The project has two halves, and it's worth being exact about which part
is Zig:

1. **The original game, on a Zig emulator.** The unmodified 1984 game
   runs on a C64 emulator written from scratch in Zig (6502, VIC-II,
   CIAs), natively and as WebAssembly. The game's own code is still the
   original 6502 machine code. The emulator has a *lift table* that lets
   Zig functions replace the game's routines one at a time, but so far it
   only stands in for the KERNAL disk routines. Porting the engine itself
   routine by routine (M6 below) hasn't started. You need your own disk
   image to play this half (see [Getting the game](#getting-the-game)).
2. **A remake, all in Zig.** The [tutorial](site/) builds a Dr. Creep-style
   game from an empty file, every line in Zig, for the *Comet 64*, an
   imaginary 1984 home computer. It follows the 1984 game's rules and
   castle file format, but the code, castle, art, text and music are this
   project's own. Its finished game, the **Training Castle**, is what the
   Play link above runs.

**Status**: the original boots and is *playable* on the emulator: intro,
menus, castle map, rooms, player movement, the works. There's no sound
yet (the SID's registers are modelled, but nothing is synthesized). The
tutorial is complete through Chapter 11 and the Epilogue, and its game
has sound.

## The website

`site/build-pages.sh` builds the GitHub Pages site: the homepage, the
Training Castle at `/play/`, the tutorial from `site/` at `/tutorial/`,
and the original game at `/game/`, where players load their own `.d64`
in the browser. `.github/workflows/pages.yml` deploys it on every push
to `main`. It needs Zig 0.16, Python 3.11+ and
`pip install -r site/requirements.txt`.

## Building

You need **Zig 0.16.x** (0.15 and earlier won't build it; the 0.16 standard
library changed file I/O and containers). Python 3 runs the tools.

| command | what | platforms |
|---|---|---|
| `zig build test` | core unit tests (CPU, banking) | anywhere Zig runs |
| `zig build headless -- …` | the headless runner (frame dumps, scripted input) | macOS, Linux |
| `zig build wasm` | `web/creep.wasm`, the browser build | anywhere (CI builds it on Ubuntu) |
| `zig build run` | the native window (sokol) | macOS (Metal). Linux should work through sokol's OpenGL backend with X11/GL/ALSA dev packages installed, but it's untested |
| `site/build-pages.sh` | the whole website | macOS, Linux (CI) |

Plain `zig build` builds everything, the native app included. On Linux
without the X11/GL headers, build just what you need (`zig build test`,
`zig build wasm`).

To try the browser build locally, serve `web/` with any static server and
symlink `web/extracted` to your extracted game files.

The tutorial's checkpoints (`site/code/`) are separate Zig projects, each
with its own `zig build`, `zig build test` and `zig build wasm`.

## Getting the game

The game is still under copyright, and this repo includes none of it:
no disk image, no game files, and no disassembly listing. You need your own
D64 disk image of The Castles of Dr. Creep (174,848 bytes). The one this
project was developed against is a widely circulated image with the copy
protection already removed; `tools/descramble.py` documents what that
protection did. Place it at `roms/castles of dr creep.d64`. Then:

```
python3 tools/d64.py extract "roms/castles of dr creep.d64" extracted/
./tools/disassemble.sh
```

For the boot menu's stock font, the C64 character ROM is loaded from a VICE
installation if present (`brew install vice`), or from `roms/chargen.bin`.
Everything else — KERNAL, BASIC — is *not needed*: the game banks out all
ROM and this project intercepts its disk I/O directly (see below).

Then boot it headless, with scripted joystick input, and look at the frames:

```
zig build headless -- --frames 9000 --dump-every 500 \
    --press 1400:f:10 --press 2400:f:10 --press 3400:f:10 --press 5000:f:10
# frames/frame_*.ppm now hold the intro, menu, castle map and gameplay
```

## How it works

### The pipeline

1. **Extract** — `tools/d64.py` parses the 1541 filesystem: 31 files — the
   engine (`object`, loaded at $0800), a boot loader, a title bitmap, 9 music
   files, and per-castle level data (`z*`) + save files (`y*`).
2. **Disassemble** — `tools/dis6502.py` is a recursive-descent tracer: it
   proves code reachable from entry points instead of guessing, currently
   covering 72.7% of the engine as code (the rest is graphics/table data).
   `tools/descramble.py` first undoes a copy-protection XOR on four vector
   table bytes (the disk stores them scrambled; the game fixes them at boot
   using digits read from the floppy drive's error channel; the disk image
   this was developed against already has the protection removed).
   Routine names in the generated `disasm/object.s` come from
   `disasm/annotations.json`
   — 147 routines identified by cross-referencing
   [segrax/DrCreep](https://github.com/segrax/DrCreep), Robert Crossfield's
   2010 C++ reverse-engineering of this same binary.
3. **Run / lift** — `src/core/` is a C64 machine model in Zig: a full
   documented-opcode 6502 (`cpu6502.zig`), memory/banking/VIC/SID/CIA model
   (`machine.zig`), and a per-frame VIC-II renderer (`vic.zig`). The core
   mechanism is the **lift table** (`Machine.hooks`): native Zig functions
   keyed by 6502 PC. Today it implements the KERNAL disk API
   (`kernal.zig` — files served from memory, directory listings synthesized
   in 1541 format); tomorrow it replaces game routines one at a time until
   the whole engine is Zig. Every lifted routine can be differential-tested
   against the interpreter.

### Things learned from the binary

- The game runs with **all ROM banked out** ($01 = $05) and its own hardware
  IRQ vector at $0A82 (raster-split driven: sprite DMA, input scan, music).
- The engine is a **bytecode machine**: castles are data files interpreted
  by per-object-type handlers dispatched from a vector table at $0842 —
  doors, keys, forcefields, mummies, matter transmitters, trapdoors,
  conveyors, Frankensteins, lightning machines, ray guns.
- The options menu is opened by the **RUN/STOP key** — discovered the hard
  way when emulated joystick input accidentally held bits 5–7 of the CIA
  port low and the game kept "pressing" RUN/STOP forever.
- The castle menu's order comes from the **disk directory order**
  (`extracted/manifest.txt` preserves it).

## Repo layout

```
tools/       d64.py (disk images), dis6502.py (disassembler),
             descramble.py (protection), disassemble.sh (reproduce)
disasm/      annotations.json (routine names and notes); the assembly
             itself is generated locally from your disk, not committed
docs/        analysis: memory-map, castle/graphics/music formats, plans/
src/core/    cpu6502, machine (+lift table), vic renderer, kernal stubs
src/         headless.zig — verification harness (PPM frame dumps,
             scripted joystick input)
site/        the website: tutorial chapters, checkpoints (site/code/),
             the Play page, the 1984 player page
frames/      headless frame dumps (gitignored)
roms/        your game disk goes here (gitignored)
extracted/   files pulled out of the d64 (gitignored, regenerable)
reference/   prior-art clones for study (gitignored)
```

## Roadmap

- [x] M0 tooling, extraction, repo scaffolding
- [x] M1 traced + annotated disassembly of the engine
- [x] M3 headless emulation core boots the game (VICE-class behavior for
      this one program, no Commodore ROMs required)
- [x] M5 playable via core (input + render; verified by scripted runs)
- [x] M4 platform shells:
      `zig build && ./zig-out/bin/creep` — native macOS window (Metal via
      sokol); `zig build wasm` then serve `web/` — browser build
      (wasm32-freestanding, no emscripten; symlink `web/extracted` to your
      extracted game files)
- [x] The tutorial: a Dr. Creep-style game built from scratch in Zig,
      eleven chapters and an epilogue, playable at every checkpoint
- [ ] M2 asset decoding: castle format renderer, sprite/charset extraction
- [ ] M6 progressive lift: replace engine routines with Zig, with
      differential tests; SID audio; the dynamic-modification playground

## About the copyrighted parts

*Not legal advice; this is what the project does and why.*

- **Not distributed:** the disk image, the game's files, the game's code
  in any form (binary or disassembled), its graphics, music and castle
  data. The `/game/` page runs only a disk you load yourself, and the
  disk never leaves your browser.
- **Distributed:** this project's own code (the emulator, the tools, the
  tutorial and its game) and its own analysis: routine names and notes
  (`disasm/annotations.json`) and format write-ups (`docs/`), which quote
  a few bytes here and there to explain a format.
- **The disassembly is a local build product.** `./tools/disassemble.sh`
  regenerates the full annotated listing from your own disk in a few
  seconds, so anyone with the game can study it, without this repo
  republishing Broderbund's code.
- **The tutorial's game is a remake, not a copy.** It shares the 1984
  game's rules and file format (so real castles load into it), but none of
  its code, art, text, rooms or music.

If you hold rights to the game and want something changed, please open
an issue.

## Credits & license

- Original game: Ed Hobbs / Broderbund Software (1984).
- [segrax/DrCreep](https://github.com/segrax/DrCreep) (GPLv3) — invaluable
  prior reverse-engineering, used as reference for identifying routines.
- [VICE](https://vice-emu.sourceforge.io/) — ground-truth emulator and
  GPL-distributed character ROM.
- This repo's code: **GPLv3** ([LICENSE](LICENSE)), which keeps the
  reference-derived understanding honest. The Castles of Dr. Creep remains
  copyright its owners, and none of it is distributed here.
