"""Export shared Geist Mono glyph geometry for the SVG renderers."""

import json
from pathlib import Path
from string import printable

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / "src/design/fonts/GeistMono-Variable.ttf"
OUTPUT = ROOT / "src/design/geist-mono-outlines.json"
WEIGHTS = (400, 500, 700)
CHARACTERS = printable[:-5] + "·–—→"


def svg_number(value):
    return f"{round(value, 2) or 0:.2f}".rstrip("0").rstrip(".")


def generate():
    with TTFont(FONT) as font:
        cmap = font.getBestCmap()
        outlines = {"unitsPerEm": font["head"].unitsPerEm, "weights": {}}
        for weight in WEIGHTS:
            glyphs = font.getGlyphSet(location={"wght": weight})
            entries = {}
            for character in CHARACTERS:
                glyph = glyphs[cmap[ord(character)]]
                pen = SVGPathPen(glyphs, ntos=svg_number)
                glyph.draw(pen)
                entries[character] = [round(glyph.width, 2), pen.getCommands()]
            outlines["weights"][str(weight)] = entries

    serialized = json.dumps(outlines, ensure_ascii=False, separators=(",", ":"))
    OUTPUT.write_text(serialized + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    generate()
