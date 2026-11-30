"""Draw where homr says each note is, on top of the original page.

Usage:
    .venv/bin/python overlay.py "results_folder/"

homr writes a comment like <!-- imgpos: 284, 384 --> into each note of its
MusicXML: the note's position on the page image. Murora could use these to
draw feedback straight onto the player's own PDF or photo. For each page this
saves <page>_positions.png: a ring and the pitch name at every position, so
you can see how close they land to the real notes.
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from compare import find_original

NOTE = re.compile(r"<note>(.*?)</note>", re.DOTALL)
IMGPOS = re.compile(r"<!--\s*imgpos:\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s*-->")
STEP = re.compile(r"<step>([A-G])</step>")
ALTER = re.compile(r"<alter>(-?\d+)</alter>")
OCTAVE = re.compile(r"<octave>(\d+)</octave>")
SIGNS = {-2: "bb", -1: "b", 0: "", 1: "#", 2: "x"}


@dataclass
class Position:
    x: float
    y: float
    label: str  # 'Bb3', or 'rest'


def note_positions(text: str) -> list[Position]:
    """Every note or rest that has an imgpos comment, in score order."""
    found = []
    for match in NOTE.finditer(text):
        body = match.group(1)
        pos = IMGPOS.search(body)
        if not pos:
            continue
        step = STEP.search(body)
        if step:
            alter = ALTER.search(body)
            octave = OCTAVE.search(body)
            sign = SIGNS.get(int(alter.group(1)) if alter else 0, "?")
            label = f"{step.group(1)}{sign}{octave.group(1) if octave else '?'}"
        else:
            label = "rest"
        found.append(Position(float(pos.group(1)), float(pos.group(2)), label))
    return found


def draw_positions(image: Image.Image, positions: list[Position]) -> Image.Image:
    """A copy of the page with a ring and label at each position."""
    page = image.convert("RGB")
    draw = ImageDraw.Draw(page)
    size = max(page.size)
    r = max(4, size // 250)
    font = ImageFont.load_default(size=max(10, size // 120))
    for p in positions:
        colour = (0, 120, 255) if p.label == "rest" else (230, 0, 60)
        draw.ellipse([p.x - r, p.y - r, p.x + r, p.y + r], outline=colour, width=max(2, r // 3))
        draw.text((p.x + r + 1, p.y - 3 * r), p.label, fill=colour, font=font)
    return page


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    folder = Path(argv[1])
    made = 0
    for xml in sorted(folder.glob("*.musicxml")):
        original = find_original(xml)
        if original is None:
            continue
        positions = note_positions(xml.read_text())
        out = folder / f"{xml.stem}_positions.png"
        draw_positions(Image.open(original), positions).save(out)
        print(f"{xml.stem}: {len(positions)} positions -> {out.name}")
        made += 1
    if not made:
        print(f"No MusicXML with a matching page image in {folder}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
