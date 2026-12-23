"""What a person who saw something says (``world/bridge/witnesses.py``): as they hand it over, when
the story has no such thing, when to come back, and what they saw when they are asked. A person who
has told something does not deny it afterwards, and no model is asked about any of these lines."""

from __future__ import annotations

import json
from typing import Any

import pytest
from bridge_helpers import at, npc_of, state_of, world_of
from dealings_helpers import talking
from player_helpers import ack, act, events, me, put, seed_of, silence
from reply_helpers import Room

from lantern_core.world.bridge import clock, commitments, evidence, phrases, voices, witnesses
from lantern_core.world.bridge.data import SCRIPT

TABLE = SCRIPT["witnesses"]
LANGS = ("zh", "en")


def scene(
    variant: str, person: str, day: int, hour: int, held: tuple[str, ...] = (), trust: int = 80
):
    """The manager in a talk with ``person``, holding ``held`` and trusted."""
    game = talking(person, seed=seed_of(variant), day=day, hour=hour)
    section = me(game)
    section["trust"] = [trust] * len(section["trust"])
    section["evidence"].extend(held)
    return game


def ask_to_testify(game, **fields: Any) -> dict[str, Any]:
    return act(game, "entrust", kind="testify", target="", cite=[], **fields)


def said(out: dict[str, Any], person: str) -> dict[str, str]:
    (found,) = [b["text"] for b in out["frame"]["bubbles"] if b["npc"] == person]
    return found


def both(words: dict[str, str]) -> dict[str, str]:
    return {lang: words[lang] for lang in LANGS}


def blockers(game, person: str) -> list[dict[str, str]]:
    body = {"verb": "entrust", "npc": person, "kind": "testify"}
    return json.loads(game.preview_json(json.dumps(body)))["blockers"]


# ------------------------------------------------------------------------------- what they saw


@pytest.mark.parametrize(
    ("variant", "person", "day", "hour", "item"),
    [
        ("v_boat", "xiao_man", 3, 18, "e_xiaoman_testimony"),
        ("v_boat", "gengfu", 4, 16, "e_gengfu_boat"),
        ("v_flood", "gengfu", 4, 16, "e_gengfu_flood"),
        ("v_drunk", "gengfu", 4, 16, "e_gengfu_dalang"),
        ("v_boat", "zhou_huoji", 3, 10, "e_dalang_home"),
    ],
)
def test_a_witness_says_what_they_saw_as_they_hand_it_over(variant, person, day, hour, item):
    game = scene(variant, person, day, hour)
    out = ask_to_testify(game)
    assert ack(out) == ("applied", None)
    assert events(out, "testified")[0]["items"] == [item]
    assert said(out, person) == both(TABLE["say"][item])


def test_an_item_without_words_keeps_the_testified_line():
    game = scene("v_flood", "miaozhu", 4, 10)
    out = ask_to_testify(game)
    assert events(out, "testified")[0]["items"] == ["e_he_lamp"]
    assert "e_he_lamp" not in TABLE["say"]
    assert said(out, "miaozhu") in [both(v) for v in voices.variants("miaozhu", "testified")]


def test_two_items_are_said_one_after_the_other_in_the_order_of_the_script():
    game = scene("v_boat", "zhou_huoji", 3, 10, held=("e_liner_testimony",))
    out = ask_to_testify(game)
    assert events(out, "testified")[0]["items"] == ["e_dalang_home", "e_huoji_testimony"]
    expected = phrases.joined(TABLE["say"]["e_dalang_home"], TABLE["say"]["e_huoji_testimony"])
    assert said(out, "zhou_huoji") == expected


@pytest.mark.parametrize(
    ("variant", "person", "day", "hour", "prop"),
    [
        ("v_boat", "xiao_man", 3, 18, "pr_boat_damaged"),
        ("v_boat", "xiao_man", 3, 18, "pr_he_under_bridge"),
        ("v_boat", "gengfu", 4, 16, "pr_he_under_bridge"),
        ("v_drunk", "gengfu", 4, 16, "pr_dalang_at_bridge"),
        ("v_flood", "miaozhu", 4, 10, "pr_he_home"),
    ],
)
def test_asked_a_witness_says_what_they_saw_and_no_more(variant, person, day, hour, prop):
    game = scene(variant, person, day, hour)
    out = act(game, "ask", topic=prop)
    assert events(out, "asked")[0]["prop"] == prop
    (row,) = [r for r in TABLE["seen"] if (r["who"], r["prop"]) == (person, prop)]
    assert said(out, person) == both(row)


@pytest.mark.parametrize(("person", "day", "hour"), [("xiao_man", 3, 18), ("gengfu", 4, 16)])
def test_a_note_names_nobody_the_witness_could_not_make_out(person, day, hour):
    """They saw a boat and somebody in it, and could not say who: no more does the notebook."""
    for ask in (ask_to_testify, lambda game: act(game, "ask", topic="pr_he_under_bridge")):
        out = ask(scene("v_boat", person, day, hour, trust=100))
        notes = [entry["text"] for entry in out["frame"]["notebook"]]
        assert notes
        for text in notes:
            assert "老何" not in text["zh"] and "Boatman He" not in text["en"]


