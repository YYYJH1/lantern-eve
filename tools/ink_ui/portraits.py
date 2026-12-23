#!/usr/bin/env python3
"""The portraits of the people, cut from coloured paper, as path data in a TypeScript module.

A portrait is a sheet of ink-coloured paper with windows cut in it and other papers laid behind the
windows: skin, hair, cloth, wood, brass. What is left of the sheet between two windows is the line
of the drawing. The clothes have the colours of the figure of that person on the map. A few cuts go
through all the papers, and the page shows there. The cuts are in ``papercut.py`` and the people
in ``people/``. A person has two faces, ``plain`` and ``stern``. What does not change with the mood
is written once.

    uv run python tools/ink_ui/portraits.py            write web/src/page/ui/portrait-cuts.ts
    uv run python tools/ink_ui/portraits.py --check    fail when the module is not what this makes
    uv run python tools/ink_ui/portraits.py --svg DIR  write a picture for each person and mood

The drawing is on a field of 208 by 264. The page shows it at half of that.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

try:
    from ink_ui.papercut import PAGE, PAPERS
    from ink_ui.people import PEOPLE
except ImportError:  # run as a script from another folder
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from ink_ui.papercut import PAGE, PAPERS
    from ink_ui.people import PEOPLE

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "web" / "src" / "page" / "ui" / "portrait-cuts.ts"

W, H = 208, 264


def render() -> str:
    lines = [
        "/** The portraits of the people in coloured paper, from tools/ink_ui/portraits.py. */",
        "",
        "/** The papers by name. `page`, for the page to fill, is a cut through all of them. */",
        "export const PAPERS = {",
        *(f'  {name}: "{colour}",' for name, colour in PAPERS.items()),
        "} as const;",
        "",
        "/** A piece: the paper it is cut from and its outline. */",
        'export type Piece = readonly [keyof typeof PAPERS | "page", string];',
        "",
        "/** The pieces from the lowest up: the bust, the head and hands of a mood, the rest. */",
        "export interface PortraitCuts {",
        "  readonly back: readonly Piece[];",
        "  readonly plain: readonly Piece[];",
        "  readonly stern: readonly Piece[];",
        "  readonly front: readonly Piece[];",
        "}",
        "",
        f"export const PORTRAIT_W = {W};",
        f"export const PORTRAIT_H = {H};",
        "",
        "export const PORTRAITS: Readonly<Record<string, PortraitCuts>> = {",
    ]
    for name, draw in PEOPLE.items():
        lines.append(f"  {name}: {{")
        for part, pieces in draw().items():
            lines.append(f"    {part}: [")
            lines += [f'      ["{tone}", "{d}"],' for tone, d in pieces]
            lines.append("    ],")
        lines.append("  },")
    return "\n".join([*lines, "};", ""])


def picture(name: str, mood: str, page: str) -> str:
    """One portrait as a picture of its own, for looking at it. ``page`` is the colour behind it."""
    parts = PEOPLE[name]()
    pieces = [piece for part in ("back", mood, "front") for piece in parts[part]]
    colours = {**PAPERS, PAGE: page}
    body = "".join(f'<path fill="{colours[tone]}" d="{d}"/>' for tone, d in pieces)
    head = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">'
    return f"{head}{body}</svg>\n"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Write the portraits of the people as a TypeScript module."
    )
    parser.add_argument(
        "--check", action="store_true", help="fail when the module is not what this makes"
    )
    parser.add_argument(
        "--svg", type=Path, help="write the pictures into this folder and leave the module alone"
    )
    options = parser.parse_args()
    if options.svg is not None:
        options.svg.mkdir(parents=True, exist_ok=True)
        for name in PEOPLE:
            for mood in ("plain", "stern"):
                text = picture(name, mood, PAPERS["white"])
                (options.svg / f"{name}-{mood}.svg").write_text(text, encoding="utf-8")
        return 0
    text = render()
    if options.check:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            print("not up to date, run: uv run python tools/ink_ui/portraits.py", file=sys.stderr)
            return 1
        return 0
    OUT.write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
