"""Before the night of the festival: what the lists say on the last day, what the card of the night
asks, what the frame says of the night (``player.tonight``) and what a promise of the main lantern
is warned of."""

from __future__ import annotations

import json
from typing import Any

import pytest
from bridge_helpers import at, state_of, world_of
from goals_helpers import Hand, body, hand
from player_helpers import beside, silence

from lantern_core.api import Game
from lantern_core.cognition.lines import capitalise
from lantern_core.world.bridge import agenda, agenda_terms, clock, evidence, roles
from lantern_core.world.bridge.data import CAST
from lantern_core.world.bridge.lore import lore

PEOPLE = [person["id"] for person in CAST["people"]]
LANTERN, LEAD, SPEAK = "t_honor_light", "lead_lanterns", "stage_words"
ON_THE_LAST_DAY = {"slighted", "tonight", "taken"}
SAID_ONCE = {
    "truth", "truth_saw", "peace", "bridge", "detour", "cleared", "kept", "tonight", "taken",
    "slighted",
}  # fmt: skip


def pledge(number: int, person: str, what: str, item: str = "", state: str = "open") -> dict:
    return {
        "id": f"k{number}", "to": person, "what": what, "item": item,
        "amount": 20 if what == "wage" else 0, "size": 1, "made": 0, "due": 5, "state": state,
        "ended": -1 if state == "open" else 0,
    }  # fmt: skip


def promises(*rows: tuple) -> list[dict]:
    return [pledge(number, *row) for number, row in enumerate(rows)]


def env_of(h: Hand, tick: int | None = None) -> agenda_terms.Env:
    return agenda_terms.Env(
        world_of(h.game), state_of(h.game), clock.at(h.game.tick if tick is None else tick)
    )


def holds(h: Hand, who: str, cond: dict[str, Any]) -> bool:
    return roles.holds(roles.Ctx(env_of(h), who, None), cond)


def talk_to(h: Hand, person: str) -> None:
    if h.state["player"]["talk"]:
        h.send(body("leave"))
    for _ in range(200):
        beside(h.game, person)
        silence(h.game)
        if h.acks(h.send(body("talk", npc=person))) == [("applied", None)]:
            return
    raise AssertionError(f"{person} would not talk")


@pytest.fixture(scope="module")
def morning():
    """The snapshot of a quiet game with a clear sky, at eight on the last morning."""
    h = hand(3)
    h.run_to(at(5, 8))
    return h.game.snapshot_json()


@pytest.fixture
def day5(morning) -> Hand:
    return Hand(Game.from_snapshot_json(morning))


# ---------------------------------------------------------------------------- the conditions


def test_wish_granted_is_holding_what_one_asks_for_open_or_kept(day5):
    cond = {"kind": "wish_granted"}

    def granted(who: str, *rows: tuple) -> bool:
        day5.state["player"]["pledges"] = promises(*rows)
        return holds(day5, who, cond)

    # li_laotai asks to light the main lantern, li_er for a back-row stall, xiao_man for a place
    assert granted("li_laotai", ("li_laotai", "role", LANTERN))
    assert granted("li_laotai", ("li_laotai", "role", LANTERN, "kept"))
    assert not granted("li_laotai", ("li_laotai", "role", LANTERN, "broken"))
    assert not granted("li_laotai", ("li_da", "role", LANTERN))
    assert not granted("li_laotai", ("li_laotai", "role", LEAD))
    assert granted("li_er", ("li_er", "stall", "back"))
    assert not granted("li_er", ("li_er", "stall", "front"))
    assert granted("xiao_man", ("xiao_man", "slot", "4"))
    assert not granted("li_da", ("li_da", "wage"))  # a wage is not a thing of the night


def test_role_taken_is_somebody_else_holding_it(day5):
    cond = {"kind": "role_taken", "role": LANTERN}
    day5.state["player"]["pledges"] = []
    assert not holds(day5, "li_laotai", cond)
    day5.state["player"]["pledges"] = promises(("li_laotai", "role", LANTERN))
    assert not holds(day5, "li_laotai", cond) and holds(day5, "li_er", cond)
    day5.state["player"]["pledges"] = promises(("li_laotai", "role", LANTERN, "broken"))
    assert not holds(day5, "li_er", cond)


