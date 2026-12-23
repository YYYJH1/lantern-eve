"""The Zhou family, and the clerk of their shop."""

from __future__ import annotations

import math

from ink_ui.papercut import (
    INK,
    PAGE,
    SLEEVE,
    Piece,
    blossom,
    both,
    cut,
    cuts,
    disc,
    eye,
    fist,
    laid,
    nose_brow,
    palm,
    robe,
    rosy,
    teeth,
    turn,
    under,
    water,
)


def zhou_huoji() -> dict[str, list[Piece]]:
    """The clerk: a cap of six gores with a toothed band, a fringe, the account book in the arm."""
    cloth = "orange"
    back = under(
        "M6 264C6 232 26 208 62 194C76 188 82 184 84 172L82 150L128 150L126 172"
        "C128 184 134 188 148 194C184 208 204 232 204 264Z"
    )
    back += [
        ("neck", "M86 150L124 150L122 176C116 184 94 184 88 176Z"),
        (cloth, "M11 264C12 236 28 215 56 202C49 220 46 242 46 264Z"),
        (cloth, "M199 264C198 236 182 215 154 202C161 220 164 242 164 264Z"),
        (
            cloth,
            "M63 199C72 195 80 191 84 186C89 199 96 210 102 217L102 264L51 264"
            "C51 240 55 217 63 199Z",
        ),
        (
            cloth,
            "M147 199C138 195 130 191 126 186C121 199 114 210 107 217L107 264L159 264"
            "C159 240 155 217 147 199Z",
        ),
        (
            "white",
            "M84 172C92 182 118 182 126 172L125 183C119 197 112 206 105 213C98 206 91 197 85 183Z",
        ),
        cut(INK, 87, 180, 103, 196, 105, 211, 1.5),
        cut(INK, 123, 180, 107, 196, 105, 211, 1.5),
    ]
    for y in (226, 243):
        back += [
            (INK, f"M91 {y}L105 {y - 4}L119 {y}L105 {y + 4}Z"),
            ("rouge", f"M95 {y}L105 {y - 2.4}L115 {y}L105 {y + 2.4}Z"),
        ]
    sleeve = [
        (x0 + 4, y0, cx + 4, cy + 2, x1 + 4, y1 + 2, w) for x0, y0, cx, cy, x1, y1, w in SLEEVE
    ]
    back += cuts(PAGE, both(sleeve, 105))

    def head(calm: bool) -> list[Piece]:
        h = under(
            "M95 28C93 18 117 18 115 28C146 33 166 56 166 88C169 94 169 102 165 106"
            "C168 114 165 126 158 130C151 152 130 167 105 167C80 167 59 152 52 130"
            "C45 126 42 114 45 106C41 102 41 94 44 88C44 56 64 33 95 28Z"
        )
        h += [
            ("skin", "M50 110C46 113 48 124 55 126L57 110Z"),
            ("skin", "M160 110C164 113 162 124 155 126L153 110Z"),
            (
                "skin",
                "M58 104C76 98 134 98 152 104C155 126 149 143 135 153"
                "C126 159 116 162 105 162C94 162 84 159 75 153C61 143 55 126 58 104Z",
            ),
            (
                INK,
                "M55 98L155 98L153 116C149 111 146 108 141 106L133 112L128 105L118 110"
                "L111 104L102 110L95 104L85 111L79 105L71 112L66 106C62 108 59 111 57 116Z",
            ),
            ("cap_gold", "M100 33C71 36 51 54 48 82C58 77 71 74 82 73C85 57 91 43 100 33Z"),
            ("cap_gold", "M110 33C139 36 159 54 162 82C152 77 139 74 128 73C125 57 119 43 110 33Z"),
            (
                "cap_light",
                "M105 34C95 45 89 58 87 72.5C98 71 112 71 123 72.5C121 58 115 45 105 34Z",
            ),
        ]
        gore = [
            (92, 39, 66, 49, 55, 76, 1.9),
            (94, 46, 76, 54, 67, 73, 1.6),
            (105, 42, 100, 54, 98, 69, 1.2),
        ]
        h += cuts(INK, both(gore, 105))
        h += [
            disc("rouge", 105, 25, 6),
            cut("ivory", 101, 25, 105, 21, 109, 25, 1),
            ("slate", "M47 88C66 78 144 78 163 88L163 101C144 92 66 92 47 101Z"),
            teeth("gold", 52, 97, 102, 90, 8, 4.2),
            teeth("gold", 108, 90, 158, 97, 8, 4.2),
        ]
        if calm:
            return h + [
                cut(INK, 66, 117, 79, 107, 95, 114, 2.4),
                (
                    INK,
                    "M146 117C138 107 126 105.5 117 111.5C110 117 108.5 126 111.7 134"
                    "C110 138.5 104.5 140 99.5 137.5C103.5 143 112.5 141.5 114 134"
                    "C111 126 112 119.5 118 114.5C126 108.8 137 110 146 117Z",
                ),
                *eye((67, 127), (97, 126), 5.6, 3.0, 83, 4.8, 3.0, 4, 5.2),
                *eye((147, 127), (118, 126), 5.6, 3.0, 131, 4.8, 3.0, 4, 5.2),
                cut("rouge", 94, 146, 106, 154, 118, 146, 2.7),
                *rosy("skin", "blush", (71, 141), (141, 141), r=6.6),
            ]
        return h + [
            cut(INK, 64, 119, 78, 107, 96, 107, 2.6),
            (
                INK,
                "M148 119C141 110 128 105.5 116 108C109 115.5 108 125 111.7 134"
                "C110 138.5 104.5 140 99.5 137.5C103.5 143 112.5 141.5 114 134"
                "C111 125 112 117 118 111C129 109 139 112 148 119Z",
            ),
            *eye((67, 127), (97, 125), 4.2, 2.6, 75, 4.3, 3.0, 4),
            *eye((147, 127), (118, 125), 4.2, 2.6, 124, 4.3, 3.0, 4),
            *cuts(INK, [(72, 135, 84, 138, 93, 134, 1.1), (142, 135, 130, 138, 121, 134, 1.1)]),
            *cuts(INK, [(95, 151, 107, 146, 119, 150, 1.7), (101, 156, 107, 154.5, 113, 156, 0.8)]),
        ]

    book: list[Piece] = [
        (INK, "M122 214L182 203L193 280L131 280Z"),
        ("slate", "M127 218L178 208.5L187 280L135 280Z"),
        ("white", "M134 226L152 222.7L157 252L139 255Z"),
        cut(INK, 143, 229, 145, 240, 147, 250, 1.4),
        *cuts(
            "ivory",
            [
                (
                    177 + k * 2.2,
                    215 + k * 13,
                    172 + k * 2.2,
                    217 + k * 13,
                    168 + k * 2.2,
                    217.5 + k * 13,
                    1.2,
                )
                for k in range(4)
            ],
        ),
    ]
    hand: list[Piece] = [
        (
            INK,
            "M114 240C113 230 124 226 136 229C148 232 154 240 149 249"
            "C144 258 128 260 119 254C115 251 114 246 114 240Z",
        ),
        (
            "skin",
            "M119 240C119 234 128 231 136 233.5C144 236 148 241 144.5 246.5"
            "C140 253 128 254.5 122 250C119.5 247 119 244 119 240Z",
        ),
        *cuts(INK, [(124, 240, 134, 237, 144, 242, 1.2), (123, 246, 132, 243, 141, 248, 1.2)]),
    ]
    return {
        "back": laid(back),
        "plain": laid(head(True) + laid(book + hand, (1, 0, 0, 1, 0, 2))),
        "stern": laid(
            laid(head(False), turn(5, 105, 172, 0, 2))
            + laid(book, (1, 0, 0, 1, 0, 6))
            + palm("skin", 39, 260)
        ),
        "front": laid(water()),
    }


