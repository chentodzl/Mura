"""Run homr on every sheet in a folder and time each page.

Usage:
    .venv/bin/python run_homr.py sheets/ [output_folder/]

PDFs are split into one PNG per page first, because homr reads images.
Page images, homr's MusicXML and results.csv (time per page, whether it
worked) go to the output folder (sheets/homr-output/ if none is given).
"""

from __future__ import annotations

import csv
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

IMAGE_EXTS = {".png", ".jpg", ".jpeg"}
PDF_EXT = ".pdf"
HOMR = Path(__file__).parent / ".venv" / "bin" / "homr"
PDF_DPI = 300  # sharp enough for small notes, like a good scan
MAX_SIDE = 3500  # px; scanned PDFs can have huge pages, and bigger images only slow homr


@dataclass
class Result:
    page: str
    seconds: float
    ok: bool
    musicxml: str
    error: str = ""


def find_sheets(folder: Path) -> list[Path]:
    """Images and PDFs in the folder, sorted so runs are repeatable."""
    exts = IMAGE_EXTS | {PDF_EXT}
    return sorted(p for p in folder.iterdir() if p.suffix.lower() in exts)


def render_scale(width_pt: float, height_pt: float, dpi: int = PDF_DPI,
                 max_side: int = MAX_SIDE) -> float:
    """Zoom for rendering a page: the DPI, but never past max_side pixels."""
    return min(dpi / 72, max_side / max(width_pt, height_pt))


def pdf_to_images(pdf: Path, out_dir: Path, dpi: int = PDF_DPI,
                  max_side: int = MAX_SIDE) -> list[Path]:
    """Save each PDF page as a PNG and return their paths."""
    import pypdfium2 as pdfium

    out_dir.mkdir(parents=True, exist_ok=True)
    doc = pdfium.PdfDocument(pdf)
    paths = []
    try:
        for i in range(len(doc)):
            page = doc[i]
            width, height = page.get_size()
            scale = render_scale(width, height, dpi=dpi, max_side=max_side)
            image = page.render(scale=scale).to_pil()
            path = out_dir / f"{pdf.stem}_p{i + 1}.png"
            image.save(path)
            paths.append(path)
    finally:
        doc.close()
    return paths


def pages_to_scan(sheets: list[Path], out_dir: Path) -> list[Path]:
    """Turn the sheet list into page images inside out_dir.

    homr writes its MusicXML next to the image, so images from elsewhere are
    copied into out_dir to keep every result together.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    pages: list[Path] = []
    for sheet in sheets:
        if sheet.suffix.lower() == PDF_EXT:
            pages.extend(pdf_to_images(sheet, out_dir))
        else:
            target = out_dir / sheet.name
            if target.resolve() != sheet.resolve():
                shutil.copy2(sheet, target)
            pages.append(target)
    return pages


def run_one(page: Path, homr: Path | None = None) -> Result:
    """Run homr on one page image and time it."""
    start = time.perf_counter()
    proc = subprocess.run([str(homr or HOMR), str(page)], check=False, capture_output=True, text=True)
    seconds = time.perf_counter() - start
    musicxml = page.with_suffix(".musicxml")
    ok = proc.returncode == 0 and musicxml.exists()
    error = "" if ok else (proc.stderr.strip().splitlines() or ["no output file"])[-1]
    return Result(page.name, round(seconds, 1), ok, musicxml.name if ok else "", error)


def write_results(results: list[Result], path: Path) -> None:
    with path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["page", "seconds", "ok", "musicxml", "error"])
        for r in results:
            writer.writerow([r.page, r.seconds, r.ok, r.musicxml, r.error])


def main(argv: list[str]) -> int:
    if len(argv) not in (2, 3):
        print(__doc__)
        return 2
    folder = Path(argv[1])
    out_dir = Path(argv[2]) if len(argv) == 3 else folder / "homr-output"
    pages = pages_to_scan(find_sheets(folder), out_dir)
    if not pages:
        print(f"No PNG, JPG or PDF files in {folder}")
        return 1

    results = []
    for page in pages:
        print(f"Reading {page.name} ...", flush=True)
        r = run_one(page)
        print(f"  {'done' if r.ok else 'FAILED'} in {r.seconds} s {r.error}")
        results.append(r)

    out = out_dir / "results.csv"
    write_results(results, out)
    ok_times = [r.seconds for r in results if r.ok]
    if ok_times:
        print(f"\n{len(ok_times)}/{len(results)} pages worked, "
              f"average {sum(ok_times) / len(ok_times):.1f} s per page")
    print(f"Results saved to {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