def test_slighted_is_the_family_that_would_be_left_out_if_the_night_came_now(day5):
    day5.state["player"]["pledges"] = promises(("li_er", "role", LANTERN))
    assert holds(day5, "zhou_zhanggui", {"kind": "slighted"})
    assert not holds(day5, "li_laotai", {"kind": "slighted"})
    assert not holds(day5, "old_he", {"kind": "slighted"})  # of neither family
    assert holds(day5, "li_laotai", {"kind": "slighted", "family": "fam_zhou"})
    # whatever the way across: there is none yet
    assert day5.goals["flags"] == {}
    day5.goals["flags"]["reconciled"] = 7
    assert not holds(day5, "zhou_zhanggui", {"kind": "slighted"})


def test_busy_is_a_role_a_stall_or_a_place_and_not_a_wage(day5):
    cond = {"kind": "busy", "who": "zhou_erlang"}
    for row, expected in (
        (("zhou_erlang", "role", LEAD), True),
        (("zhou_erlang", "stall", "back"), True),
        (("zhou_erlang", "slot", "1"), True),
        (("zhou_erlang", "wage"), False),
        (("zhou_erlang", "slot", "1", "broken"), False),
    ):
        day5.state["player"]["pledges"] = promises(row)
        assert holds(day5, "li_xiaomei", cond) is expected, row


def test_testified_is_holding_what_the_person_saw(day5):
    cond = {"kind": "testified"}
    assert not holds(day5, "xiao_man", cond)
    day5.state["player"]["evidence"] += [item["id"] for item in evidence.items_at("xiao_man")]
    assert holds(day5, "xiao_man", cond)


# ------------------------------------------------------------------------------ the lists


def test_the_last_day_lines_of_a_greeting_stand_right_after_the_broken_promise():
    for person in PEOPLE:
        entries = roles.entries(person, roles.GREET)
        ids = [entry["id"] for entry in entries]
        here = [i for i, name in enumerate(ids) if name in ON_THE_LAST_DAY]
        if not here:
            continue
        assert here == list(range(ids.index("broken") + 1, ids.index("broken") + 1 + len(here))), (
            ids
        )
        for i in here:
            assert {"kind": "after", "day": 5, "hour": 6} in entries[i]["when"], (person, ids[i])
    heads = {p for p in PEOPLE if "slighted" in [e["id"] for e in roles.entries(p, roles.GREET)]}
    assert heads == {"li_laotai", "zhou_zhanggui"}


def test_the_news_in_the_greetings_and_last_words_of_all_twenty_is_said_once():
    for person in PEOPLE:
        for kind in (roles.GREET, roles.CHAT):
            for entry in roles.entries(person, kind):
                if entry["id"] in SAID_ONCE:
                    assert entry.get("once"), (person, kind, entry["id"])
                if entry["id"] in ("broken", "festival"):
                    assert not entry.get("once"), (person, kind, entry["id"])


def test_a_truth_that_has_been_said_is_not_said_again(day5):
    day5.state["player"]["pledges"] = []
    day5.goals["flags"]["truth_told"] = 7
    talk_to(day5, "sishu_xiansheng")  # the first talk is the first meeting
    talk_to(day5, "sishu_xiansheng")
    assert "truth" in day5.state["player"]["once"]["sishu_xiansheng"]
    env = env_of(day5)
    assert roles.pick(env, "sishu_xiansheng", roles.GREET, env.now.day) == "again"


def test_the_heads_greet_the_manager_about_the_night_from_six_of_the_last_day(day5):
    day5.state["player"]["pledges"] = promises(("li_er", "role", LANTERN))
    last_day = env_of(day5, at(5, 9))
    before = env_of(day5, at(4, 12))
    pick = lambda env, who: roles.pick(env, who, roles.GREET, env.now.day)  # noqa: E731
    assert pick(last_day, "zhou_zhanggui") == "slighted"
    assert pick(last_day, "li_laotai") == "taken"  # li_er has it, and li_laotai asks for it
    assert pick(before, "zhou_zhanggui") not in ON_THE_LAST_DAY
    assert pick(before, "li_laotai") not in ON_THE_LAST_DAY
    day5.state["player"]["pledges"] = promises(("li_laotai", "role", LANTERN))
    assert pick(last_day, "li_laotai") == "tonight"


