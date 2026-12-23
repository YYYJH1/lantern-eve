"""What the content checker holds of the last night: the table ``night`` of the script, the terms of
the lists that read what the manager gave out, the key ``at`` of the ending page and the sheet
that the card of the night opens.

Each case breaks one rule in a copy of the parsed sources and runs ``validate``."""

from __future__ import annotations

import copy
from collections.abc import Callable
from pathlib import Path
from typing import Any

import check_content as cc
import town_content
import voice_content as vc
from lantern_core.world.bridge import agenda_facts, festival, pledges

ROOT = Path(__file__).resolve().parents[2]
BASE = cc.load_sources(ROOT)


def check(mutate: Callable[[cc.Sources], None]) -> list[str]:
    """Apply ``mutate`` to a copy of the parsed sources and return the errors."""
    src = copy.deepcopy(BASE)
    mutate(src)
    return cc.validate(src).errors


def has(errors: list[str], *needles: str) -> bool:
    return any(all(n in e for n in needles) for e in errors)


def night(src: cc.Sources) -> dict[str, Any]:
    return src.scripts["broken_bridge"]["night"]


def entry(src: cc.Sources, person: str, kind: str, entry_id: str) -> dict[str, Any]:
    return next(e for e in src.voices[person][kind] if e["id"] == entry_id)


def with_condition(person: str, condition: dict[str, Any]) -> Callable[[cc.Sources], None]:
    def mutate(src: cc.Sources) -> None:
        src.voices[person]["greet"].insert(
            1, {"id": "added", "when": [condition], "lines": [{"zh": "嗯。", "en": "Hm."}]}
        )

    return mutate


def test_the_content_passes_as_it_is():
    assert check(lambda src: None) == []


def test_a_person_with_no_blessing_is_refused():
    def mutate(src: cc.Sources) -> None:
        del night(src)["blessings"]["old_he"]

    assert has(check(mutate), "night blessings: old_he has no blessing")


def test_a_blessing_of_somebody_who_is_not_of_the_town_is_refused():
    def mutate(src: cc.Sources) -> None:
        night(src)["blessings"]["li_bo"] = {"zh": "好。", "en": "Good."}

    assert has(check(mutate), "night blessings li_bo: not a person of the cast")


def test_the_three_roles_are_the_ones_the_manager_holds():
    def mutate(src: cc.Sources) -> None:
        roles = night(src)["roles"]
        roles["lead_the_band"] = roles.pop("lead_lanterns")

    assert has(check(mutate), "night roles: the three are", "lead_the_band")


def test_a_condition_on_a_role_that_does_not_exist_is_refused():
    errors = check(with_condition("li_er", {"kind": "role_taken", "role": "lead_the_band"}))
    assert has(errors, "expected one of t_honor_light, lead_lanterns, stage_words", "lead_the_band")


def test_at_with_a_place_that_does_not_exist_is_refused():
    def mutate(src: cc.Sources) -> None:
        entry(src, "li_da", "epilogue", "bridge")["at"] = "p_moon"

    assert has(check(mutate), "`at` is a place of the map, or west or east", "p_moon")


def test_a_given_line_for_a_thing_nobody_can_hold_is_refused():
    def mutate(src: cc.Sources) -> None:
        night(src)["given"]["wage"] = {"li_da": {"zh": "李大领了工钱。", "en": "Li Da was paid."}}

    assert has(check(mutate), "night given: nobody can be given 'wage'")


def test_every_thing_has_a_line_for_whoever_has_none_of_their_own():
    def mutate(src: cc.Sources) -> None:
        del night(src)["given"]["any"]["slot"]

    assert has(check(mutate), "night given any: a line for each of")


def test_a_given_line_of_somebody_who_is_not_of_the_town_is_refused():
    def mutate(src: cc.Sources) -> None:
        night(src)["given"]["light"]["li_bo"] = {"zh": "灯点了。", "en": "The lantern was lit."}

    assert has(check(mutate), "night given light li_bo", "not a person of the cast")


def test_the_watchman_is_a_person_of_the_town():
    def mutate(src: cc.Sources) -> None:
        night(src)["watchman"] = "li_bo"

    assert has(check(mutate), "night watchman: 'li_bo' is not a person of the cast")


def test_a_line_of_the_table_keeps_its_slots_and_the_rules_of_the_words():
    def no_name(src: cc.Sources) -> None:
        night(src)["given"]["any"]["light"]["en"] = "Somebody lit the main lantern."

    assert has(check(no_name), "night given any light (en)", "{name}, once each")

    def pronoun(src: cc.Sources) -> None:
        night(src)["given"]["light"]["old_he"]["zh"] = "主灯是他点的。"

    assert has(check(pronoun), "night given light old_he (zh)", "never he or she")


def test_the_card_of_the_night_needs_the_table():
    def mutate(src: cc.Sources) -> None:
        del src.scripts["broken_bridge"]["night"]

    assert has(check(mutate), "need the table `night`")


def test_a_wish_is_granted_only_to_one_who_asks_for_something_of_the_night():
    errors = check(with_condition("li_da", {"kind": "wish_granted"}))  # li_da asks for a wage
    assert has(errors, "li_da asks for nothing the night can give")


def test_testimony_needs_a_person_who_has_something_to_say():
    errors = check(with_condition("li_da", {"kind": "testified"}))
    assert has(errors, "no item of evidence is got from li_da")


def test_the_slighted_family_of_a_person_of_neither_family_is_refused():
    errors = check(with_condition("cha_laoban", {"kind": "slighted"}))
    assert has(errors, "cha_laoban is of no family")


def test_a_card_opens_only_a_sheet_the_page_has():
    def mutate(src: cc.Sources) -> None:
        script = src.scripts["broken_bridge"]
        next(t for t in script["tasks"] if t["id"] == "t_festival_night")["panel"] = "weather"

    assert has(check(mutate), "panel")


def test_the_checker_names_the_same_things_as_the_core():
    assert cc.NIGHT_JOBS == festival.JOBS and cc.SPOTS == festival.SPOTS
    assert tuple(town_content.ASK_ROLES) == pledges.ROLES == tuple(festival.ROLE_JOBS)
    assert cc.NIGHT_FACTS == agenda_facts.NIGHT_NAMES
    assert set(vc.ROLE_TERMS) >= {"wish_granted", "role_taken", "slighted", "busy", "testified"}
