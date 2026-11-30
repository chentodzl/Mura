"""Tests for run_homr.py. A fake homr script stands in for the real one, so tests are fast."""

import csv
from pathlib import Path

from PIL import Image

import run_homr


def make_pdf(path: Path, pages: int) -> None:
    images = [Image.new("RGB", (200, 100), "white") for _ in range(pages)]
    images[0].save(path, save_all=True, append_images=images[1:])


def make_fake_homr(tmp_path: Path, works: bool) -> Path:
    """A shell script that acts like homr: writes <image>.musicxml, or fails."""
    script = tmp_path / "fake_homr"
    if works:
        body = 'touch "${1%.*}.musicxml"'
    else:
        body = 'echo "could not find staffs" >&2; exit 1'
    script.write_text(f"#!/bin/sh\n{body}\n")
    script.chmod(0o755)
    return script


def test_find_sheets_keeps_images_and_pdfs_only(tmp_path):
    for name in ["b.png", "a.PDF", "c.jpg", "notes.txt", "d.musicxml"]:
        (tmp_path / name).touch()
    found = [p.name for p in run_homr.find_sheets(tmp_path)]
    assert found == ["a.PDF", "b.png", "c.jpg"]


def test_pdf_becomes_one_png_per_page(tmp_path):
    pdf = tmp_path / "solo.pdf"
    make_pdf(pdf, pages=2)
    pages = run_homr.pdf_to_images(pdf, tmp_path / "pages", dpi=72)
    assert [p.name for p in pages] == ["solo_p1.png", "solo_p2.png"]
    assert all(p.exists() for p in pages)


def test_render_scale_uses_dpi_for_normal_pages():
    # Letter page (612 x 792 pt) at 300 DPI is 2550 x 3300 px, under the cap
    assert run_homr.render_scale(612, 792) == 300 / 72


def test_render_scale_caps_huge_pages():
    # A scanned page 3163 pt tall would be ~13,000 px at 300 DPI
    scale = run_homr.render_scale(2464, 3163)
    assert round(3163 * scale) == run_homr.MAX_SIDE


def test_pdf_pages_are_capped_in_size(tmp_path):
    pdf = tmp_path / "big.pdf"
    make_pdf(pdf, pages=1)  # 200 x 100 pt
    [page] = run_homr.pdf_to_images(pdf, tmp_path / "pages", dpi=300, max_side=100)
    assert Image.open(page).size == (100, 50)


def test_pages_to_scan_puts_everything_in_out_dir(tmp_path):
    sheets = tmp_path / "sheets"
    sheets.mkdir()
    photo = sheets / "photo.jpg"
    Image.new("RGB", (10, 10)).save(photo)
    pdf = sheets / "part.pdf"
    make_pdf(pdf, pages=3)
    out = tmp_path / "out"
    pages = run_homr.pages_to_scan([pdf, photo], out)
    assert [p.name for p in pages] == ["part_p1.png", "part_p2.png", "part_p3.png", "photo.jpg"]
    assert all(p.parent == out and p.exists() for p in pages)
    assert photo.exists()  # the original stays where it was


def test_pages_to_scan_does_not_copy_onto_itself(tmp_path):
    photo = tmp_path / "photo.jpg"
    Image.new("RGB", (10, 10)).save(photo)
    assert run_homr.pages_to_scan([photo], tmp_path) == [photo]


def test_run_one_success(tmp_path):
    page = tmp_path / "p1.png"
    page.touch()
    r = run_homr.run_one(page, homr=make_fake_homr(tmp_path, works=True))
    assert r.ok
    assert r.musicxml == "p1.musicxml"
    assert r.seconds >= 0
    assert r.error == ""


def test_run_one_failure_keeps_error(tmp_path):
    page = tmp_path / "p1.png"
    page.touch()
    r = run_homr.run_one(page, homr=make_fake_homr(tmp_path, works=False))
    assert not r.ok
    assert r.musicxml == ""
    assert r.error == "could not find staffs"


def test_write_results(tmp_path):
    out = tmp_path / "results.csv"
    run_homr.write_results([run_homr.Result("p1.png", 12.3, True, "p1.musicxml")], out)
    rows = list(csv.reader(out.open()))
    assert rows == [["page", "seconds", "ok", "musicxml", "error"],
                    ["p1.png", "12.3", "True", "p1.musicxml", ""]]


def test_main_with_empty_folder(tmp_path):
    assert run_homr.main(["run_homr.py", str(tmp_path)]) == 1


def test_main_writes_results_to_output_folder(tmp_path, monkeypatch):
    sheets = tmp_path / "sheets"
    sheets.mkdir()
    Image.new("RGB", (10, 10)).save(sheets / "a.png")
    monkeypatch.setattr(run_homr, "HOMR", make_fake_homr(tmp_path, works=True))
    out = tmp_path / "out"
    assert run_homr.main(["run_homr.py", str(sheets), str(out)]) == 0
    assert (out / "a.musicxml").exists()
    rows = list(csv.reader((out / "results.csv").open()))
    assert rows[1][:4] == ["a.png", rows[1][1], "True", "a.musicxml"]


def test_main_default_output_is_a_subfolder(tmp_path, monkeypatch):
    Image.new("RGB", (10, 10)).save(tmp_path / "a.png")
    monkeypatch.setattr(run_homr, "HOMR", make_fake_homr(tmp_path, works=True))
    assert run_homr.main(["run_homr.py", str(tmp_path)]) == 0
    assert (tmp_path / "homr-output" / "results.csv").exists()
