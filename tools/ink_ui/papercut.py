"""Coloured papers, and the cuts a pair of scissors makes in them.

A piece is a paper and its outline: a path of M, L, Q, C and Z in absolute numbers. ``laid`` puts
pieces where they belong. The cuts are crescents that start and end in a point, rows of teeth,
petals and scales of waves. The parts that people share are here too: an eye, a cheek, a hand
round a stick, a hand held up, a sleeve, and the water under every bust.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterable

PAGE = "page"
"""What a cut through all the papers shows: the page the portrait lies on."""

INK = "ink"
PAPERS: dict[str, str] = {
    INK: "#392f41",
    "white": "#f3f9f1",
    "ivory": "#eedeb0",
    "eye": "#f2f2e1",
    "skin": "#e8d7be",
    "neck": "#e0c6b0",
    "tan": "#dfb98f",
    "tan_neck": "#cb9f76",
    "blush": "#d3a697",
    "tan_blush": "#cc8a69",
    "rouge": "#9d2933",
    "grey_hair": "#aab9be",
    "sheen": "#6d6877",
    "gold": "#f0c239",
    "brass": "#d9a441",
    "blue": "#405b7d",
    "azure": "#5a7fb0",
    "mist": "#8a9db8",
    "slate": "#425066",
    "navy": "#3a4a72",
    "teal": "#4c8b87",
    "jade": "#2f7f7a",
    "plum": "#574a66",
    "mauve": "#8d7390",
    "maroon": "#7d3f3a",
    "orange": "#cd8236",
    "rust": "#bf6a2c",
    "apricot": "#e0a35a",
    "cap_gold": "#e6b038",
    "cap_light": "#e9c266",
    "umber": "#87786a",
    "felt": "#5a5051",
    "felt_brim": "#6d6160",
    "snow": "#dcdfd8",
    "steel": "#a9b4be",
    "leaf": "#8c9f5f",
    "bark": "#6a4631",
    "linen": "#d3bb92",
    "straw": "#e6c777",
    "straw_deep": "#d2ab58",
    "wood": "#bd6335",
    "bamboo": "#a98b52",
    "clay": "#a4583c",
}
"""The papers by name. The ones of the clothes are those of the figures on the map."""

Point = tuple[float, float]
Matrix = tuple[float, float, float, float, float, float]
Segment = tuple[str, list[Point]]
Ring = tuple[Point, list[Segment]]
Piece = tuple[str, str]


# ---------------------------------------------------------------- paths


def number(v: float) -> str:
    text = f"{v:.1f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def rings(d: str) -> list[Ring]:
    """The closed rings of a path of M, L, Q, C and Z in absolute numbers: a start and segments."""
    out: list[Ring] = []
    for letter, rest in re.findall(r"([MLQCZ])([^MLQCZ]*)", d):
        v = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", rest)]
        points = list(zip(v[0::2], v[1::2], strict=True))
        if letter == "M":
            out.append((points[0], [("L", [q]) for q in points[1:]]))
        elif letter != "Z":
            step = {"L": 1, "Q": 2, "C": 3}[letter]
            parts = [points[i : i + step] for i in range(0, len(points), step)]
            out[-1][1].extend((letter, part) for part in parts)
    return out


def area(ring: Ring) -> float:
    """Twice the area within the corners and the handles: its sign tells which way round it goes."""
    points = [ring[0], *(q for _, qs in ring[1] for q in qs)]
    pairs = zip(points, points[1:] + points[:1], strict=True)
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in pairs)


def ring_text(ring: Ring) -> str:
    text = f"M{number(ring[0][0])} {number(ring[0][1])}"
    for letter, points in ring[1]:
        text += letter + " ".join(f"{number(x)} {number(y)}" for x, y in points)
    return text + "Z"


def reverse(ring: Ring) -> Ring:
    ends = [ring[0], *(points[-1] for _, points in ring[1])]
    back = [
        (letter, [*reversed(points[:-1]), end])
        for (letter, points), end in zip(ring[1], ends[:-1], strict=True)
    ]
    return ends[-1], back[::-1]


def place(d: str, m: Matrix) -> str:
    """The path moved by the matrix, with all rings the same way round: they can share one path."""
    a, b, c, e, tx, ty = m

    def to(q: Point) -> Point:
        return a * q[0] + c * q[1] + tx, b * q[0] + e * q[1] + ty

    text = ""
    for start, segments in rings(d):
        ring = to(start), [(letter, [to(q) for q in points]) for letter, points in segments]
        text += ring_text(ring if area(ring) >= 0 else reverse(ring))
    return text


def turn(degrees: float, x: float, y: float, dx: float = 0, dy: float = 0) -> Matrix:
    """A turn about a point, and a shift after it."""
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    return c, s, -s, c, x - c * x + s * y + dx, y - s * x - c * y + dy


def laid(pieces: list[Piece], m: Matrix = (1, 0, 0, 1, 0, 0)) -> list[Piece]:
    """The pieces in their place, those of one tone that lie on each other put into one path."""
    out: list[Piece] = []
    for tone, d in pieces:
        text = place(d, m)
        if out and out[-1][0] == tone:
            out[-1] = tone, out[-1][1] + text
        else:
            out.append((tone, text))
    return out


# ---------------------------------------------------------------- the cuts


def cut(
    tone: str, x0: float, y0: float, cx: float, cy: float, x1: float, y1: float, w: float
) -> Piece:
    """A crescent along a curve: a point at each end, ``w`` thick in the middle."""
    dx, dy = x1 - x0, y1 - y0
    n = math.hypot(dx, dy) or 1
    nx, ny = -dy / n * w, dx / n * w
    t = f"{x0} {y0}", f"{cx + nx:.2f} {cy + ny:.2f}", f"{x1} {y1}", f"{cx - nx:.2f} {cy - ny:.2f}"
    return tone, f"M{t[0]}Q{t[1]} {t[2]}Q{t[3]} {t[0]}Z"


def cuts(tone: str, points: Iterable[tuple[float, ...]]) -> list[Piece]:
    return [cut(tone, *p) for p in points]


def mirrored(points: Iterable[tuple[float, ...]], axis: float) -> list[tuple[float, ...]]:
    """The same crescents on the other side of an upright axis."""
    span = 2 * axis
    return [
        (span - x0, y0, span - cx, cy, span - x1, y1, w) for x0, y0, cx, cy, x1, y1, w in points
    ]


def both(points: list[tuple[float, ...]], axis: float) -> list[tuple[float, ...]]:
    return [*points, *mirrored(points, axis)]


def disc(tone: str, x: float, y: float, rx: float, ry: float | None = None) -> Piece:
    ry = rx if ry is None else ry
    k, q = rx * 0.5523, ry * 0.5523
    right, left, top, foot = x + rx, x - rx, y - ry, y + ry
    return tone, (
        f"M{right:.2f} {y}"
        f"C{right:.2f} {y + q:.2f} {x + k:.2f} {foot:.2f} {x} {foot:.2f}"
        f"C{x - k:.2f} {foot:.2f} {left:.2f} {y + q:.2f} {left:.2f} {y}"
        f"C{left:.2f} {y - q:.2f} {x - k:.2f} {top:.2f} {x} {top:.2f}"
        f"C{x + k:.2f} {top:.2f} {right:.2f} {y - q:.2f} {right:.2f} {y}Z"
    )


def button(tone: str, x: float, y: float, r: float, hole: float, under: str) -> list[Piece]:
    """A round piece with a hole in it, through which the paper under it shows."""
    return [disc(tone, x, y, r), disc(under, x, y, hole)]


def teeth(tone: str, x0: float, y0: float, x1: float, y1: float, n: int, h: float) -> Piece:
    """A row of teeth on the left of a line, on the right of it if ``h`` is negative."""
    dx, dy = (x1 - x0) / n, (y1 - y0) / n
    size = math.hypot(dx, dy)
    nx, ny = dy / size * h, -dx / size * h
    text = f"M{x0} {y0}"
    for i in range(n):
        text += f"L{x0 + dx * (i + 0.5) + nx:.2f} {y0 + dy * (i + 0.5) + ny:.2f}"
        text += f"L{x0 + dx * (i + 1):.2f} {y0 + dy * (i + 1):.2f}"
    return tone, text + "Z"


def blossom(petal: str, heart: str, ground: str, x: float, y: float, r: float) -> list[Piece]:
    """A flower of five petals, with the ground showing in the cuts between them."""
    turns = [-math.pi / 2 + k * 2 * math.pi / 5 for k in range(5)]

    def out_by(angle: float, share: float) -> Point:
        return round(x + math.cos(angle) * r * share, 2), round(y + math.sin(angle) * r * share, 2)

    out = [disc(petal, *out_by(a, 0.62), r * 0.42) for a in turns]
    out.append(disc(petal, x, y, r * 0.36))
    for a in turns:
        between = a + math.pi / 5
        ends = *out_by(between, 0.28), *out_by(between, 0.5), *out_by(between, 0.8)
        out.append(cut(ground, *ends, r * 0.075))
    return [*out, disc(heart, x, y, r * 0.2)]


def eye(
    outer: Point,
    inner: Point,
    up: float,
    low: float,
    at: float,
    r: float,
    lid: float,
    tail: float,
    ry: float | None = None,
) -> list[Piece]:
    """An eye like an almond: a heavy lid with a tail, a thin line below, a pupil under the lid.

    ``up`` and ``low`` are how far it opens above and below, ``at`` is where the pupil is.
    """
    (x0, y0), (x1, y1) = outer, inner
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    way = 1 if x1 > x0 else -1
    top = my - up * 2
    white = f"M{x0} {y0}Q{mx} {top:.2f} {x1} {y1}Q{mx} {my + low * 2:.2f} {x0} {y0}Z"
    lash = (
        f"M{x0 - tail * way} {y0 + tail * 0.25}"
        f"Q{mx - 2 * way} {top - lid:.2f} {x1} {y1}"
        f"Q{mx + way} {top + lid * 0.55:.2f} {x0} {y0}Z"
    )
    pupil = disc(INK, at, round(my - up * 0.35 + r * 0.55, 2), r, ry)
    return [("eye", white), pupil, (INK, lash), cut(INK, x0, y0, mx, my + low * 2, x1, y1, 0.7)]


def nose_brow(
    outer: Point, inner: Point, tip: Point, arch: float, heavy: float, hook: float = 12.5
) -> Piece:
    """The brow on the right and the nose in one cut, as a line drawn without lifting the hand.

    ``outer`` and ``inner`` are the ends of the brow, ``arch`` is how far it rises over them and
    ``heavy`` how thick it is. The nose ends at ``tip`` and hooks ``hook`` to the left.
    """
    (x0, y0), (x1, y1), (x2, y2) = outer, inner, tip
    wide, long = x0 - x1, y2 - y1
    over, back = (x0 - wide * 0.27, y0 - arch), (x0 - wide * 0.7, y1 - arch * 0.75)
    parts = [
        ("M", [outer]),
        ("C", [over, back, inner]),
        ("C", [(x1 - 7, y1 + long * 0.25), (x1 - 8.5, y1 + long * 0.62), tip]),
        ("C", [(x2 - 1.5, y2 + 4.5), (x2 - 7, y2 + 6), (x2 - hook, y2 + 3.5)]),
        ("C", [(x2 - hook + 4.5, y2 + 9.5), (x2 + 1, y2 + 7.5), (x2 + 2.8, y2)]),
        (
            "C",
            [(x2 - 1, y1 + long * 0.62), (x2 - 0.2, y1 + long * 0.33), (x1 + 1, y1 + heavy)],
        ),
        (
            "C",
            [(back[0], back[1] + heavy * 1.2), (over[0] - 1, over[1] + heavy), outer],
        ),
    ]
    text = "".join(a + " ".join(f"{x:.1f} {y:.1f}" for x, y in points) for a, points in parts)
    return INK, text + "Z"


def rosy(skin: str, blush: str, *places: Point, r: float = 6.4, hole: float = 2.5) -> list[Piece]:
    return [piece for x, y in places for piece in button(blush, x, y, r, hole, skin)]


def water() -> list[Piece]:
    """The strip of water under every bust: a wave along its top and scales cut out of it."""
    crest = (
        "M0 251C6 247 12 247 18 250C26 246 34 246 42 250C50 246 58 246 66 250"
        "C74 246 82 246 90 250C98 246 106 246 114 250C122 246 130 246 138 250"
        "C146 246 154 246 162 250C170 246 178 246 186 250C194 246 202 247 208 251"
        "L208 264L0 264Z"
    )
    out: list[Piece] = [(INK, crest)]
    for x in range(2, 208, 24):
        scale = f"M{x - 9} 264C{x - 8} 254 {x + 8} 254 {x + 9} 264"
        out.append((PAGE, f"{scale}L{x + 6} 264C{x + 5} 257.5 {x - 5} 257.5 {x - 6} 264Z"))
        out.append((PAGE, f"M{x - 3} 264C{x - 2.5} 260.5 {x + 2.5} 260.5 {x + 3} 264Z"))
    return out


def fist(skin: str, x: float, y: float, size: float = 1, degrees: float = 0) -> list[Piece]:
    """A hand closed round something upright: four fingers one over the other and the thumb."""
    fingers: list[Piece] = []
    for top, left, right in ((-19, -15, 13), (-9.4, -17, 14), (0.2, -16.5, 13.5), (9.8, -13, 12)):
        low = top + 8.2
        fingers.append(
            (
                skin,
                f"M{left + 4} {top}L{right - 4} {top}"
                f"C{right + 1.4} {top} {right + 1.4} {low} {right - 4} {low}"
                f"L{left + 4} {low}C{left - 1.4} {low} {left - 1.4} {top} {left + 4} {top}Z",
            )
        )
    pieces: list[Piece] = [
        (
            INK,
            "M-13 -23.5C-5 -26 9 -26 15 -21C20 -16 20 14 14 19.5"
            "C7 23.5 -8 23.5 -14.5 19C-22 12 -22 -16 -13 -23.5Z",
        ),
        *fingers,
        (
            INK,
            "M20 -15C14 -26 0 -26 -8 -18C-13 -12 -8 -4 0 -5C6 -6 12 -3 19 1Z",
        ),
        (
            skin,
            "M17 -13C12 -21.5 1 -22 -5.5 -16C-8.5 -12 -6 -8 -0.5 -8.7C6 -9.5 12 -7 17 -3.5Z",
        ),
    ]
    c, s = math.cos(math.radians(degrees)) * size, math.sin(math.radians(degrees)) * size
    return laid(pieces, (c, s, -s, c, x, y))


def palm(skin: str, x: float, y: float) -> list[Piece]:
    """A hand held up with the palm out, its wrist at the point."""
    pieces: list[Piece] = [
        (
            INK,
            "M-23 4C-23 -14 -25 -24 -28 -34C-31 -43 -22 -48 -17 -41L-14 -34L-16 -57"
            "C-17 -66 -6 -67 -4 -58L-2 -62C-1 -71 10 -70 10 -61L12 -59"
            "C14 -67 24 -65 23 -56L23 -52C26 -59 35 -56 33 -48C31 -34 30 -20 21 -8L21 4"
            "Z",
        ),
        (
            skin,
            "M-17 4C-17 -10 -18 -22 -23 -36C-24 -40 -21 -40 -19 -37L-10 -24L-12 -57"
            "C-12 -61 -8 -61 -7 -57L-4.5 -38L0 -38L1.5 -61C2 -65 6 -64 6 -60L6.5 -38"
            "L10.5 -37L15.5 -56C16.5 -60 20 -59 19.5 -55L16.5 -34L20 -33L26 -50"
            "C27.5 -54 30 -52 29 -48C27 -34 25 -20 16 -10L16 4Z",
        ),
        cut(INK, -11, -14, -1, -22, 13, -18, 1.3),
    ]
    return laid(pieces, (1, 0, 0, 1, x, y))


def forearm(
    cloth: str, cuff: str, elbow: Point, wrist: Point, wide: float, narrow: float
) -> list[Piece]:
    """A sleeve from the elbow to the wrist: the cloth hangs a little on its lower side, and the
    cuff at its end is turned back."""
    (x0, y0), (x1, y1) = elbow, wrist
    size = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / size, (y1 - y0) / size
    down = 1 if ux > 0 else -1

    def at(along: float, across: float) -> str:
        """A point on the sleeve: how far along it, and how far to its lower side."""
        x, y = x0 + ux * along - uy * across * down, y0 + uy * along + ux * across * down
        return f"{x:.1f} {y:.1f}"

    def tube(end: float, grow: float) -> str:
        half, tip = wide / 2 + grow, narrow / 2 + grow
        return (
            f"M{at(-6, -half)}Q{at(size * 0.5, -half * 0.96)} {at(end, -tip)}"
            f"L{at(end, tip)}Q{at(size * 0.55, half * 1.3)} {at(-6, half)}Z"
        )

    def fold(start: float, end: float, grow: float) -> str:
        half = narrow / 2 + 1.5 + grow
        return (
            f"M{at(start, -half + 2)}Q{at(start, -half)} {at(start + 2, -half)}"
            f"L{at(end - 2, -half)}Q{at(end, -half)} {at(end, -half + 2)}"
            f"L{at(end, half - 2)}Q{at(end, half)} {at(end - 2, half)}"
            f"L{at(start + 2, half)}Q{at(start, half)} {at(start, half - 2)}Z"
        )

    return [
        (INK, tube(size - 6, 4.4)),
        (cloth, tube(size - 12, 0)),
        (INK, fold(size - 12.4, size + 4.4, 4.4)),
        (cuff, fold(size - 8, size, 0)),
    ]


UNDER: Matrix = (1, 0, 0, 1, 1.4, 1.2)
"""The ink sheet lies a little to the lower right of the windows in it: the line that is left is
heavier on that side."""


def under(d: str) -> list[Piece]:
    return laid([(INK, d)], UNDER)


SLEEVE = [
    (16, 262, 16, 238, 36, 217, 2.6),
    (25, 262, 26, 244, 40, 228, 2.0),
    (34, 262, 34, 252, 41, 241, 1.4),
]
"""The folds of a sleeve, cut through to the page."""


def robe(cloth: str, trim: str, under_trim: str | None = None) -> list[Piece]:
    """A robe of a grown person, the left side over the right, with a band along the opening."""
    sides = [
        (cloth, "M9 264C10 236 26 216 54 204C47 222 44 242 44 264Z"),
        (cloth, "M201 264C200 236 184 216 156 204C163 222 166 242 166 264Z"),
        (
            cloth,
            "M61 201C70 197 79 193 84 188C92 206 104 222 122 236L118 264L49 264"
            "C49 240 53 218 61 201Z",
        ),
        (
            cloth,
            "M149 201C140 197 131 193 126 188C122 200 115 212 107 221"
            "C113 227 119 232 126 236L123 264L161 264C161 240 157 218 149 201Z",
        ),
    ]
    band = [
        (
            under_trim or trim,
            "M126 176L132 186C127 204 117 217 106 227L98 220C111 209 121 194 126 176Z",
        ),
        (INK, "M84 176L78 186C84 204 96 220 110 231L104 240C88 226 76 206 74 186Z"),
        (trim, "M84 176L78 186C85 205 99 223 116 235L122 228C104 216 90 197 84 176Z"),
    ]
    return [*sides, *band, *cuts(PAGE, both(SLEEVE, 105))]


SHOULDERS = (
    "M4 264C4 232 24 210 60 196C76 190 82 184 84 172L82 150L128 150L126 172"
    "C128 184 134 190 150 196C186 210 206 232 206 264Z"
)
"""The outline of the bust of a grown person."""

SMALL_SHOULDERS = (
    "M22 264C24 236 42 218 70 206C82 200 87 194 88 184L87 160L123 160L122 184"
    "C123 194 128 200 140 206C168 218 186 236 188 264Z"
)
"""The outline of the bust of a child."""


def lantern(paper: str, x: float, y: float, rx: float, ry: float, ribs: int = 3) -> list[Piece]:
    """A paper lantern with its ribs, its two caps and a tassel, hung at the top of the field."""
    out: list[Piece] = [
        cut(INK, x - 3, y + ry + 4, x - 5, y + ry + 14, x - 4, y + ry + 24, 2.2),
        cut(INK, x + 3, y + ry + 4, x + 5, y + ry + 14, x + 4, y + ry + 24, 2.2),
        cut("rouge", x, y + ry + 4, x, y + ry + 14, x, y + ry + 25, 2.6),
        disc(INK, x, y, rx + 4.6, ry + 4),
        disc(paper, x, y, rx, ry),
    ]
    for k in range(1, ribs + 1):
        bow = rx * 2 * k / (ribs + 0.6) - rx * 0.02
        for side in (-1, 1):
            out.append(cut(INK, x, y - ry, x + side * bow, y, x, y + ry, 0.7))
    for top in (y - ry - 4.5, y + ry - 4.5):
        out += [
            (
                INK,
                f"M{x - rx * 0.6} {top}L{x + rx * 0.6} {top}L{x + rx * 0.6} {top + 9}"
                f"L{x - rx * 0.6} {top + 9}Z",
            ),
            (
                "brass",
                f"M{x - rx * 0.6 + 2.6} {top + 2.6}L{x + rx * 0.6 - 2.6} {top + 2.6}"
                f"L{x + rx * 0.6 - 2.6} {top + 6.4}L{x - rx * 0.6 + 2.6} {top + 6.4}Z",
            ),
        ]
    out.append(
        cut(
            "ivory",
            x - rx * 0.72,
            y - ry * 0.1,
            x - rx * 0.66,
            y - ry * 0.5,
            x - rx * 0.3,
            y - ry * 0.72,
            1.6,
        )
    )
    return out
