# BAWK terminal artwork

Preview the header in a dark UTF-8 terminal with true color. These commands run from the repository root and require no dependencies.

```sh
cat glyph/terminal/BAWK-lockup.ans
cat glyph/terminal/BAWK-chicken.ans
```

Use the `-2x.ans` versions in a wide terminal. The regular header uses a 76 × 9 grid.

| Drawing | Grid | Editable project | SVG |
| --- | --- | --- | --- |
| Chicken | 10 × 10 | [On black](BAWK-chicken-black.gdc) · [Transparent](BAWK-chicken.gdc) | [Chicken](../art/BAWK-chicken.svg) |
| BAWK | 28 × 8 | [On black](BAWK-wordmark-black.gdc) · [Transparent](BAWK-wordmark.gdc) | [Wordmark](../art/BAWK-wordmark.svg) |
| Combined | 38 × 10 | [On black](BAWK-lockup-black.gdc) · [Transparent](BAWK-lockup.gdc) | [Full logo](../art/BAWK-lockup.svg) |

## Edit in Glyph Drawing Club

Save your current work, then choose **Save → Load from file** in [Glyph Drawing Club](https://glyphdrawing.club/) and open a `.gdc` file. To add tiles, drag [BAWK Tiles.otf](BAWK-Tiles.otf) into the editor. The [placement sheet](placements.csv) lists the layer, cell, glyph and transformations. The swatches below use one-based row and column numbers.

| Ink | Row | Column | Hex |
| --- | ---: | ---: | --- |
| Body and letters | 1 | 9 | `#FFEFD1` |
| Comb | 7 | 7 | `#DB2419` |
| Eyes and background | 1 | 1 | `#000000` |
| Beak | 3 | 8 | `#F39122` |

## Update the CLI

The editor projects and exports are reference copies. To change the live header, update [the chicken and palette](../src/tiles.mjs) or [the letters](../src/type.mjs). From the repository root, regenerate the terminal cells and check the result.

```sh
node tools/mark.mjs
node tools/mark.mjs --check
node --test tests/mark.test.mjs
```

The CLI reads the generated [mark](../../src/mark.mjs). It loads no font or external drawing tool during chat.
