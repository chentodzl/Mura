"""Run homr on every sheet in a folder and time each page.

Usage:
    .venv/bin/python run_homr.py sheets/

PDFs are split into one PNG per page first, because homr reads images.
Results (time per page, whether it worked) go to results.csv.
"""

from __future__ import annotations

import csv
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

IMAGE_EXTS = {".png", ".jpg", ".jpeg"}
PDF_EXT = ".pdf"
HOMR = Path(__file__).parent / ".venv" / "bin" / "homr"
PDF_DPI = 300  # sharp enough for small notes, like a good scan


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


def pdf_to_images(pdf: Path, out_dir: Path, dpi: int = PDF_DPI) -> list[Path]:
    """Save each PDF page as a PNG and return their paths."""
    import pypdfium2 as pdfium

    out_dir.mkdir(parents=True, exist_ok=True)
    doc = pdfium.PdfDocument(pdf)
    paths = []
    try:
        for i in range(len(doc)):
            image = doc[i].render(scale=dpi / 72).to_pil()
            path = out_dir / f"{pdf.stem}_p{i + 1}.png"
            image.save(path)
            paths.append(path)
    finally:
        doc.close()
    return paths


def pages_to_scan(sheets: list[Path], pages_dir: Path) -> list[Path]:
    """Turn the sheet list into a list of page images."""
    pages: list[Path] = []
    for sheet in sheets:
        if sheet.suffix.lower() == PDF_EXT:
            pages.extend(pdf_to_images(sheet, pages_dir))
        else:
            pages.append(sheet)
    return pages


def run_one(page: Path, homr: Path = HOMR) -> Result:
    """Run homr on one page image and time it."""
    start = time.perf_counter()
    proc = subprocess.run([str(homr), str(page)], check=False, capture_output=True, text=True)
    seconds = time.perf_counter() - start
    musicxml = page.with_suffix(".musicxml")
    ok = proc.returncode == 0 and musicxml.exists()
    error = "" if ok else (proc.stderr.strip().splitlines() or ["no output file"])[-1]
    return Result(page.name, round(seconds, 1), ok, str(musicxml) if ok else "", error)


def write_results(results: list[Result], path: Path) -> None:
    with path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["page", "seconds", "ok", "musicxml", "error"])
        for r in results:
            writer.writerow([r.page, r.seconds, r.ok, r.musicxml, r.error])


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    folder = Path(argv[1])
    pages = pages_to_scan(find_sheets(folder), folder / "pages")
    if not pages:
        print(f"No PNG, JPG or PDF files in {folder}")
        return 1

    results = []
    for page in pages:
        print(f"Reading {page.name} ...", flush=True)
        r = run_one(page)
        print(f"  {'done' if r.ok else 'FAILED'} in {r.seconds} s {r.error}")
        results.append(r)

    out = folder / "results.csv"
    write_results(results, out)
    ok_times = [r.seconds for r in results if r.ok]
    if ok_times:
        print(f"\n{len(ok_times)}/{len(results)} pages worked, "
              f"average {sum(ok_times) / len(ok_times):.1f} s per page")
    print(f"Results saved to {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
