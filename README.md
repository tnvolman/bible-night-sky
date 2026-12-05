# Bible Night Sky

By Michael McClanahan (@tnvolman).

Every verse of the King James Bible (1769) is a star. The 66 books lie along one spiral arm, from Genesis at the core to Revelation at the rim. Old Testament stars are gold and New Testament stars are blue. Cross-references are arcs of light between the stars.

- Drag to orbit, pinch or scroll to zoom, and tap a star to read it. Its connected verses light up, and tapping one of them flies you there.
- First visit: a short hint over the sky explains that every star is a verse, and that you can tap one or search a word. It goes away after the first star tap or the first search, and does not come back.
- Search for a reference (`John 3:16`, `1 Cor 13`, `Psalm 23`) or a word (`light`).
- Light up a word: a word lights every verse that contains it, part of a word too, so `light` also lights "delight" and "lightning". Tap a word in an open verse to light it the same way. The word bar under the search box shows how many verses hold the word, where it appears from Genesis to Revelation (tap the strip to open the first lit verse in that book) and its first and last verse. List shows the lit verses, Share sends a link to the word, and × clears it.
- While a word is lit, ‹ › step through the lit verses only, and Read aloud reads them one after another until you press Stop.
- Read full chapter: with a verse open, open a scrollable view of the whole chapter. The open verse is highlighted. Tap a verse number to select that star. Prev and Next move by chapter (across books too). While the chapter is open, Read aloud reads the chapter in order and can be paused or stopped. Escape or × closes it.
- Read aloud uses the device's own speech voices and picks the most natural one available. You can change the voice in the panel. On iPhone, websites can only use the standard voices; Premium voices work with Speak Screen (swipe down with two fingers).
- Deep links work too, for example `index.html#John+3:16` for a verse, `index.html?word=light` for a lit word, or `index.html?word=lamp#Psalm+119:105` for both. Like a verse link, a word link opens without the title opening.
- Keyboard: Tab reaches every control and connected verse; Enter or Space opens one. List opens the lit verses with the focus on the first one. Escape closes the list or a verse.
- Verse of the night: one well-loved verse glows a little brighter each night, the same one for everyone on the same local date, drawn from 365 popular verses (OpenBible.info memory verses, CC BY). A centered “Tonight's verse” line opens it.
- My constellation: verses you open are saved on this device (no account) and joined by faint lines in the order you first opened them. Open the list to revisit them, or clear it. Tonight's verse joins once you open it.
- The Bible Night Sky title is a control: it closes any open verse, chapter or lit word and flies the camera back to the full home sky, without replaying the opening. The Sky button still keeps a lit word lit.
- The Living Library door, verse-card link and footer link are hidden until the Library is more polished. Set `LIBRARY_LINKS` to `true` in `door.js` to show them again.
- Shared links use a night-sky preview card (`og-image.png`). A link with `?word=` uses the same card.

## Run locally
    python3 -m http.server 8765    # then open http://127.0.0.1:8765/

## Data
- `data/bible.json`: 66 books, 31,102 verses.
- `data/books.json`: the book list alone (names and verses per chapter). The sky draws from it and `links.bin`, then the verse text in `bible.json` loads in the background.
- `data/links.bin`: 40,404 links, stored as uint16 triples (verseA, verseB, votes).
- `data/manifest.json`: counts, sources and checksums.
- `data/tonight.json`: 365 well-loved verses for Tonight's verse, based on OpenBible.info's 750 Memory Verses (CC BY 3.0), ranked by popularity. The file records the source, the range choices, and the verses that were skipped.

To rebuild the data, run `python3 tools/preprocess.py`. It reads its inputs from `tools/raw/`.

## Tests
    node tools/selftest.mjs        # data checks
    node tools/doortest.mjs        # the Library door links
    node tools/wordtest.mjs        # light up a word: matching, walking, marks, word links
    node tools/chaptertest.mjs     # full chapter: bounds, titles, previous and next across books
    node tools/voicetest.mjs      # Read aloud voice picker: hide novelty voices, drop duplicate names; honest iPhone hint
    node tools/nighttest.mjs      # tonight's verse: 365 loved verses, date seed, citation form
    node tools/constellationtest.mjs # my constellation: save, order, clear
    node tools/sharetest.mjs      # share card: Open Graph and Twitter tags, 1200×630 image
    python3 tools/browsertest.py   # headless Chromium (and WebKit for the home screen app return): counts, search, tap, light up a word, phones, keyboard, console errors, screenshots

Scripture from the King James Bible (1769). Public domain.
Cross-references from OpenBible.info (CC BY 4.0), derived from the Treasury of Scripture Knowledge. Tonight's verses from OpenBible.info's 750 Memory Verses (CC BY 3.0).
