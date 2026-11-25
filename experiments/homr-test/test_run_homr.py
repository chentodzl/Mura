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


def test_pages_to_scan_mixes_pdfs_and_images(tmp_path):
    photo = tmp_path / "photo.jpg"
    Image.new("RGB", (10, 10)).save(photo)
    pdf = tmp_path / "part.pdf"
    make_pdf(pdf, pages=3)
    pages = run_homr.pages_to_scan([pdf, photo], tmp_path / "pages")
    assert [p.name for p in pages] == ["part_p1.png", "part_p2.png", "part_p3.png", "photo.jpg"]


def test_run_one_success(tmp_path):
    page = tmp_path / "p1.png"
    page.touch()
    r = run_homr.run_one(page, homr=make_fake_homr(tmp_path, works=True))
    assert r.ok
    assert r.musicxml.endswith("p1.musicxml")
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
