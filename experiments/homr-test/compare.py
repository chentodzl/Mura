"""Make a side-by-side page to check homr's output against the originals.

Usage:
    .venv/bin/python compare.py "results_folder/"

For every <page>.musicxml in the folder, draws the music with Verovio and puts
it next to the original image in compare.html. Also prints a short count of
what homr found (bars, notes, rests, line breaks) for each page.
"""

from __future__ import annotations

import html
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

IMAGE_EXTS = {".png", ".jpg", ".jpeg"}
STEP_NAMES = {"-2": "bb", "-1": "b", "0": "", "1": "#", "2": "x"}


@dataclass
class Summary:
    parts: int
    staves: int
    measures: int
    notes: int
    rests: int
    line_breaks: int
    key_fifths: str
    time: str
    first_pitches: list[str]


def pitch_name(note: ET.Element) -> str | None:
    """'Bb4' style name, or None for a rest."""
    pitch = note.find("pitch")
    if pitch is None:
        return None
    step = pitch.findtext("step", "?")
    alter = (pitch.findtext("alter") or "0").split(".")[0]
    octave = pitch.findtext("octave", "?")
    return f"{step}{STEP_NAMES.get(alter, '?')}{octave}"


def summarise(musicxml: Path, first_n: int = 12) -> Summary:
    root = ET.parse(musicxml).getroot()
    parts = root.findall("part")
    first = parts[0] if parts else root
    measures = first.findall("measure")
    notes = [n for p in parts for n in p.iter("note")]
    rests = sum(1 for n in notes if n.find("rest") is not None)
    breaks = sum(1 for p in first.iter("print") if p.get("new-system") == "yes")
    staves = max((int(s.text or 1) for s in root.iter("staves")), default=1)
    fifths = root.findtext(".//key/fifths", "?")
    beats = root.findtext(".//time/beats")
    beat_type = root.findtext(".//time/beat-type")
    time = f"{beats}/{beat_type}" if beats else "?"
    pitches = [name for n in first.iter("note")
               if n.find("chord") is None and (name := pitch_name(n))]
    return Summary(len(parts), staves, len(measures), len(notes) - rests, rests,
                   breaks, fifths, time, pitches[:first_n])


def find_original(musicxml: Path) -> Path | None:
    """The image homr read, by its real file name (Macs ignore case, so check the listing)."""
    for path in sorted(musicxml.parent.iterdir()):
        if path.stem == musicxml.stem and path.suffix.lower() in IMAGE_EXTS:
            return path
    return None


SHARP_ORDER = "FCGDAEB"
ACCIDENTAL_NAMES = {-2: "flat-flat", -1: "flat", 0: "natural", 1: "sharp", 2: "double-sharp"}


def key_alters(fifths: int) -> dict[str, int]:
    """Which note names the key signature raises or lowers, e.g. 2 -> F and C sharp."""
    if fifths >= 0:
        return {step: 1 for step in SHARP_ORDER[:fifths]}
    return {step: -1 for step in SHARP_ORDER[::-1][:-fifths]}


def add_accidentals(text: str) -> str:
    """Add the <accidental> marks homr leaves out, so drawings show sharps and flats.

    homr 0.7.1 gives each note's real pitch (<alter>) but no <accidental>, and
    Verovio only draws marked ones. Same rule as OpenSheetMusicDisplay: mark a
    note when its pitch differs from what the key and earlier notes in the bar
    already give that line or space.
    """
    root = ET.fromstring(text.encode())
    for part in root.iter("part"):
        key: dict[str, int] = {}
        for measure in part.iter("measure"):
            fifths = measure.findtext(".//key/fifths")
            if fifths is not None:
                key = key_alters(int(fifths))
            in_bar: dict[tuple[str, str, str], int] = {}
            for note in measure.iter("note"):
                pitch = note.find("pitch")
                if pitch is None or note.find("accidental") is not None:
                    continue
                step = pitch.findtext("step", "")
                octave = pitch.findtext("octave", "")
                staff = note.findtext("staff", "1")
                alter = round(float(pitch.findtext("alter") or 0))
                expected = in_bar.get((step, octave, staff), key.get(step, 0))
                if alter != expected and alter in ACCIDENTAL_NAMES:
                    mark = ET.Element("accidental")
                    mark.text = ACCIDENTAL_NAMES[alter]
                    after = note.find("type")
                    index = list(note).index(after) + 1 if after is not None else len(note)
                    note.insert(index, mark)
                in_bar[(step, octave, staff)] = alter
    return ET.tostring(root, encoding="unicode")


def render_svg(musicxml: Path) -> list[str]:
    """Draw the MusicXML as one SVG per page."""
    import verovio

    tk = verovio.toolkit()
    tk.setOptions({"pageWidth": 2100, "pageHeight": 2970, "scale": 40,
                   "breaks": "encoded", "footer": "none", "header": "none"})
    if not tk.loadData(add_accidentals(musicxml.read_text())):
        return []
    return [tk.renderToSVG(i) for i in range(1, tk.getPageCount() + 1)]


def build_page(folder: Path) -> tuple[str, list[tuple[str, Summary]]]:
    sections, summaries = [], []
    for xml in sorted(folder.glob("*.musicxml")):
        s = summarise(xml)
        summaries.append((xml.stem, s))
        original = find_original(xml)
        img = (f'<img src="{html.escape(original.name)}">' if original
               else "<p>No original image found</p>")
        svgs = "".join(render_svg(xml)) or "<p>Verovio could not draw this file</p>"
        facts = (f"{s.measures} bars, {s.notes} notes, {s.rests} rests, "
                 f"{s.staves} stave(s), key {s.key_fifths} fifths, time {s.time}, "
                 f"{s.line_breaks} line breaks")
        sections.append(
            f'<section><h2>{html.escape(xml.stem)}</h2><p>{facts}</p>'
            f'<div class="row"><div>{img}</div><div>{svgs}</div></div></section>')
    style = ("body{font-family:system-ui;margin:16px} .row{display:flex;gap:16px}"
             ".row>div{flex:1;min-width:0} img,svg{width:100%;height:auto;"
             "border:1px solid #ccc;background:#fff} section{margin-bottom:48px}")
    page = (f"<!DOCTYPE html><html><head><meta charset='utf-8'><title>homr check</title>"
            f"<style>{style}</style></head><body><h1>homr: original vs what it read</h1>"
            f"{''.join(sections)}</body></html>")
    return page, summaries


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    folder = Path(argv[1])
    page, summaries = build_page(folder)
    if not summaries:
        print(f"No .musicxml files in {folder}")
        return 1
    (folder / "compare.html").write_text(page)
    for name, s in summaries:
        print(f"{name}: {s.measures} bars, {s.notes} notes, {s.rests} rests, "
              f"staves {s.staves}, key {s.key_fifths}, time {s.time}, "
              f"breaks {s.line_breaks}\n  starts: {' '.join(s.first_pitches)}")
    print(f"Saved {folder / 'compare.html'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