# ------------------------------------------------------------------------------- when to come back


@pytest.mark.parametrize(
    ("person", "day", "hour", "zh", "en"),
    [
        ("xiao_man", 1, 10, "后天傍晚五点以后", "after five in the evening the day after tomorrow"),
        ("xiao_man", 3, 10, "今天傍晚五点以后", "today after five in the evening"),
        ("miaozhu", 1, 10, "第四天早上八点以后", "after eight in the morning on day 4"),
        ("gengfu", 3, 16, "明天下午三点以后", "after three tomorrow afternoon"),
        ("li_er", 1, 7, "今天早上八点以后", "today after eight in the morning"),
        (
            "zhou_huoji",
            1,
            10,
            "后天早上八点以后",
            "after eight in the morning the day after tomorrow",
        ),
    ],
)
def test_too_early_a_witness_says_when_to_come_back(person, day, hour, zh, en):
    game = scene("v_flood", person, day, hour)
    ahead = blockers(game, person)
    assert ahead == [{"zh": f"{zh}再来", "en": f"Come back {en}"}]
    out = ask_to_testify(game)
    assert ack(out) == ("rejected", "closed")
    line = TABLE["later"][person]
    assert said(out, person) == {
        "zh": line["zh"].replace("{when}", zh),
        "en": line["en"].replace("{when}", en),
    }


def test_when_nothing_opens_again_the_line_and_the_preview_of_today_stay():
    game = scene("v_boat", "xiao_man", 5, 10)
    assert blockers(game, "xiao_man") == [
        {"zh": "今天傍晚五点以后再来", "en": "Come back today after five in the evening"}
    ]
    late = scene("v_boat", "miaozhu", 5, 19)
    assert blockers(late, "miaozhu") == [{"zh": "换个时辰再来", "en": "Try again later"}]
    out = ask_to_testify(late)
    assert ack(out) == ("rejected", "closed")
    assert said(out, "miaozhu") in [both(v) for v in voices.variants("miaozhu", "closed")]


def _moments():
    """Every hour of days 1 to 5, the night's hours included."""
    for day in range(1, SCRIPT["days"] + 1):
        for hour in range(24):
            yield day, hour


def _holders() -> list[tuple[str, list[dict[str, Any]]]]:
    """Each person with a line for coming back, and the items it speaks of."""
    out = []
    for person in TABLE["later"]:
        items = witnesses.told_items(person) or [
            item
            for item in SCRIPT["evidence"]
            if item.get("acquire", {}).get("gatekeeper") == person
        ]
        out.append((person, items))
    return out


@pytest.mark.parametrize(("person", "items"), _holders(), ids=[p for p, _ in _holders()])
def test_the_hour_named_is_the_next_one_the_clock_opens(person, items):
    world = world_of(talking())
    trusted = {"evidence": [], "trust": [100] * len(world.cast.people)}

    def shut(item, day, hour) -> bool:
        return evidence.gate(world, trusted, item, clock.at(at(day, hour))) == "closed"

    for day, hour in _moments():
        now = clock.at(at(day, hour))
        here = evidence.game_minute(now)
        closed = [item for item in items if shut(item, day, hour)]
        coming = [
            (d, h)
            for d, h in _moments()
            if (d - 1) * 1440 + h * 60 > here and any(not shut(item, d, h) for item in closed)
        ]
        line = witnesses.later_line(trusted, person, items, now)
        words = witnesses.when_words(trusted, items, now)
        if not coming:
            assert line is None and words is None, (day, hour)
            continue
        assert line is not None and words is not None, (day, hour)
        today, named_day, named_hour = (int(part) for part in line[1].split("."))
        assert (today, (named_day, named_hour)) == (now.day, coming[0]), (day, hour)
        assert words == commitments.spoken_after(today, named_day, named_hour)
        assert any(not shut(item, named_day, named_hour) for item in items)
        for lang in LANGS:
            told = witnesses.words(person, witnesses.LATER, *line, 0)[lang]
            assert words[lang] in told and "{" not in told


def test_the_accountant_says_hours_on_a_day_the_book_is_or_was_open():
    items = [i for i in SCRIPT["evidence"] if i["id"] == "e_repair_record"]
    section = {"evidence": [], "trust": []}
    found = {
        (day, hour): (
            witnesses.later_line(section, "zhangfang", items, clock.at(at(day, hour))) or [None]
        )[0]
        for day, hour in [(2, 10), (3, 18), (4, 8), (4, 18), (5, 8), (5, 18)]
    }
    assert found == {
        (2, 10): "days",
        (3, 18): "days",
        (4, 8): "hours",
        (4, 18): "hours",
        (5, 8): "hours",
        (5, 18): None,
    }


