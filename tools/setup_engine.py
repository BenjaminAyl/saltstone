#!/usr/bin/env python3
"""Install the Fireplace engine with real card data (run once per machine).

`pip install git+...fireplace` is not enough: its CardDefs.xml is a Git LFS
pointer. This script clones the engine into data/ (gitignored), takes
CardDefs.xml from a pinned `hearthstone-data` wheel, and installs it editable.

Point FIREPLACE_REPO at your own fork once you have one.
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "data" / "fireplace"
REPO = os.environ.get("FIREPLACE_REPO", "https://github.com/jleclanche/fireplace.git")
REF = os.environ.get("FIREPLACE_REF", "")
DATA_BUILD = os.environ.get("HSDATA_BUILD", "36393.1")


def run(*cmd: str, **kw) -> None:
    print("+", " ".join(cmd))
    subprocess.run(cmd, check=True, **kw)


def main() -> None:
    py = sys.executable
    if not (DEST / ".git").exists():
        DEST.parent.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, "GIT_LFS_SKIP_SMUDGE": "1"}
        run("git", "clone", REPO, str(DEST), env=env)
    if REF:
        run("git", "-C", str(DEST), "checkout", REF)

    with tempfile.TemporaryDirectory() as tmp:
        run(py, "-m", "pip", "download", "--no-deps", "-d", tmp,
            f"hearthstone-data=={DATA_BUILD}")
        wheel = next(Path(tmp).glob("hearthstone_data-*.whl"))
        with zipfile.ZipFile(wheel) as z:
            data = z.read("hearthstone_data/CardDefs.xml")
    (DEST / "fireplace" / "cards" / "CardDefs.xml").write_bytes(data)
    print(f"wrote CardDefs.xml from hearthstone-data {DATA_BUILD} ({len(data) // 1_000_000} MB)")

    run(py, "-m", "pip", "install", "setuptools<81")  # fireplace imports pkg_resources
    run(py, "-m", "pip", "install", "-e", str(DEST))


if __name__ == "__main__":
    main()
