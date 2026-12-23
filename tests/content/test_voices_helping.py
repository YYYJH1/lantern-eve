"""The lines of a yes that waits (``helping`` in ``content/lines``): everybody who can help has
them, and what the checker refuses."""

from __future__ import annotations

import copy
import re
from collections.abc import Callable
from pathlib import Path

import pytest

import check_content as cc
import voice_content as vc
from lantern_core import canon
from lantern_core.world.bridge import goals_call, numerals, voice_data, willing

ROOT = Path(__file__).resolve().parents[2]
BASE = cc.load_sources(ROOT)
DOC = canon.loads((ROOT / "content" / "compiled" / "voices.json").read_bytes())
CAST = canon.loads((ROOT / "content" / "compiled" / "cast_bridge_v0.json").read_bytes())
PEOPLE = [p["id"] for p in CAST["people"]]
HELPERS = [p for p in PEOPLE if p not in goals_call.CHILDREN]
SLOT = re.compile(r"\{(\w+)\}")


def check(mutate: Callable[[cc.Sources], None]) -> list[str]:
    """Apply ``mutate`` to a copy of the sources and return the errors of the checker."""
    src = copy.deepcopy(BASE)
    mutate(src)
    return cc.validate(src).errors


def has(errors: list[str], *needles: str) -> bool:
    return any(all(n in e for n in needles) for e in errors)


def test_the_checker_and_the_core_agree_on_the_codes_the_children_and_the_numbers():
    assert sorted(vc.HELPING_SLOTS) == sorted(willing.CODES)
    assert vc.CHILDREN == goals_call.CHILDREN and len(HELPERS) == 18
    assert len(willing.FACES) == goals_call.MAX_THRESHOLD


@pytest.mark.parametrize("person", PEOPLE)
def test_whoever_can_help_has_both_lines_with_their_places_to_fill(person):
    if person in goals_call.CHILDREN:
        assert "helping" not in DOC[person] and "helping" not in voice_data.VOICES[person]
        return
    lines = voice_data.VOICES[person]["helping"]
    assert lines == DOC[person]["helping"] and sorted(lines) == sorted(willing.CODES)
    (waits,), (calls,) = lines[willing.WAIT], lines[willing.CALL]
    assert (SLOT.findall(waits["zh"]), SLOT.findall(waits["en"])) == (["n"], ["faces"])
    assert SLOT.findall(calls["zh"]) == SLOT.findall(calls["en"]) == []


@pytest.mark.parametrize("person", HELPERS)
def test_a_filled_line_has_the_number_and_no_place_left_open(person):
    for count in range(1, goals_call.MAX_THRESHOLD + 1):
        words = willing.words(person, willing.WAIT, str(count), 0)
        assert not SLOT.search(words["zh"] + words["en"])
        assert numerals.zh_count(count) in words["zh"] and willing.FACES[count - 1] in words["en"]
    words = willing.words(person, willing.CALL, "", 0)
    assert words == voice_data.VOICES[person]["helping"][willing.CALL][0]


def test_a_helper_without_a_line_or_a_child_with_one_is_refused():
    def lacking(src: cc.Sources) -> None:
        del src.voices["li_da"]["helping"]["will_call"]

    def extra(src: cc.Sources) -> None:
        src.voices["shitou"]["helping"] = copy.deepcopy(src.voices["li_da"]["helping"])

    assert has(check(lacking), "li_da", "no 'will_call' in helping")
    assert has(check(extra), "shitou", "cannot help")


def test_a_line_with_a_missing_place_or_in_another_s_words_is_refused():
    def no_number(src: cc.Sources) -> None:
        src.voices["li_da"]["helping"]["will_wait"][0]["zh"] = "行，熟人先去，我就过来。"

    def the_same(src: cc.Sources) -> None:
        src.voices["li_er"]["helping"]["will_call"] = src.voices["li_da"]["helping"]["will_call"]

    assert has(check(no_number), "li_da", "writes {n}, once")
    assert has(check(the_same), "li_da and li_er say will_call the same way")