def _at_the_ledger(day: int, hour: int):
    """A game with the manager beside the ledger and the accountant next to them."""
    game = talking("cha_laoban", day=1, hour=8)
    act(game, "leave")
    from bridge_helpers import run_to

    run_to(game, at(day, hour))
    silence(game)
    world = world_of(game)
    x, y, w, h = world.town.places["p_accountant_home"].rect
    cells = [
        (cx, cy)
        for cx in range(x, x + w)
        for cy in range(y, y + h)
        if world.town.grid.walkable(world.town.grid.index(cx, cy))
    ]
    put(game, *cells[0])
    keeper = npc_of(game, "zhangfang")
    keeper["x"], keeper["y"] = cells[0]
    keeper["mode"] = "routine"
    return game


@pytest.mark.parametrize(("day", "hour", "which"), [(3, 18, "days"), (4, 8, "hours")])
def test_the_keeper_says_when_to_come_back_for_the_ledger(day, hour, which):
    game = _at_the_ledger(day, hour)
    out = act(game, "look", at="t_repair_ledger")
    assert ack(out) == ("rejected", "closed")
    line = me(game)["line"]
    assert line[0] == "zhangfang" and line[2:4] == [witnesses.LATER, which]
    words = witnesses.words("zhangfang", witnesses.LATER, which, line[4], line[1])
    assert said(out, "zhangfang") == words


def test_the_keeper_says_nothing_from_far_off():
    game = _at_the_ledger(3, 18)
    keeper = npc_of(game, "zhangfang")
    keeper["x"] += 5
    out = act(game, "look", at="t_repair_ledger")
    assert ack(out) == ("rejected", "closed")
    assert not me(game)["line"] or me(game)["line"][0] != "zhangfang"


# ------------------------------------------------------------------------------- nothing to tell


@pytest.mark.parametrize(
    ("variant", "person", "day", "hour", "item"),
    [
        ("v_flood", "xiao_man", 3, 18, "e_xiaoman_testimony"),
        ("v_boat", "miaozhu", 4, 10, "e_he_lamp"),
    ],
)
def test_a_person_with_nothing_to_tell_says_why(variant, person, day, hour, item):
    game = scene(variant, person, day, hour)
    for _ in range(2):
        out = ask_to_testify(game)
        assert ack(out) == ("rejected", "nothing_to_say")
        assert said(out, person) == both(TABLE["none"][item])
    assert "none_said" not in me(game)


def test_the_clerk_says_once_that_the_hour_of_the_young_master_is_not_known():
    game = scene("v_drunk", "zhou_huoji", 3, 10, held=("e_liner_testimony",))
    out = ask_to_testify(game)
    assert events(out, "testified")[0]["items"] == ["e_huoji_testimony"]
    assert "none_said" not in me(game)
    out = ask_to_testify(game)
    assert ack(out) == ("rejected", "nothing_to_say")
    assert said(out, "zhou_huoji") == both(TABLE["none"]["e_dalang_home"])
    out = ask_to_testify(game)
    assert ack(out) == ("rejected", "said_already")
    assert said(out, "zhou_huoji") != both(TABLE["none"]["e_dalang_home"])
    assert me(game)["none_said"] == ["e_dalang_home"]


# ------------------------------------------------------------------------------- no denial after


def test_a_person_who_has_told_it_does_not_deny_it():
    game = scene("v_boat", "li_er", 1, 9)
    before = events(act(game, "ask", topic="pr_liner_at_bridge"), "asked")[0]
    assert before["path"] == "lie" and before["prop"] == "pr_liner_not_bridge"
    assert events(ask_to_testify(game), "testified")[0]["items"] == ["e_liner_testimony"]
    for topic in ("pr_liner_at_bridge", "pr_liner_looking", "p_bridge", "li_er"):
        after = events(act(game, "ask", topic=topic), "asked")[0]
        assert after["path"] == "belief", (topic, after)
        assert after["prop"] != "pr_liner_not_bridge"


# ------------------------------------------------------------------------------- no model


def test_no_model_is_asked_about_these_lines():
    room = Room("xiao_man", seed=seed_of("v_boat"), day=3, hour=18)
    section = me(room.game)
    section["trust"] = [80] * len(section["trust"])
    room.act("ask", topic="pr_boat_damaged")
    assert room.requests == []
    room.act("entrust", kind="testify", target="", cite=[], words="您看见什么就说什么。")
    (judge,) = room.requests  # how far the words move the child: not a line
    assert judge["interaction_id"].startswith("judge:")
    room.result(judge, status="error")
    assert room.requests == [judge]
    assert state_of(room.game)["player"]["line"][2] == witnesses.WITNESS
    silent = Room("miaozhu", seed=seed_of("v_boat"), day=4, hour=10)
    section = me(silent.game)
    section["trust"] = [80] * len(section["trust"])
    silent.act("entrust", kind="testify", target="", cite=[], words="请您讲讲。")
    assert silent.requests == []
    assert state_of(silent.game)["player"]["line"][2] == witnesses.NONE