# ------------------------------------------------------------------------------ the card


def look_again(h: Hand) -> None:
    """One call in which the card looks at the state again: a case that is written into the
    state makes no event that would tell it to."""
    h.state[agenda.SECTION]["mark"] = []
    h.send()


def card(h: Hand) -> dict[str, Any]:
    return {task["id"]: task for task in h.frame["tasks"]}["t_festival_night"]


ROLE_WORDS = {
    "zh": "点主灯、领队、上台说吉祥话",
    "en": "lighting the main lantern, leading the parade and speaking the blessings",
}


def test_the_card_of_the_night_opens_the_sheet_and_says_what_is_left_to_settle(day5):
    day5.goals["flags"]["bridge_fixed"] = 7
    day5.send()
    assert card(day5)["panel"] == "tonight" and card(day5)["action"] is None
    assert card(day5)["next"] == {
        "zh": f"今晚的差事还没定：{ROLE_WORDS['zh']}。不排也行，到点照样点灯。",
        "en": f"Still to be settled for tonight: {ROLE_WORDS['en']}. You can leave it, and the "
        "festival will go ahead.",
    }

    day5.state["player"]["wanted"] = {
        "sishu_xiansheng": [10, "role", SPEAK, 0, "testify", ""],
        "zuzhang": [20, "role", LEAD, 0, "convene", ""],
    }
    look_again(day5)
    elder = capitalise(lore().names["zuzhang"]["en"])
    assert card(day5)["next"] == {
        "zh": f"{lore().names['zuzhang']['zh']}想领队，还等着回话。",
        "en": f"{elder} is still waiting for an answer about leading the parade.",
    }

    day5.state["player"]["pledges"] = promises(("zuzhang", "role", LEAD))  # the last one is given
    look_again(day5)
    assert card(day5)["next"]["zh"] == (
        f"{lore().names['sishu_xiansheng']['zh']}想上台说吉祥话，还等着回话。"
    )
    day5.state["player"]["pledges"] = promises(
        ("zuzhang", "role", LEAD), ("li_er", "role", LANTERN), ("sishu_xiansheng", "role", SPEAK)
    )
    look_again(day5)
    assert card(day5)["next"] == {
        "zh": "三件差事都有人了。灯队 21:00 出发。",
        "en": "All three roles are taken. The parade sets out at 21:00.",
    }
    assert card(day5)["action"] is None


def test_from_five_or_with_no_way_across_the_card_says_what_it_said_before(day5):
    day5.send()
    assert card(day5)["next"]["zh"] == "查清石桥或夹道能否通行。傍晚到桥边等候游灯。"
    day5.goals["flags"]["bridge_fixed"] = 7
    day5.run_to(at(5, 17, 30))
    assert card(day5)["next"]["zh"] == "桥能走了。灯队今晚九点过桥，天黑前到桥边等着。"
    assert card(day5)["panel"] == "tonight"


# ---------------------------------------------------------------------------- player.tonight