def zhou_zhanggui() -> dict[str, list[Piece]]:
    """The shopkeeper: a round full face under a skullcap, two sharp whiskers and a goatee, the
    abacus held before the belly."""
    cloth, skin = "orange", "skin"
    back = under(
        "M-2 264C-2 230 20 206 57 194C72 189 80 183 82 172L80 150L130 150L128 172"
        "C130 183 138 189 153 194C190 206 212 230 212 264Z"
    )
    back += [("neck", "M84 150L126 150L125 178C117 188 93 188 85 178Z")]
    back += laid(robe(cloth, "bark", "bark"), (1.05, 0, 0, 1, -5.25, -1))
    back += [
        cut("brass", 82, 180, 92, 210, 113, 229, 1.1),
        cut("brass", 129, 184, 122, 204, 108, 219, 1.1),
    ]

    def abacus() -> list[Piece]:
        """Seven rods, one bead above the bar and three below it, some of them pushed up."""

        def board(x0: float, y0: float, x1: float, y1: float) -> str:
            return f"M{x0} {y0}L{x1} {y0}L{x1} {y1}L{x0} {y1}Z"

        out: list[Piece] = [
            (INK, board(37, 199, 173, 268)),
            ("wood", board(41, 203, 169, 264)),
            (INK, board(48, 209, 162, 264)),
        ]
        for k in range(7):
            x = 57 + k * 16
            out.append(("umber", board(x - 0.8, 209, x + 0.8, 262)))
        out.append(("wood", board(48, 221.5, 162, 225)))
        for k, up in enumerate((2, 1, 0, 2, 3, 1, 0)):
            x = 57 + k * 16
            rows = [215.2 if k % 3 else 213.4]
            rows += [230.2 + 7.2 * n + (0 if n < up else 4.4) for n in range(3)]
            for y in rows:
                out.append(
                    ("cap_gold", f"M{x - 6.6} {y}L{x} {y - 3.5}L{x + 6.6} {y}L{x} {y + 3.5}Z")
                )
        return out

    def hands() -> list[Piece]:
        left = fist(skin, 38, 231, 0.86, 6)
        return left + laid(fist(skin, 38, 231, 0.86, 6), (-1, 0, 0, 1, 210, 0))

    def head(calm: bool) -> list[Piece]:
        h = under(
            "M46 98C40 58 68 30 105 30C142 30 170 58 164 98C172 105 171 121 163 127"
            "C166 153 141 174 105 174C69 174 44 153 47 127C39 121 38 105 46 98Z"
        )
        h += [
            (skin, "M47 104C43 110 44 121 51 125L53 104Z"),
            (skin, "M163 104C167 110 166 121 159 125L157 104Z"),
            (
                skin,
                "M57 92L153 92C160 110 162 131 154 146C145 161 126 167.5 105 167.5"
                "C84 167.5 65 161 56 146C48 131 50 110 57 92Z",
            ),
            # the skullcap comes down to the brow, and the hair shows at the temples
            (
                INK,
                "M48 98C42 58 70 32 105 32C140 32 168 58 162 98L157 108L153 97"
                "C138 91 72 91 57 97L53 108Z",
            ),
        ]
        h += cuts(
            "sheen",
            both([(101, 36, 74, 44, 57, 80, 1.5), (103, 37, 90, 50, 84, 77, 1.4)], 105),
        )
        h += [
            cut("brass", 55, 88, 105, 74, 155, 88, 1.7),
            # a jade set in brass over the brow, and the red knot on the crown
            (INK, "M95 71L115 71L116 90L94 90Z"),
            ("brass", "M97 73L113 73L113.6 88L96.4 88Z"),
            ("jade", "M100 76L110 76L110.4 85L99.6 85Z"),
            disc(INK, 105, 28, 11, 10),
            disc("rouge", 105, 27.5, 7.2, 6.4),
            cut("ivory", 101, 26, 104, 22.5, 108, 23.5, 1.2),
        ]
        if calm:
            h += [
                cut(INK, 66, 111, 80, 102, 95, 109, 2.6),
                nose_brow((146, 111), (117, 107), (112, 133), 8.5, 3.6, 14.5),
                *eye((67, 122), (96, 122), 3.0, 1.6, 84, 3.7, 3.2, 5),
                *eye((145, 122), (117, 122), 3.0, 1.6, 133, 3.7, 3.2, 5),
                cut(INK, 94, 152, 105, 157, 117, 151, 1.9),
            ]
        else:
            h += [
                # the lids nearly shut, looking down past the nose
                cut(INK, 64, 112, 80, 107, 96, 114, 2.8),
                nose_brow((148, 110), (117, 112), (112, 133), 4.5, 3.8, 14.5),
                *eye((67, 124), (97, 125), 1.4, 2.4, 74, 3.2, 4.4, 5),
                *eye((145, 124), (116, 125), 1.4, 2.4, 124, 3.2, 4.4, 5),
                cut(INK, 94, 156, 106, 150, 118, 155, 2.1),
            ]
        # the whiskers turn up at their ends when he is pleased, and hang when he is not
        tip = -4.0 if calm else 5.0
        h += [
            (
                INK,
                f"M105 143C96 141 86 145 79 {150 + tip}"
                f"C76 {152 + tip} 72 {151 + tip} 70 {146 + tip}"
                f"C71 {156 + tip} 80 {159 + tip} 87 {154 + tip * 0.6}C93 150 100 148 105 148"
                "Z",
            ),
            (
                INK,
                f"M105 143C114 141 124 145 131 {150 + tip}"
                f"C134 {152 + tip} 138 {151 + tip} 140 "
                f"{146 + tip}C139 {156 + tip} 130 {159 + tip} 123 {154 + tip * 0.6}"
                "C117 150 110 148 105 148Z",
            ),
            (INK, "M95 160C101 163 109 163 115 160C116 172 111 184 104 194C98 184 94 172 95 160Z"),
            cut("sheen", 104, 166, 103, 176, 104, 187, 1.2),
        ]
        h += cuts(
            INK, both([(60, 135, 66, 142, 64, 151, 1.2), (72, 131, 83, 134, 93, 130, 0.9)], 105.5)
        )
        return [*h, *rosy(skin, "blush", (68, 138), (142, 138), r=6.6)]

    return {
        "back": laid(back) + laid(abacus() + hands()),
        "plain": laid(head(True)),
        "stern": laid(head(False), turn(-5, 105, 172, 0, -2)),
        "front": laid(water()),
    }


