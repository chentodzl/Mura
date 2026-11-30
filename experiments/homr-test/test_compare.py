"""Tests for compare.py, using a tiny hand-written MusicXML file."""

import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

import compare

SMALL_SCORE = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Sax</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>-2</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef></attributes>
      <note><pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch>
        <duration>1</duration><type>quarter</type></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration></note>
      <note><chord/><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration></note>
      <note><rest/><duration>2</duration></note>
    </measure>
    <measure number="2">
      <print new-system="yes"/>
      <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch>
        <duration>4</duration><type>whole</type></note>
    </measure>
  </part>
</score-partwise>
"""


def write_score(folder: Path, name: str = "page") -> Path:
    path = folder / f"{name}.musicxml"
    path.write_text(SMALL_SCORE)
    return path


def test_summarise_counts_what_homr_found(tmp_path):
    s = compare.summarise(write_score(tmp_path))
    assert (s.parts, s.measures, s.notes, s.rests) == (1, 2, 4, 1)
    assert s.line_breaks == 1
    assert (s.key_fifths, s.time) == ("-2", "4/4")


def test_first_pitches_skip_chord_notes_and_rests(tmp_path):
    s = compare.summarise(write_score(tmp_path))
    assert s.first_pitches == ["Bb4", "C5", "F#4"]


def test_find_original_matches_any_image_case(tmp_path):
    xml = write_score(tmp_path, "Sax Photo")
    assert compare.find_original(xml) is None
    Image.new("RGB", (5, 5)).save(tmp_path / "Sax Photo.JPG")
    assert compare.find_original(xml) == tmp_path / "Sax Photo.JPG"


ONE_BAR = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Sax</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><key><fifths>FIFTHS</fifths></key>
      <time><beats>4</beats><beat-type>4</beat-type></time>
      <clef><sign>G</sign><line>2</line></clef></attributes>
    NOTES
  </measure></part>
</score-partwise>
"""


def bar(notes: list[tuple[str, int, int]], fifths: int = 0) -> str:
    """A one-bar score, notes given as (step, octave, alter), written in homr's style."""
    xml = "".join(
        f"<note><pitch><step>{s}</step><octave>{o}</octave>"
        + (f"<alter>{a}</alter>" if a else "")
        + "</pitch><duration>1</duration><type>quarter</type></note>"
        for s, o, a in notes)
    return ONE_BAR.replace("FIFTHS", str(fifths)).replace("NOTES", xml)


def marks(text: str) -> list[str | None]:
    root = ET.fromstring(compare.add_accidentals(text).encode())
    return [n.findtext("accidental") for n in root.iter("note")]


def test_key_alters():
    assert compare.key_alters(2) == {"F": 1, "C": 1}
    assert compare.key_alters(-3) == {"B": -1, "E": -1, "A": -1}
    assert compare.key_alters(0) == {}


def test_flat_gets_a_mark_then_carries_through_the_bar():
    # Bb, Bb again (no mark), then B natural (needs a natural sign)
    assert marks(bar([("B", 4, -1), ("B", 4, -1), ("B", 4, 0)])) == ["flat", None, "natural"]


def test_key_signature_notes_need_no_mark():
    # In D major F# and C# are in the key; F natural needs a natural sign
    assert marks(bar([("F", 4, 1), ("C", 5, 1), ("F", 4, 0)], fifths=2)) == [None, None, "natural"]


def test_same_note_in_another_octave_is_marked_again():
    assert marks(bar([("E", 4, -1), ("E", 5, -1)])) == ["flat", "flat"]


def test_mark_goes_after_type_like_musicxml_wants():
    root = ET.fromstring(compare.add_accidentals(bar([("B", 4, -1)])).encode())
    tags = [child.tag for child in root.find(".//note")]
    assert tags.index("accidental") == tags.index("type") + 1


def flat_is_drawn(svg: str) -> bool:
    """Verovio leaves an empty accid group for an unmarked flat, and puts a glyph in a drawn one."""
    return 'class="accid">' in svg and "<use" in svg.split('class="accid">')[1][:200]


def test_render_svg_draws_homr_flats(tmp_path):
    xml = tmp_path / "homr.musicxml"
    xml.write_text(bar([("B", 3, -1)]))
    [svg] = compare.render_svg(xml)
    assert flat_is_drawn(svg)


def test_without_marks_verovio_hides_the_flat(tmp_path, monkeypatch):
    # Shows why add_accidentals is needed
    xml = tmp_path / "homr.musicxml"
    xml.write_text(bar([("B", 3, -1)]))
    monkeypatch.setattr(compare, "add_accidentals", lambda text: text)
    [svg] = compare.render_svg(xml)
    assert not flat_is_drawn(svg)


def test_render_svg_draws_the_score(tmp_path):
    svgs = compare.render_svg(write_score(tmp_path))
    assert len(svgs) == 1
    assert svgs[0].lstrip().startswith(("<svg", "<?xml"))


def test_main_writes_compare_page(tmp_path):
    write_score(tmp_path, "a")
    Image.new("RGB", (5, 5)).save(tmp_path / "a.png")
    assert compare.main(["compare.py", str(tmp_path)]) == 0
    page = (tmp_path / "compare.html").read_text()
    assert '<img src="a.png">' in page
    assert "2 bars, 4 notes, 1 rests" in page


def test_main_with_no_results(tmp_path):
    assert compare.main(["compare.py", str(tmp_path)]) == 1