def test_the_frame_says_what_is_settled_and_what_is_asked_on_the_last_day(day5):
    day5.goals["flags"]["bridge_fixed"] = 7
    day5.state["player"]["pledges"] = promises(
        ("li_er", "role", LANTERN), ("li_da", "stall", "front"), ("shitou", "slot", "2"),
        ("zuzhang", "wage"),
    )  # fmt: skip
    day5.state["player"]["wanted"] = {
        "li_laotai": [100, "role", LANTERN, 0, "material", ""],
        "zuzhang": [50, "role", LEAD, 0, "convene", ""],
        "sishu_xiansheng": [60, "role", SPEAK, 0, "testify", ""],
        "zhou_zhanggui": [70, "stall", "front", 0, "material", ""],
        "xiao_man": [80, "slot", "", 0, "testify", ""],
        "shitou": [90, "slot", "", 0, "join", ""],  # has a place already
        "li_da": [95, "stall", "front", 0, "join", ""],  # has a front stall already
        "zhou_niangzi": [40, "stall", "back", 0, "join", ""],
    }
    day5.send()
    assert day5.frame["player"]["tonight"] == {
        "way": "bridge",
        "together": False,
        "slighted": "fam_zhou",
        "light": {"npc": "li_er", "asked": ["li_laotai"]},
        "lead": {"npc": None, "asked": ["zuzhang"]},
        "speak": {"npc": None, "asked": ["sishu_xiansheng"]},
        "front": {"npcs": ["li_da"], "left": 1, "asked": ["zhou_zhanggui"]},
        "back": {"npcs": [], "left": 4, "asked": ["zhou_niangzi"]},
        "slots": {"npcs": [{"npc": "shitou", "slot": 2}], "left": 4, "asked": ["xiao_man"]},
    }


def test_the_way_and_the_peace_are_those_of_the_flags(day5):
    day5.state["player"]["pledges"] = promises(("li_er", "role", LANTERN))
    day5.send()
    tonight = day5.frame["player"]["tonight"]
    assert (tonight["way"], tonight["slighted"]) == ("none", "")  # nobody is left out of no night
    day5.goals["flags"].update(detour_done=7, reconciled=7)
    day5.send()
    tonight = day5.frame["player"]["tonight"]
    assert (tonight["way"], tonight["together"], tonight["slighted"]) == ("lane", True, "")


def test_the_frame_says_nothing_of_the_night_before_the_last_day_or_after_the_ending():
    h = hand(3)
    h.run_to(at(4, 12))
    assert h.frame["time"]["day"] == 4 and "tonight" not in h.frame["player"]
    h.run_to(at(5, 6))
    h.send()
    assert h.frame["time"]["day"] == 5 and "tonight" in h.frame["player"]
    h.run_to(at(5, 22))
    assert h.kinds("ending") and "tonight" not in h.frame["player"]


# ------------------------------------------------------------------------------ the warning


def reasons_of(h: Hand, person: str, item: str = LANTERN) -> list[dict[str, Any]]:
    action = {"verb": "promise", "npc": person, "what": "role", "item": item}
    return json.loads(h.game.preview_json(json.dumps(action)))["reasons"]


def warned(h: Hand, person: str, item: str = LANTERN) -> list[str]:
    return [r["text"]["zh"] for r in reasons_of(h, person, item) if "两家" in r["text"]["zh"]]


def test_a_lantern_that_would_leave_the_other_family_out_is_warned_of():
    h = hand(3)
    h.send()
    assert warned(h, "li_er") == ["两家还没和好，周家灯会当晚要是什么也没有，未必肯来"]
    (reason,) = [r for r in reasons_of(h, "li_er") if "families" in r["text"]["en"]]
    assert reason == {
        "sign": -1,
        "text": {
            "zh": "两家还没和好，周家灯会当晚要是什么也没有，未必肯来",
            "en": "The families haven't made peace, and the Zhou family may stay away if they "
            "have nothing to do that night",
        },
    }
    assert warned(h, "zhou_zhanggui") == ["两家还没和好，李家灯会当晚要是什么也没有，未必肯来"]
    assert warned(h, "old_he") == []  # of neither family
    assert warned(h, "li_er", LEAD) == []  # not the main lantern
    h.state["player"]["pledges"] = promises(("zhou_niangzi", "stall", "back"))
    assert warned(h, "li_er") == []  # the Zhou family has something
    h.state["player"]["pledges"] = promises(("zhou_niangzi", "wage"))
    assert len(warned(h, "li_er")) == 1  # a wage is not something to do on the night
    h.goals["flags"]["reconciled"] = 7
    assert warned(h, "li_er") == []


def test_on_the_last_day_the_warning_speaks_of_tonight(day5):
    day5.state["player"]["pledges"] = []
    assert warned(day5, "li_er") == ["两家还没和好，周家今晚要是什么也没有，未必肯来"]