def zhou_niangzi() -> dict[str, list[Piece]]:
    """The shopkeeper's wife: hair coiled high to one side with a gold pin, a round silk fan that
    goes before her mouth when she will not say yes."""
    cloth, skin = "orange", "skin"
    back = under(
        "M12 264C12 234 32 212 66 198C79 192 85 186 86 174L85 150L125 150L124 174"
        "C125 186 131 192 144 198C178 212 198 234 198 264Z"
    )
    back += [
        ("neck", "M90 150L120 150L119 180C113 189 97 189 91 180Z"),
        *laid(robe(cloth, "maroon", "white"), (0.93, 0, 0, 1, 7.35, 1)),
        cut("cap_gold", 87, 190, 98, 216, 114, 230, 1.0),
    ]

    def head(calm: bool) -> list[Piece]:
        h = under(
            "M84 44C70 34 70 12 88 5C108 -4 134 4 136 22C137 32 132 39 126 43"
            "C149 51 164 73 160 101C166 108 164 122 156 127C148 151 127 169 105 169"
            "C83 169 62 151 54 127C46 122 44 108 50 101C47 74 61 52 84 44Z"
        )
        h += [
            (skin, "M52 107C48 112 49 121 56 124L58 107Z"),
            (skin, "M158 107C162 112 161 121 154 124L152 107Z"),
            (
                skin,
                "M61 100C78 84 132 84 149 100C153 120 148 136 137 147"
                "C127 157 116 163 105 163C94 163 83 157 73 147C62 136 57 120 61 100Z",
            ),
            # the hair is parted in the middle and drawn down over the ears in two smooth wings
            (
                INK,
                "M54 106C48 66 74 46 105 46C136 46 162 66 156 106L152 124"
                "C151 111 146 101 137 95C125 91 112 84 105 74C98 84 85 91 73 95"
                "C64 101 59 111 58 124Z",
            ),
        ]
        h += cuts(
            "sheen",
            [
                (80, 24, 92, 10, 112, 14, 1.8),
                (88, 32, 104, 38, 126, 28, 1.6),
                (96, 24, 106, 18, 120, 22, 1.3),
                (100, 54, 78, 62, 63, 88, 1.7),
                (103, 62, 90, 76, 72, 86, 1.3),
                (110, 54, 132, 62, 147, 88, 1.7),
                (107, 62, 120, 76, 138, 86, 1.3),
            ],
        )
        # the pin through the coil, with its drops
        h += [
            (INK, "M58 34L60 26L148 12L149 21Z"),
            ("gold", "M62 31.5L63 28.5L145 15.5L145.5 18Z"),
            disc(INK, 57, 31, 9.5),
            disc("gold", 57, 31, 6),
            disc("rouge", 57, 31, 2.4),
            cut("gold", 53, 40, 51, 48, 52, 55, 1.3),
            cut("gold", 60, 40, 60, 52, 61, 62, 1.3),
            disc("gold", 52, 57, 3),
            disc("rouge", 61, 64.5, 3),
        ]
        # drops at the ears
        for x in (54, 156):
            h += [disc(INK, x, 130.5, 5, 6), disc("jade", x, 130.5, 2.8, 3.6)]
        if calm:
            h += [
                cut(INK, 67, 111, 81, 101, 96, 108, 1.8),
                nose_brow((144, 111), (116, 105), (111.5, 131), 9.5, 2.8, 11),
                *eye((68, 121), (96, 121), 4.6, 2.2, 82, 4.3, 3.6, 5.5),
                *eye((143, 121), (117, 121), 4.6, 2.2, 130, 4.3, 3.6, 5.5),
                (
                    "rouge",
                    "M95 147C99 144.5 103 143.5 106 145.5C109 143.5 113 144.5 117 147"
                    "C113 153.5 99 153.5 95 147Z",
                ),
                cut(INK, 95, 147, 106, 149, 117, 147, 0.7),
            ]
        else:
            h += [
                cut(INK, 66, 108, 80, 100, 96, 109, 2.0),
                nose_brow((145, 105), (116, 108), (111.5, 131), 6.5, 2.9, 11),
                *eye((68, 122), (96, 122), 3.0, 2.0, 74, 3.9, 3.8, 5.5),
                *eye((143, 122), (117, 122), 3.0, 2.0, 123, 3.9, 3.8, 5.5),
            ]
        return [*h, *rosy(skin, "blush", (71, 137), (140, 137), r=6.0)]

    def fan(x: float, y: float, lean: float) -> list[Piece]:
        """The fan of white silk, a sprig of blossom painted on it, and the hand on its handle."""
        out: list[Piece] = [
            (INK, f"M{x - 5.5} {y + 24}L{x + 5.5} {y + 24}L{x + 4.5} {y + 86}L{x - 4.5} {y + 86}Z"),
            (
                "brass",
                f"M{x - 2.2} {y + 24}L{x + 2.2} {y + 24}L{x + 1.6} {y + 82}L{x - 1.6} {y + 82}Z",
            ),
            disc(INK, x, y, 38, 36),
            disc("rouge", x, y, 34, 32),
            disc("white", x, y, 28.5, 26.5),
            cut(INK, x - 20, y + 15, x - 6, y + 8, x + 10, y - 14, 1.7),
            cut(INK, x - 5, y + 5, x + 6, y + 7, x + 15, y + 2, 1.1),
            *blossom("rouge", "gold", "white", x + 10, y - 13, 7.4),
            *blossom("rouge", "gold", "white", x - 7, y - 1, 6.0),
            disc("rouge", x + 17, y + 1.5, 2.6),
            disc("rouge", x - 15, y + 13, 2.2),
            cut("rouge", x - 3, y + 78, x - 6, y + 92, x - 4, y + 104, 2.0),
        ]
        return laid(out + fist(skin, x, y + 52, 0.74, 0), turn(lean, x, y + 52))

    return {
        "back": laid(back),
        "plain": laid(head(True) + fan(162, 180, 8)),
        "stern": laid(laid(head(False), turn(5, 105, 172, 0, 2)) + fan(112, 171, -9)),
        "front": laid(water()),
    }


