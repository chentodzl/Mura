"""Tests for overlay.py (reading homr's note positions) and snap.py (placing them on noteheads)."""

from PIL import Image

import overlay
import snap

HOMR_NOTES = (
    "<note><pitch><step>B</step><alter>-1</alter><octave>3</octave></pitch>"
    "<duration>1</duration><!-- imgpos: 284, 384 --></note>"
    "<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>"
    "<note><rest /><duration>2</duration><!-- imgpos: 400.5, 390 --></note>"
    "<note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch>"
    "<!-- imgpos: 500, 300 --></note>"
)


def test_note_positions_reads_pitch_and_place():
    found = overlay.note_positions(HOMR_NOTES)
    assert [(p.x, p.y, p.label) for p in found] == [
        (284, 384, "Bb3"), (400.5, 390, "rest"), (500, 300, "F#5")]


def test_notes_without_a_position_are_skipped():
    assert len(overlay.note_positions(HOMR_NOTES)) == 3  # the C4 has no imgpos


def test_draw_positions_keeps_page_size(tmp_path):
    page = Image.new("L", (600, 500), 255)
    drawn = overlay.draw_positions(page, overlay.note_positions(HOMR_NOTES))
    assert drawn.size == (600, 500)
    around_note = drawn.crop((274, 374, 295, 395)).getcolors()
    assert len(around_note) > 1  # a ring was drawn, not just white page


# snap: noteheads 10 px tall in these tests

def test_close_positions_move_onto_their_noteheads():
    heads = [(100, 50), (130, 52)]
    assert snap.snap([(104, 47), (126, 55)], heads, 10) == heads


def test_each_notehead_is_used_once():
    # Both positions are nearest to the first head; the second one gets the other head
    assert snap.snap([(100, 50), (103, 50)], [(101, 50), (118, 50)], 10) == [(101, 50), (118, 50)]


def test_far_positions_are_left_alone():
    assert snap.snap([(100, 50)], [(160, 50)], 10) == [None]


def test_gaps_are_filled_in_score_order():
    # The middle two positions landed far below their notes (like high ledger-line notes)
    heads = [(100, 50), (130, 20), (160, 25), (190, 50)]
    positions = [(100, 50), (120, 90), (150, 90), (190, 50)]
    assert snap.snap(positions, heads, 10) == heads


def test_gap_is_left_when_counts_do_not_match():
    heads = [(100, 50), (130, 20), (160, 25), (190, 50)]
    positions = [(100, 50), (120, 90), (190, 50)]  # one missing note, two free heads
    assert snap.snap(positions, heads, 10)[1] is None


def test_gap_filling_does_not_cross_to_the_next_line():
    # Last note of line 1 and first note of line 2: x goes backwards
    heads = [(900, 50), (100, 250), (500, 150)]
    positions = [(900, 50), (480, 400), (100, 250)]
    assert snap.snap(positions, heads, 10)[1] is None


def test_draw_snapped_marks_placed_and_missed(tmp_path):
    page = Image.new("RGB", (300, 200), (255, 255, 255))
    drawn = snap.draw_snapped(page, [(50, 50), (200, 100)], [(52, 50), None], 10)
    assert drawn.getpixel((52 + 8, 50))[1] > 100  # green ring on the placed note
    assert drawn.getpixel((200 + 8, 100))[0] > 200 and drawn.getpixel((208, 100))[1] < 50  # red
