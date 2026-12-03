# Bible Night Sky

By Michael McClanahan (@tnvolman).

Every verse of the King James Bible (1769) is a star. The 66 books lie along one spiral arm, from Genesis at the core to Revelation at the rim. Old Testament stars are gold and New Testament stars are blue. Cross-references are arcs of light between the stars.

- Drag to orbit, pinch or scroll to zoom, and tap a star to read it. Its connected verses light up, and tapping one of them flies you there.
- Search for a reference (`John 3:16`, `1 Cor 13`, `Psalm 23`) or a word (`light`). A word search lights up every verse that contains it.
- Read aloud uses the device's own speech voices and picks the most natural one available. You can change the voice in the panel.
- Deep links work too, for example `index.html#John+3:16`.
- Keyboard: Tab reaches every control, connected verse and search result; Enter or Space opens one, and Escape closes a verse.

## Run locally
    python3 -m http.server 8765    # then open http://127.0.0.1:8765/

## Data
- `data/bible.json`: 66 books, 31,102 verses.
- `data/books.json`: the book list alone (names and verses per chapter). The sky draws from it and `links.bin`, then the verse text in `bible.json` loads in the background.
- `data/links.bin`: 40,404 links, stored as uint16 triples (verseA, verseB, votes).
- `data/manifest.json`: counts, sources and checksums.

To rebuild the data, run `python3 tools/preprocess.py`. It reads its inputs from `tools/raw/`.

## Tests
    node tools/selftest.mjs        # data checks
    python3 tools/browsertest.py   # headless Chromium: counts, search, tap, mobile, console errors, screenshots

Scripture from the King James Bible (1769). Public domain.
Cross-references from OpenBible.info (CC BY), derived from the Treasury of Scripture Knowledge.