def zhou_dalang() -> dict[str, list[Piece]]:
    """The elder son: a red band round rough hair, heavy brows, a chin he has not shaved, his coat
    open at the neck, a gourd of wine on its cord."""
    cloth, skin = "rust", "tan"
    back = under(
        "M-2 264C-2 228 20 205 56 193C71 188 79 182 81 170L79 148L131 148L129 170"
        "C131 182 139 188 154 193C190 205 212 228 212 264Z"
    )
    back += [
        # the neck and the chest between the two sides of the coat
        (
            "tan_neck",
            "M83 148L127 148L126 174C130 182 134 186 138 189C132 208 120 226 107 240"
            "C94 226 80 208 72 189C78 186 82 182 84 174Z",
        ),
        cut(INK, 88, 196, 98, 199, 104, 206, 1.4),
        cut(INK, 122, 196, 112, 199, 107, 206, 1.4),
        (cloth, "M3 264C4 232 22 210 50 199C43 218 40 241 40 264Z"),
        (cloth, "M207 264C206 232 188 210 160 199C167 218 170 241 170 264Z"),
        (
            cloth,
            "M57 197C62 195 66 193 70 191C78 212 92 232 108 248L108 264L45 264"
            "C45 240 49 215 57 197Z",
        ),
        (
            cloth,
            "M153 197C148 195 144 193 140 191C136 204 130 216 122 228L118 264L165 264"
            "C165 240 161 215 153 197Z",
        ),
        (INK, "M142 183L148 190C142 210 130 230 114 246L106 238C122 222 135 204 142 183Z"),
        ("linen", "M141 186L144 191C138 209 127 227 113 241L109 238C124 222 135 205 141 186Z"),
        (INK, "M68 183L62 190C70 214 86 238 108 258L118 248C96 230 78 206 68 183Z"),
        ("linen", "M68 187L65.5 191C74 214 90 236 109 253L114 248C94 230 78 209 68 187Z"),
    ]
    back += cuts(
        PAGE,
        both(
            [
                (x0 - 5, y0, cx - 5, cy - 2, x1 - 5, y1 - 2, w)
                for x0, y0, cx, cy, x1, y1, w in SLEEVE
            ],
            105,
        ),
    )

    def head(calm: bool) -> list[Piece]:
        h = under(
            "M92 36C84 28 87 14 96 10L103 3L109 9L119 7C125 15 124 28 118 36"
            "C143 38 164 62 161 98C168 105 167 121 159 128C158 148 147 162 130 169"
            "C114 174 96 174 80 169C63 162 52 148 51 128C43 121 42 105 49 98"
            "C46 62 67 38 92 34Z"
        )
        h += [
            (skin, "M50 104C46 110 47 121 53 125L55 104Z"),
            (skin, "M160 104C164 110 163 121 157 125L155 104Z"),
            (
                skin,
                "M58 92L152 92C156 112 155 133 151 146C143 160 126 167 105 167"
                "C84 167 67 160 59 146C55 133 54 112 58 92Z",
            ),
            # the beard he has not shaved: a shade over the jaw
            (
                "tan_neck",
                "M57 132C60 142 68 147 78 146C88 143 122 143 132 146"
                "C142 147 150 142 153 132C154 140 152 144 151 146C143 160 126 167 105 167"
                "C84 167 67 160 59 146C57 143 56 139 57 132Z",
            ),
            (INK, "M52 100C46 62 72 38 105 38C138 38 164 62 158 100L154 110L152 92L58 92L56 110Z"),
            # hair that comes out under the band
            (INK, "M58 90L70 104L76 91L90 101L97 90Z"),
            (INK, "M152 90L144 103L137 91L128 98L122 90Z"),
        ]
        h += cuts(
            "sheen",
            [
                (97, 30, 95, 20, 101, 13, 1.5),
                (111, 29, 115, 22, 113, 14, 1.4),
                (97, 44, 76, 50, 64, 70, 1.7),
                (104, 45, 94, 52, 88, 69, 1.4),
                (114, 44, 136, 50, 147, 70, 1.7),
            ],
        )
        # the band and its two loose ends
        h += [
            (INK, "M158 76C170 72 182 76 192 70C190 80 180 86 164 87Z"),
            (INK, "M158 82C168 84 176 92 186 94C178 102 166 98 156 90Z"),
            ("rouge", "M160 79C170 76 178 79 186 75C182 81 174 83.5 163 84Z"),
            ("rouge", "M160 85C168 87 173 92 179 94C173 97 166 94 159 89.5Z"),
            (INK, "M46 74C74 64 136 64 164 74L163 95C136 85 74 85 47 95Z"),
            (
                "rouge",
                "M49.5 77.5C76 68.5 134 68.5 160.5 77.5L159.8 90.5C134 81.5 76 81.5 50.2 90.5Z",
            ),
            cut("ivory", 62, 78, 82, 73.5, 100, 73.5, 0.9),
        ]
        if calm:
            h += [
                cut(INK, 61, 115, 78, 101, 98, 113, 5.2),
                nose_brow((150, 112), (118, 109), (112, 133), 11, 7.0, 14),
                *eye((67, 124), (97, 124), 3.8, 1.8, 84, 4.1, 3.4, 4),
                *eye((146, 124), (117, 124), 3.8, 1.8, 132, 4.1, 3.4, 4),
                # half a grin
                (INK, "M88 149C98 154 114 153 125 144C122 157 98 163 88 149Z"),
                cut("white", 92, 151.5, 107, 153.5, 120, 148.5, 1.5),
            ]
        else:
            h += [
                cut(INK, 60, 106, 80, 105, 100, 117, 5.6),
                nose_brow((151, 105), (117, 114), (112, 133), 5, 7.4, 14),
                *eye((67, 125), (98, 126), 3.0, 1.8, 84, 3.8, 3.8, 4),
                *eye((146, 125), (117, 126), 3.0, 1.8, 130, 3.8, 3.8, 4),
                (INK, "M89 158C92 147 118 146 122 156C112 152 99 153 89 158Z"),
                cut(INK, 107, 104, 109, 109, 108, 114, 1.2),
            ]
        # single bristles
        h += cuts(
            INK,
            [
                (66, 146, 67, 149, 67, 152, 0.9),
                (74, 151, 75, 154, 76, 157, 0.9),
                (84, 155, 85, 158, 86, 161, 0.9),
                (96, 160, 96, 162, 97, 164, 0.8),
                (110, 160, 110, 162, 109, 164, 0.8),
                (124, 156, 123, 159, 122, 161, 0.9),
                (134, 151, 133, 154, 132, 157, 0.9),
                (143, 146, 142, 149, 142, 152, 0.9),
            ],
        )
        return h

    def gourd(x: float, y: float, lean: float) -> list[Piece]:
        """The gourd, its cork and the cord round its waist, held by the neck."""
        out: list[Piece] = [
            (INK, f"M{x - 5} {y - 46}L{x + 5} {y - 46}L{x + 6} {y - 32}L{x - 6} {y - 32}Z"),
            (
                "wood",
                f"M{x - 2.2} {y - 43}L{x + 2.2} {y - 43}L{x + 2.6} {y - 33}L{x - 2.6} {y - 33}Z",
            ),
            disc(INK, x, y - 20, 19.5, 18),
            disc(INK, x, y + 14, 29, 27),
            disc("straw_deep", x, y - 20, 15.5, 14),
            disc("straw_deep", x, y + 14, 25, 23),
            (INK, f"M{x - 16} {y - 9}L{x + 16} {y - 9}L{x + 16} {y + 1}L{x - 16} {y + 1}Z"),
            (
                "rouge",
                f"M{x - 12.5} {y - 6.5}L{x + 12.5} {y - 6.5}L{x + 12.5} {y - 1.5}"
                f"L{x - 12.5} {y - 1.5}Z",
            ),
            cut("ivory", x - 17, y + 12, x - 16, y + 2, x - 8, y - 2 + 4, 1.5),
            cut("ivory", x - 10, y - 20, x - 9, y - 27, x - 3, y - 30, 1.3),
            cut("bamboo", x + 8, y + 32, x + 19, y + 26, x + 20, y + 12, 1.8),
            cut("rouge", x + 12, y - 2, x + 19, y + 12, x + 15, y + 26, 2.2),
        ]
        return laid(out, turn(lean, x, y - 20))

    cord: list[Piece] = [
        (INK, "M150 193L158 197C160 206 166 212 172 214L168 222C158 218 151 208 150 193Z"),
        (
            "rouge",
            "M153 197L156 198.5C158 208 163 213.5 168.5 216L167 219C159 215 154 207 153 197Z",
        ),
    ]
    return {
        "back": laid(back) + laid(cord),
        "plain": laid(head(True) + gourd(172, 222, -8)),
        "stern": laid(laid(head(False), turn(4, 105, 172, 0, 2)) + gourd(172, 222, 6)),
        "front": laid(water()),
    }


