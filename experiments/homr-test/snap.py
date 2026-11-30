"""Move homr's rough note positions onto the real noteheads on the page.

Usage:
    .venv/bin/python snap.py "results_folder/"

homr's <!-- imgpos --> comments are rough (they come from where its reading
model was "looking"), so only about half sit right on their note. homr's first
stage also finds every notehead's exact outline. This pairs the two:

1. By distance: closest pairs first, each notehead used once, up to 2 noteheads away.
2. By score order: notes still left over between two paired notes take the
   unused noteheads lying between those two, left to right, if the counts match.

For each page it prints how many notes were placed and saves <page>_snapped.png:
green = placed on a notehead, red = left where homr said.
"""

from __future__ import annotations

import contextlib
import io
import itertools
import sys
from pathlib import Path

from PIL import Image, ImageDraw

from compare import find_original
from overlay import note_positions

Point = tuple[float, float]
MAX_SNAP = 2.0  # noteheads
STAFF_REACH = 8.0  # noteheads above or below two neighbours that still counts as their line


def _distance(a: Point, b: Point) -> float:
    return float(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5)


def snap(positions: list[Point], heads: list[Point], head_size: float,
         max_snap: float = MAX_SNAP) -> list[Point | None]:
    """The notehead for each position (in score order), or None if none fits."""
    placed: dict[int, int] = {}
    used: set[int] = set()

    pairs = sorted((_distance(p, h) / head_size, i, j)
                   for i, p in enumerate(positions) for j, h in enumerate(heads))
    for dist, i, j in pairs:
        if dist > max_snap:
            break
        if i not in placed and j not in used:
            placed[i] = j
            used.add(j)

    order = sorted(placed)
    for a, b in itertools.pairwise(order):
        gap = list(range(a + 1, b))
        (xa, ya), (xb, yb) = heads[placed[a]], heads[placed[b]]
        if not gap or xb <= xa:  # nothing missing, or the two are on different lines
            continue
        middle_y = (ya + yb) / 2
        free = sorted((j for j, (x, y) in enumerate(heads) if j not in used
                       and xa < x < xb and abs(y - middle_y) < STAFF_REACH * head_size),
                      key=lambda j: heads[j][0])
        if len(free) == len(gap):
            for i, j in zip(gap, free):
                placed[i] = j
                used.add(j)

    return [heads[placed[i]] if i in placed else None for i in range(len(positions))]


def find_noteheads(image: Path) -> tuple[list[Point], float]:
    """Every notehead homr's first stage finds, in page pixels, and the usual notehead size."""
    from homr.main import ProcessingConfig, detect_single_staffs

    config = ProcessingConfig(
        enable_debug=False, enable_cache=False, write_staff_positions=False,
        read_staff_positions=False, selected_staff=-1, transformer_use_gpu=False,
        segnet_use_gpu=True,  # the model homr's own command uses on this Mac
        coreml_encoder=False, title_detection=False)
    with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
        found = detect_single_staffs(str(image), config)
    to_page = found.to_input_image
    heads = [to_page(note.center) for note in found.notes]
    scale = (to_page((100, 0))[0] - to_page((0, 0))[0]) / 100
    sizes = sorted(min(note.box.box[1]) for note in found.notes)
    head_size = sizes[len(sizes) // 2] * scale if sizes else 10.0
    return heads, head_size


def draw_snapped(image: Image.Image, positions: list[Point], snapped: list[Point | None],
                 head_size: float) -> Image.Image:
    page = image.convert("RGB")
    draw = ImageDraw.Draw(page)
    r = max(4.0, head_size * 0.8)
    width = max(2, int(r / 3))
    for pos, head in zip(positions, snapped):
        x, y = head or pos
        colour = (0, 170, 60) if head else (230, 0, 60)
        draw.ellipse([x - r, y - r, x + r, y + r], outline=colour, width=width)
    return page


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    folder = Path(argv[1])
    for xml in sorted(folder.glob("*.musicxml")):
        original = find_original(xml)
        if original is None:
            continue
        positions = [(p.x, p.y) for p in note_positions(xml.read_text()) if p.label != "rest"]
        heads, head_size = find_noteheads(original)
        snapped = snap(positions, heads, head_size)
        done = sum(1 for s in snapped if s)
        print(f"{xml.stem}: placed {done}/{len(positions)} notes ({done / max(1, len(positions)):.0%})")
        draw_snapped(Image.open(original), positions, snapped, head_size).save(
            folder / f"{xml.stem}_snapped.png")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