def zhou_erlang() -> dict[str, list[Piece]]:
    """The second son: a grey band, a light coat with a strap across it, a flute with a red
    tassel on his shoulder."""
    cloth, skin = "apricot", "skin"
    back = under(
        "M12 264C12 234 32 212 66 198C79 192 85 186 86 174L85 150L125 150L124 174"
        "C125 186 131 192 144 198C178 212 198 234 198 264Z"
    )
    back += [
        ("neck", "M89 150L121 150L120 180C114 189 96 189 90 180Z"),
        *laid(robe(cloth, "wood", "white"), (0.93, 0, 0, 1, 7.35, 1)),
        # the strap of his satchel
        (INK, "M135 193L149 199C128 228 100 250 74 268L56 268C88 248 116 222 135 193Z"),
        ("maroon", "M136.5 197L143.5 200C124 226 97 247 71 264L63 264C92 245 118 222 136.5 197Z"),
        cut("ivory", 139, 200, 120, 225, 94, 245, 0.7),
    ]

    def head(calm: bool) -> list[Piece]:
        h = under(
            "M90 38C78 28 82 8 97 6C100 0 110 -2 114 5C128 5 133 24 121 37"
            "C146 44 162 68 160 99C166 106 164 121 156 126C155 147 143 162 124 169"
            "L86 169C67 162 55 147 54 126C46 121 44 106 50 99C48 68 64 45 90 38Z"
        )
        h += [
            (skin, "M52 106C48 111 49 121 56 124L58 106Z"),
            (skin, "M158 106C162 111 161 121 154 124L152 106Z"),
            (
                skin,
                "M61 92L149 92C153 114 152 134 146 146C140 155 130 161 119 164L91 164"
                "C80 161 70 155 64 146C58 134 57 114 61 92Z",
            ),
            (INK, "M54 102C48 64 74 42 105 42C136 42 162 64 156 102L152 118L149 92L61 92L58 118Z"),
            # two locks that have slipped out in front
            (INK, "M104 88C100 98 92 104 82 106C88 100 91 94 92 88Z"),
            (INK, "M106 88C107 97 113 104 122 107C118 101 117 95 118 88Z"),
        ]
        h += cuts(
            "sheen",
            [
                (92, 27, 91, 14, 102, 10, 1.5),
                (112, 11, 121, 16, 119, 28, 1.3),
                (97, 48, 78, 53, 66, 72, 1.6),
                (104, 49, 94, 56, 88, 71, 1.4),
                (113, 48, 134, 54, 145, 72, 1.6),
            ],
        )
        h += [
            (INK, "M48 78C76 67 134 67 162 78L161 97C134 87 76 87 49 97Z"),
            ("steel", "M51.5 81C77 71.5 133 71.5 158.5 81L157.8 92.5C133 83.5 77 83.5 52.2 92.5Z"),
            cut("sheen", 52, 87, 105, 72, 158, 87, 0.8),
        ]
        if calm:
            h += [
                cut(INK, 65, 113, 80, 105, 96, 111, 4.0),
                nose_brow((146, 111), (116, 107), (111.5, 132), 6.5, 5.2),
                *eye((68, 123), (96, 122), 5.2, 2.6, 87, 4.7, 2.8, 3.5),
                *eye((143, 123), (117, 122), 5.2, 2.6, 135, 4.7, 2.8, 3.5),
                # the smile goes up on one side
                cut(INK, 92, 147, 106, 154, 120, 143, 2.2),
                cut(INK, 120, 139, 123.5, 142, 122, 147, 1.0),
            ]
        else:
            h += [
                cut(INK, 65, 116, 80, 110, 96, 106, 3.8),
                nose_brow((146, 116), (116, 106), (111.5, 132), 2, 5.0),
                *eye((68, 123), (96, 122), 5.0, 2.4, 76, 4.2, 2.8, 3.5),
                *eye((143, 123), (117, 122), 5.0, 2.4, 124, 4.2, 2.8, 3.5),
                cut(INK, 96, 151, 107, 147, 119, 152, 1.9),
            ]
        return h

    def flute(lean: float) -> list[Piece]:
        """The flute on his shoulder: joints bound in red, and a red tassel at its end."""
        x = 36
        rod: list[Piece] = [
            (INK, f"M{x - 7} 60L{x + 7} 60L{x + 7} 262L{x - 7} 262Z"),
            ("leaf", f"M{x - 3.6} 64L{x + 3.6} 64L{x + 3.6} 262L{x - 3.6} 262Z"),
        ]
        for y in (70, 104, 192):
            rod += [
                (INK, f"M{x - 7} {y}L{x + 7} {y}L{x + 7} {y + 9}L{x - 7} {y + 9}Z"),
                ("rouge", f"M{x - 4} {y + 2}L{x + 4} {y + 2}L{x + 4} {y + 7}L{x - 4} {y + 7}Z"),
            ]
        rod += [disc(INK, x + 0.5, y, 2.2, 3.0) for y in (90, 122, 134, 146, 158, 170)]
        tassel = [
            cut("rouge", x - 12, 88, x - 18, 102, x - 15, 122, 3.0),
            cut("rouge", x - 11, 88, x - 12, 106, x - 9, 126, 2.8),
            cut(INK, x - 5, 74, x - 11, 76, x - 12, 84, 1.4),
            disc(INK, x - 12, 87, 5.0),
            disc("gold", x - 12, 87, 2.8),
        ]
        out = laid(rod + fist(skin, x, 224, 0.76), turn(lean, x, 224))
        dx = math.sin(math.radians(lean)) * 150
        return laid(tassel, (1, 0, 0, 1, dx, 0)) + out

    return {
        "back": laid(back),
        "plain": laid(head(True) + flute(-3)),
        "stern": laid(laid(head(False), turn(-6, 105, 172, 0, 2)) + flute(-6)),
        "front": laid(water()),
    }
