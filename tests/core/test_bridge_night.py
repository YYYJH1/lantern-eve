"""The night of the festival follows what the manager gave away.

The block ``festival`` of the ending, the lines of the ending page and the picture of the night all
come of one set of promises, so no line may say what the block denies. Most cases are set up on a
game on the eve of the last night without playing: the promises and the flags are written into its
state and the night is made by the functions that make the ending. Three nights are also played
through the ordinary inputs."""

from __future__ import annotations

import itertools
import json
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any

import pytest
from bridge_helpers import at
from goals_helpers import LAST_NIGHT, Hand, body, hand
from player_helpers import beside, silence

import bots
from bots.base import Bot
from lantern_core.api import Game, preset
from lantern_core.replay import Recorder, rebuild
from lantern_core.world.bridge import (
    clock,
    evidence,
    festival,
    goals_call,
    goals_work,
    pledges,
    roles,
)
from lantern_core.world.bridge.data import SCRIPT
from lantern_core.world.bridge.lore import lore
from lantern_core.world.bridge.world import static

TOWN, CAST = static()
PEOPLE = [person.id for person in CAST.people]
HEADS, ELDER = list(goals_call.HEADS), goals_call.ELDER
WATCHMAN = "gengfu"
FAMILY = lore().family
LI, ZHOU = FAMILY[HEADS[0]], FAMILY[HEADS[1]]
LANTERN, LEAD, SPEAK = "t_honor_light", "lead_lanterns", "stage_words"
JOBS = ("light", "lead", "speak", "front", "slot", "back")
WAYS = {"bridge": ("bridge_fixed",), "lane": ("detour_done",), "none": ()}
TABLE = SCRIPT["night"]
NEVER = 10**9  # a recorder that keeps no snapshot on the way


# ---------------------------------------------------------------------------- the promises


def role(person: str, item: str, state: str = "open") -> tuple[str, str, str, str]:
    return ("role", item, person, state)


def stall(row: str, person: str, state: str = "open") -> tuple[str, str, str, str]:
    return ("stall", row, person, state)


def slot(number: int, person: str, state: str = "open") -> tuple[str, str, str, str]:
    return ("slot", str(number), person, state)


def wage(person: str, state: str) -> tuple[str, str, str, str]:
    return ("wage", "", person, state)


def pledge(number: int, what: str, item: str, person: str, state: str) -> dict[str, Any]:
    """The promise as the state keeps it."""
    return {
        "id": f"k{number}",
        "to": person,
        "what": what,
        "item": item,
        "amount": 20 if what == "wage" else 0,
        "size": 1,
        "made": 0,
        "due": 5,
        "state": state,
        "ended": -1 if state == "open" else 0,
    }


def delivery() -> dict[str, Any]:
    """The bamboo that the Li family lent, on the bridge."""
    return {
        "id": "m99", "by": "li_da", "item": "bamboo", "amount": 4, "made": 0,
        "due": {"day": 2, "hour": 6}, "start": 0, "due_at": 0, "late_at": 0, "task": 0,
        "state": "delivered", "reason": "", "ended": 10,
    }  # fmt: skip


# ------------------------------------------------------------------------------ the night


@dataclass
class Night:
    """One night as the ending makes it: the block without the crowd, the rows of the page, the
    page in words, and the promises that count."""

    block: dict[str, Any]
    rows: list[list[str]]
    page: list[dict[str, Any]]
    counted: list[tuple[str, str, str]]  # (what, item, person): open or kept, not a wage

    def holders(self) -> dict[str, list[str]]:
        found: dict[str, list[str]] = {job: [] for job in JOBS}
        names = {LANTERN: "light", LEAD: "lead", SPEAK: "speak"}
        for what, item, person in self.counted:
            job = names[item] if what == "role" else "slot" if what == "slot" else item
            if person not in found[job]:
                found[job].append(person)
        return found

    def first_jobs(self) -> list[tuple[str, str]]:
        seen: list[str] = []
        out = []
        for job, people in self.holders().items():
            for person in people:
                if person not in seen:
                    seen.append(person)
                    out.append((person, job))
        return out


class Eve:
    """A game on the eve of the last night, on which cases are set up and the night is made."""

    def __init__(self, snapshot: str) -> None:
        self.game = Game.from_snapshot_json(snapshot)
        self.world, self.state = self.game._kernel.world, self.game._kernel.state["world"]
        self.public = dict(self.state["player"]["public"])
        self.held = list(self.state["player"]["evidence"])
        self.commitments = list(self.state["commitments"]["list"])
        self.routines = {row["id"]: row["place"] for row in self.state["npcs"]["list"]}

    def night(
        self,
        flags: tuple[str, ...],
        promises: tuple[tuple[str, str, str, str], ...] = (),
        public: dict[str, Any] | None = None,
        testified: bool = False,
        delivered: bool = False,
    ) -> Night:
        state = self.state
        state["goals"]["flags"] = dict.fromkeys(flags, 7)
        state["player"]["pledges"] = [pledge(i, *row) for i, row in enumerate(promises)]
        state["player"]["public"] = {**self.public, **(public or {})}
        seen = [item["id"] for item in evidence.items_at("xiao_man")] if testified else []
        state["player"]["evidence"] = self.held + seen
        state["commitments"]["list"] = self.commitments + ([delivery()] if delivered else [])
        how = goals_work.passage(state["goals"]["flags"])
        if how != "none":
            pledges.settle(state["player"], LAST_NIGHT)
        parts = festival.night(state, how, "reconciled" in flags)
        rows = roles.epilogue(self.world, state, clock.at(LAST_NIGHT), parts)
        return Night(
            block={**parts, "named": festival.named(state, rows)},
            rows=rows,
            page=roles.epilogue_wire(rows, parts, roles.cleared(state)),
            counted=[
                (what, item, person)
                for what, item, person, status in promises
                if what != "wage" and status != "broken"
            ],
        )


@pytest.fixture(scope="module")
def eve_snapshot() -> str:
    """The snapshot of a quiet game with a clear sky, on the eve of the last night."""
    h = hand(3)
    h.run_to(LAST_NIGHT)
    return h.game.snapshot_json()


@pytest.fixture
def eve(eve_snapshot) -> Eve:
    return Eve(eve_snapshot)


# ------------------------------------------------------------------ the sets and the sweeps

# Stalls and places on the programme, and speeches, to set beside the two roles that the sweep
# gives out. A wage and a broken promise count for nothing on the night.
SETS: tuple[tuple[tuple[str, str, str, str], ...], ...] = (
    (),
    (
        stall("front", "zhou_zhanggui"), stall("front", "cha_laoban"), stall("back", "li_er"),
        stall("back", "zhou_niangzi"), slot(1, "shitou"), slot(3, "li_xiaomei"),
        role("sishu_xiansheng", SPEAK),
    ),
    (
        stall("back", "zhangfang"), stall("back", "miaozhu"), stall("back", "old_he"),
        stall("back", "li_er"), slot(2, "zhou_erlang"), slot(4, "xiao_man"), role("old_he", SPEAK),
    ),
    (
        stall("front", "li_da"), stall("front", "li_da"), stall("back", "zhou_dalang"),
        slot(5, "mujiang"), role("zhou_huoji", SPEAK),
    ),
    (
        stall("front", "zhou_erlang"), stall("back", "zhou_huoji"), stall("back", "old_he"),
        slot(1, "gengfu"),
    ),
    tuple(
        wage(person, "kept")
        for person in (
            "li_laotai", "li_da", "zhou_zhanggui", "gengfu", "zuzhang", "li_er", "zhou_dalang",
        )
    ),
    tuple(
        wage(person, "broken") for person in ("li_laotai", "li_da", "zhou_zhanggui", "zhou_huoji")
    ),
    (
        stall("front", "li_da", "broken"), role("sishu_xiansheng", SPEAK, "broken"),
        slot(2, "li_xiaomei", "broken"),
    ),
    (stall("back", "zhou_niangzi", "kept"), slot(1, "shitou", "kept")),
)  # fmt: skip

# The other facts that the lines read: the truth told, the rumour cleared, the cause the manager
# told the town, who owned up, the bamboo that was lent, what the child saw.
EXTRAS: tuple[dict[str, Any], ...] = (
    {},
    {"flags": ("truth_told",)},
    {"public": {"clarified": True}},
    {"flags": ("truth_told",), "public": {"told_cause": "boat"}},
    {"public": {"told_cause": "flood"}},
    {"public": {"told_cause": "drunk"}},
    {"flags": ("truth_told",), "public": {"owned": "old_he"}},
    {"flags": ("truth_told",), "public": {"owned": "zhou_dalang"}},
    {"delivered": True},
    {"flags": ("truth_told",), "testified": True},
)


def with_roles(lighter: str | None, leader: str | None, extra: tuple = ()) -> tuple:
    """The promises of the two roles that are swept, and then ``extra``."""
    return (
        *([role(lighter, LANTERN)] if lighter else []),
        *([role(leader, LEAD)] if leader else []),
        *extra,
    )


def every_way(eve: Eve) -> Iterator[tuple[tuple[str, ...], tuple, Night]]:
    """The three ways, peace or not, the lantern to each of the twenty or to nobody, the head of
    the parade to each of the twenty or to nobody, with the sets."""
    people = (None, *PEOPLE)
    for (_, way), peace in itertools.product(WAYS.items(), (False, True)):
        flags = (*way, *(("reconciled",) if peace else ()))
        for lighter, leader in itertools.product(people, people):
            for extra in SETS:
                promises = with_roles(lighter, leader, extra)
                yield flags, promises, eve.night(flags, promises)


def every_story(eve: Eve) -> Iterator[tuple[tuple[str, ...], tuple, Night]]:
    """The same ways and peace with the other facts that the lines read."""
    lighters = (None, "li_laotai", "zhou_zhanggui", "li_er")
    for (_, way), peace in itertools.product(WAYS.items(), (False, True)):
        for extra, lighter, leader in itertools.product(EXTRAS, lighters, (None, "zuzhang")):
            flags = (*way, *(("reconciled",) if peace else ()), *extra.get("flags", ()))
            for index in (0, 5, 6):
                promises = with_roles(lighter, leader, SETS[index])
                rest = {key: value for key, value in extra.items() if key != "flags"}
                yield flags, promises, eve.night(flags, promises, **rest)


# ------------------------------------------------------------------------ the rules of the block


def expected_block(night: Night, flags: tuple[str, ...]) -> dict[str, Any]:
    """The block without ``bearers`` and ``named`` as the rules give it from the promises."""
    passage = goals_work.passage(dict.fromkeys(flags, 7))
    route = {"mended": "bridge", "detour": "lane", "none": "none"}[passage]
    together = "reconciled" in flags
    out: dict[str, Any] = {
        "route": route, "together": together, "lighter": [], "given": False, "beside": [],
        "leader": "", "gong": "", "speaker": "", "words": None, "stalls": [], "programme": [],
        "slighted": "",
    }  # fmt: skip
    if route == "none":
        return out
    held = {item: person for what, item, person in night.counted if what == "role"}
    lighter, leader, speaker = held.get(LANTERN), held.get(LEAD), held.get(SPEAK)
    out["lighter"] = [lighter] if lighter else HEADS if together else [ELDER]
    out["given"] = lighter is not None
    out["beside"] = [head for head in HEADS if head != lighter] if lighter and together else []
    out["leader"] = leader or WATCHMAN
    out["gong"] = WATCHMAN if leader and leader != WATCHMAN else ""
    out["speaker"] = speaker or ""
    out["words"] = TABLE["blessings"][speaker] if speaker else None
    rows = [{"npc": p, "row": item} for what, item, p in night.counted if what == "stall"]
    out["stalls"] = sorted(rows, key=lambda row: row["row"] != "front")
    rows = [{"npc": p, "slot": int(item)} for what, item, p in night.counted if what == "slot"]
    out["programme"] = sorted(rows, key=lambda row: row["slot"])
    if lighter and not together and FAMILY[lighter] in (LI, ZHOU):
        other = ZHOU if FAMILY[lighter] == LI else LI
        if not any(FAMILY[person] == other for _, _, person in night.counted):
            out["slighted"] = other
    return out


def check_the_places(eve: Eve, night: Night) -> None:
    """Everybody stands at the place of their routine unless their line says otherwise, and the
    house of a slighted family stays at its own."""
    at = {person: roles.entry_of(person, roles.EPILOGUE, entry) for person, entry in night.rows}
    for row in night.block["named"]:
        person = row["npc"]
        place = (at.get(person) or {}).get("at")
        if place in ("west", "east"):
            assert row == {"npc": person, "place": goals_work.BRIDGE, "spot": place}, row
        else:
            assert row == {"npc": person, "place": place or eve.routines[person]}, row
        if night.block["slighted"] and FAMILY[person] == night.block["slighted"]:
            assert place is None, (row, night.rows)
    assert [row["npc"] for row in night.block["named"]] == PEOPLE


def check_the_order(night: Night) -> None:
    """The given rows first, in the order of the jobs and then of the promises; then the rows of a
    slighted family in the order of the cast; then the rest in the order of the cast."""
    jobs = night.first_jobs() if night.block["route"] != "none" else []
    given = [[person, f"given:{job}"] for person, job in jobs]
    assert night.rows[: len(given)] == given, (night.rows, jobs)
    rest = night.rows[len(given) :]
    assert not any(entry.startswith("given:") for _, entry in rest), rest
    order = sorted(rest, key=lambda row: (row[1] != "slighted", PEOPLE.index(row[0])))
    assert rest == order
    assert len({person for person, _ in night.rows}) == len(night.rows) == len(PEOPLE)


def test_the_block_follows_the_rules_for_every_combination(eve):
    for flags, promises, night in every_way(eve):
        block = {key: value for key, value in night.block.items() if key != "named"}
        assert block == expected_block(night, flags), (flags, promises)
        check_the_places(eve, night)
        check_the_order(night)


def test_a_slighted_house_stays_at_home_and_its_head_says_so(eve):
    """The rows of the house of a slighted family are its own, and the head's is ``slighted``."""
    lit = with_roles("li_er", None)
    night = eve.night(("bridge_fixed",), lit)
    assert night.block["slighted"] == ZHOU
    rows = dict(night.rows)
    assert rows["zhou_zhanggui"] == rows["zhou_niangzi"] == rows["zhou_dalang"] == "slighted"
    night = eve.night(("bridge_fixed",), with_roles("zhou_zhanggui", None))
    assert night.block["slighted"] == LI
    rows = dict(night.rows)
    li = ("li_laotai", "li_da", "li_er", "li_xiaomei", "shitou")
    assert [rows[person] for person in li] == ["slighted"] * 5


# ------------------------------------------------------------------------ what a line may say


def stalls_of(block: dict[str, Any], person: str) -> list[str]:
    return [row["row"] for row in block["stalls"] if row["npc"] == person]


def on_programme(block: dict[str, Any], person: str) -> bool:
    return any(row["npc"] == person for row in block["programme"])


def lights(block: dict[str, Any], person: str) -> bool:
    return block["given"] and person in block["lighter"]


def lit_by(block: dict[str, Any], family: str) -> bool:
    return block["given"] and FAMILY[block["lighter"][0]] == family


def busy(block: dict[str, Any], person: str) -> bool:
    return (
        lights(block, person)
        or (block["leader"] == person and person != WATCHMAN)
        or block["speaker"] == person
        or bool(stalls_of(block, person))
        or on_programme(block, person)
    )


# A fact that a line can need of the block.
NEEDS: dict[str, Callable[[dict[str, Any], str], bool]] = {
    "parade": lambda block, who: block["route"] != "none",
    "no_parade": lambda block, who: block["route"] == "none",
    "bridge": lambda block, who: block["route"] == "bridge",
    "lane": lambda block, who: block["route"] == "lane",
    "no_bridge": lambda block, who: block["route"] != "bridge",
    "together": lambda block, who: block["together"],
    "apart": lambda block, who: not block["together"],
    "li_stays": lambda block, who: block["slighted"] == LI,
    "zhou_stays": lambda block, who: block["slighted"] == ZHOU,
    "li_goes": lambda block, who: block["slighted"] != LI,
    "zhou_goes": lambda block, who: block["slighted"] != ZHOU,
    "li_lights": lambda block, who: lit_by(block, LI),
    "zhou_lights": lambda block, who: lit_by(block, ZHOU),
    "leads": lambda block, who: block["leader"] == who,
    "behind": lambda block, who: block["leader"] not in ("", who) and block["gong"] == who,
    "erlang_free": lambda block, who: not busy(block, "zhou_erlang"),
}

# What each line of the ending page needs of the night: those that speak of the parade, the
# lantern, the bridgehead or the hall, and the others with nothing to need.
FACTS: dict[str, dict[str, str]] = {
    "cha_laoban": {
        "full": "bridge", "truth": "", "peace": "together", "bridge": "bridge",
        "apart": "no_bridge",
    },
    "gengfu": {
        "heard_home": "no_parade", "follow_kept": "behind", "heard_kept": "leads",
        "follow": "behind", "heard": "leads", "bridge": "bridge", "detour": "lane",
        "alone": "no_parade",
    },
    "li_da": {
        "word_broken": "", "slighted": "parade li_stays", "full_kept": "bridge li_goes",
        "full": "bridge li_goes", "bridge_peace": "bridge together", "bridge": "bridge",
        "detour": "lane", "apart": "no_parade",
    },
    "li_er": {
        "slighted": "parade li_stays", "full": "parade li_goes",
        "cleared_bridge": "bridge li_goes", "cleared_detour": "lane li_goes",
        "blamed": "parade li_goes", "apart": "no_parade",
    },
    "li_laotai": {
        "slighted": "parade zhou_lights li_stays", "word_broken": "",
        "full_kept": "bridge li_goes", "full": "bridge together",
        "bridge_peace": "bridge together", "bridge": "bridge li_goes", "unused": "lane li_goes",
        "detour": "lane li_goes", "lent_apart": "no_parade", "apart": "no_parade",
    },
    "li_xiaomei": {
        "peace": "together", "slighted": "parade li_stays",
        "bridge_apart": "bridge apart li_goes erlang_free", "plain": "",
    },
    "miaozhu": {"detour": "lane", "peace": "together", "plain": ""},
    "mujiang": {"bridge": "bridge", "plain": ""},
    "old_he": {
        "owned_public": "", "owned": "", "flood": "", "drunk": "", "idle": "bridge",
        "busy": "no_bridge",
    },
    "shitou": {
        "peace": "together", "slighted": "parade li_stays", "called_off": "no_parade",
        "plain": "parade li_goes",
    },
    "sishu_xiansheng": {"truth": "", "plain": ""},
    "xiao_man": {"saw": "", "truth": "", "plain": ""},
    "zhadeng_shifu": {"night": "parade", "plain": "no_parade"},
    "zhangfang": {"bridge": "bridge", "plain": "no_bridge"},
    "zhou_dalang": {
        "owned_public": "", "owned": "", "slighted": "parade zhou_stays", "cleared": "zhou_goes",
        "bridge": "bridge", "detour": "lane", "apart": "no_parade",
    },
    "zhou_erlang": {"peace": "together", "bridge_apart": "bridge apart zhou_goes", "plain": ""},
    "zhou_huoji": {"word_broken": "", "told": "", "cleared": "", "hiding": ""},
    "zhou_niangzi": {
        "peace": "together", "truth": "", "slighted": "parade zhou_stays",
        "called_off": "no_parade", "plain": "parade zhou_goes",
    },
    "zhou_zhanggui": {
        "slighted": "parade li_lights zhou_stays", "word_broken": "",
        "full_kept": "bridge together", "full": "bridge together",
        "bridge_peace": "bridge together", "bridge_alone": "bridge li_stays zhou_goes",
        "bridge": "bridge zhou_goes", "detour": "lane zhou_goes", "apart": "no_parade",
    },
    "zuzhang": {
        "full_kept": "bridge together", "full": "bridge together",
        "truth_bridge": "bridge apart", "bridge": "bridge", "detour": "lane",
        "apart": "no_parade",
    },
}  # fmt: skip

# Where a line names a second person, and what the block and the second person's own line must
# say for it: the facts of the block, and the rows the second person may have. A line that does
# not speak of the night needs nothing.
SECOND: dict[tuple[str, str], tuple[str, str, tuple[str, ...]]] = {
    ("li_laotai", "full"): ("zhou_zhanggui", "bridge together", ()),
    ("li_laotai", "bridge_peace"): ("zhou_zhanggui", "bridge together", ()),
    ("zhou_zhanggui", "full"): ("li_laotai", "bridge together", ()),
    ("zhou_zhanggui", "full_kept"): ("li_laotai", "bridge together", ()),
    ("li_xiaomei", "bridge_apart"): ("zhou_erlang", "bridge apart erlang_free", ("bridge_apart",)),
    ("zhou_niangzi", "peace"): ("li_laotai", "", ()),
    ("zhou_dalang", "owned_public"): ("zhou_zhanggui", "", ()),
    ("zhou_dalang", "owned"): ("mujiang", "", ()),
    ("zhou_huoji", "word_broken"): ("zhou_zhanggui", "", ()),
    ("zhou_huoji", "cleared"): ("li_er", "", ()),
    ("old_he", "owned"): ("zuzhang", "", ()),
}
ALSO_SECOND = {("zhou_dalang", "owned_public"): {"mujiang"}}  # a second name in one line


def holds_of(block: dict[str, Any], who: str, facts: str) -> list[str]:
    """The facts of ``facts`` that the block denies."""
    return [name for name in facts.split() if not NEEDS[name](block, who)]


def check_the_lines(night: Night, seen: set[tuple[str, str]]) -> None:
    rows = dict(night.rows)
    for person, entry in night.rows:
        seen.add((person, entry))
        if entry.startswith("given:"):
            job = entry.removeprefix("given:")
            block = night.block
            shown = {
                "light": lights(block, person),
                "lead": block["leader"] == person,
                "speak": block["speaker"] == person,
                "front": "front" in stalls_of(block, person),
                "slot": on_programme(block, person),
                "back": "back" in stalls_of(block, person),
            }
            assert shown[job], (person, job, block)
            continue
        assert holds_of(night.block, person, FACTS[person][entry]) == [], (person, entry, night)
        if (person, entry) in SECOND:
            other, facts, others_rows = SECOND[(person, entry)]
            assert holds_of(night.block, other, facts) == [], (person, entry, other, night)
            assert not others_rows or rows[other] in others_rows, (person, entry, rows[other])


def test_no_line_of_the_ending_page_says_what_the_block_denies(eve):
    seen: set[tuple[str, str]] = set()
    for _, _, night in itertools.chain(every_way(eve), every_story(eve)):
        check_the_lines(night, seen)
    entries = {(p, e["id"]) for p in PEOPLE for e in roles.entries(p, roles.EPILOGUE)}
    assert entries - seen == set(), "an entry that no case here brings about"
    own = {
        (who.removesuffix("_cleared"), f"given:{job}")
        for job, lines in TABLE["given"].items()
        if job != "any"
        for who in lines
    }
    assert own - seen == set(), "a given line that no case here brings about"
    assert {f"given:{job}" for job in JOBS} <= {entry for _, entry in seen}


def test_the_facts_table_has_every_line_of_the_page_and_nothing_else():
    entries = {(p, e["id"]) for p in PEOPLE for e in roles.entries(p, roles.EPILOGUE)}
    assert {(p, e) for p, row in FACTS.items() for e in row} == entries
    assert all(
        name in NEEDS for row in FACTS.values() for names in row.values() for name in names.split()
    )


def test_every_line_that_names_somebody_else_is_in_the_table_of_the_second_person():
    also = {"老太": "li_laotai", "掌柜": "zhou_zhanggui", "大郎": "zhou_dalang",
            "二郎": "zhou_erlang", "伙计": "zhou_huoji", "老板娘": "cha_laoban"}  # fmt: skip
    names = {lore().names[person]["zh"]: person for person in PEOPLE} | also
    found = {}
    for person in PEOPLE:
        for entry in roles.entries(person, roles.EPILOGUE):
            for line in entry.get("lines") or [entry["text"]]:
                others = {who for name, who in names.items() if name in line["zh"]} - {person}
                if others:
                    found[(person, entry["id"])] = found.get((person, entry["id"]), set()) | others
    wanted = {key: {row[0]} | ALSO_SECOND.get(key, set()) for key, row in SECOND.items()}
    assert found == wanted
    given = [
        (job, who, line["zh"])
        for job, lines in TABLE["given"].items()
        for who, line in lines.items()
    ]
    for job, who, text in given + [
        ("speak", who, row["zh"]) for who, row in TABLE["blessings"].items()
    ]:
        others = {other for name, other in names.items() if name in text}
        assert others <= {who.removesuffix("_cleared")}, (job, who, others)


# ------------------------------------------------------------------------- one person, two jobs

# Each line of ``given`` and of ``blessings``: what it says of the person beside the job, and the
# jobs that would make it false. ``any`` is the line that is said of whoever has no line of their
# own.
GIVEN_SAYS: dict[tuple[str, str], tuple[str, str]] = {
    ("light", "any"): ("a hush before the hall as the flame caught, then cheering", ""),
    ("light", "li_laotai"): ("a steady hand, and a long while under the lantern afterwards", ""),
    ("light", "zhou_zhanggui"): ("the Zhou family gave the oil and will not book it", ""),
    ("light", "li_er"): ("some whispered below and it went unheard", ""),
    ("light", "li_er_cleared"): ("those who had gossiped cheered", ""),
    ("light", "old_he"): ("went back to the ferry alone when it was over", ""),
    ("light", "zhou_dalang"): ("had not a drop of wine all day", ""),
    ("light", "xiao_man"): ("too small to reach, stood on a stool", ""),
    ("light", "shitou"): ("on tiptoe, and would not give the flame back afterwards", ""),
    ("light", "zuzhang"): ("said a younger one should do it next year", ""),
    ("light", "zhadeng_shifu"): ("the first time in thirty years of making lanterns", ""),
    ("lead", "any"): ("the whole way, and the children crowded round afterwards", ""),
    ("lead", "zuzhang"): ("walked slowly and nobody hurried the others", ""),
    ("lead", "zhadeng_shifu"): ("led their own lanterns through the town, looking back", ""),
    ("lead", "zhou_zhanggui"): ("bowed to acquaintances, and orders for timber came of it", ""),
    ("lead", "gengfu"): ("beat the gong from head to tail and drank nothing all night", ""),
    ("speak", "any"): ("spoke under the main lantern and the crowd answered", ""),
    ("speak", "sishu_xiansheng"): ("changed two words afterwards before the paper printed it", ""),
    ("speak", "old_he"): ("said four characters only", ""),
    ("speak", "zhou_huoji"): ("found the shop key still in hand after stepping down", ""),
    ("front", "any"): ("the stall was open until midnight", ""),
    ("front", "zhou_zhanggui"): ("sold wooden things, a third more than on other days", ""),
    ("front", "cha_laoban"): ("boiled a dozen kettles and knew who sold best", ""),
    ("slot", "any"): ("people asked whether the act would be back next year", ""),
    ("slot", "shitou"): ("bruised a knee turning somersaults and showed it round", ""),
    ("slot", "li_xiaomei"): ("somebody in the audience took up a line of the song", ""),
    ("slot", "zhou_erlang"): ("bowed three times and left the flute on the stage", ""),
    ("slot", "xiao_man"): ("did bird calls, and children tried them at the river the next day", ""),
    ("back", "any"): ("mostly acquaintances stopped by", ""),
    ("back", "li_er"): ("mended nine lanterns in the evening and was paid for three", ""),
    ("back", "zhou_niangzi"): ("sold out within the hour, then talked", ""),
    ("back", "zhangfang"): ("wrote couplets for two coins and noted each one", ""),
    ("back", "miaozhu"): ("sold incense, and the money went to lamp oil", ""),
    ("back", "old_he"): ("sold all the dried fish without calling out", ""),
}
BLESSINGS_SAY: dict[str, tuple[str, str]] = {
    "li_laotai": ("not one for fine words", ""),
    "li_da": ("wishes for even rain and straight bamboo", ""),
    "li_er": ("spent a month pasting lanterns, hopes the wind is low", ""),
    "shitou": ("wishes for a festival every day and no lessons", ""),
    "li_xiaomei": ("forgets the rest of the speech", ""),
    "zhou_zhanggui": ("wishes every house more coming in than going out", ""),
    "zhou_niangzi": ("tells everybody to stay and look longer", ""),
    "zhou_dalang": ("not one for talking", ""),
    "zhou_erlang": ("nervous, a first time up, and speaks of both banks", ""),
    "zhou_huoji": ("a first time on the stage", ""),
    "cha_laoban": ("the first bowl of tea at the stall is free", ""),
    "sishu_xiansheng": ("lanterns bright and words true", ""),
    "old_he": ("steady water, steady people", ""),
    "zuzhang": ("the hall's lamps are lit again, may they be next year", ""),
    "zhangfang": ("the accounts of the night will be posted in the morning", ""),
    "miaozhu": ("wishes safety to those out and those at home", ""),
    "xiao_man": ("the river has lanterns too and the fish saw them", ""),
    "gengfu": ("will call the watch as usual tonight", ""),
    "mujiang": ("wood and people both need time", ""),
    "zhadeng_shifu": ("a year's lanterns for this one night", ""),
}


def test_every_line_of_the_night_says_what_it_says_of_one_person_and_no_job_makes_it_false():
    written = {(job, who) for job, lines in TABLE["given"].items() if job != "any" for who in lines}
    written |= {(job, "any") for job in TABLE["given"]["any"]}
    assert set(GIVEN_SAYS) == written
    assert set(BLESSINGS_SAY) == set(TABLE["blessings"])
    # the line shown is that of the first job held, so it may only deny a later one
    for (job, who), (_, denies) in GIVEN_SAYS.items():
        later = JOBS[JOBS.index(job) + 1 :]
        assert not set(denies.split()) & set(later), (job, who)
    for who, (_, denies) in BLESSINGS_SAY.items():
        assert not set(denies.split()) & (set(JOBS) - {"speak"}), who


# ------------------------------------------------------------------------ the three stories

PROMISES = (
    role("li_er", LANTERN), role("zhou_zhanggui", LEAD), role("sishu_xiansheng", SPEAK),
    stall("front", "li_da"), stall("back", "old_he"), slot(2, "shitou"), slot(1, "zhou_erlang"),
)  # fmt: skip


@pytest.mark.parametrize("peace", [False, True])
def test_the_same_promises_in_the_three_stories_give_the_same_night(peace):
    flags = ("bridge_fixed", *(("reconciled",) if peace else ()))
    nights = []
    for variant in ("v_boat", "v_flood", "v_drunk"):
        h = hand(3, variant=variant)
        h.run_to(LAST_NIGHT)
        night = Eve(h.game.snapshot_json()).night(flags, PROMISES)
        given = [row for row in night.page if row["id"].startswith("given:")]
        block = {key: value for key, value in night.block.items() if key != "named"}
        nights.append((block, given))
    assert nights[0] == nights[1] == nights[2]
    assert [row["id"] for row in nights[0][1]] == [
        "given:light", "given:lead", "given:speak", "given:front", "given:slot", "given:slot",
        "given:back",
    ]  # fmt: skip


# ------------------------------------------------------------------- broken, kept and settled


def talk_to(h: Hand, person: str) -> None:
    for _ in range(200):
        beside(h.game, person)
        silence(h.game)
        if h.acks(h.send(body("talk", npc=person))) == [("applied", None)]:
            return
    raise AssertionError(f"{person} would not talk")


def test_a_promise_broken_before_the_night_is_not_in_it_and_one_made_again_is():
    h = hand(3)
    talk_to(h, "li_laotai")
    assert h.acks(h.send(body("promise", what="role", item=LANTERN, due=1))) == [("applied", None)]
    h.send(body("leave"))
    h.run_to(at(2, 12))  # the day it was promised for is over, and the promise with it
    assert h.state["player"]["pledges"][0]["state"] == "broken"
    talk_to(h, "old_he")
    assert h.acks(h.send(body("promise", what="role", item=LANTERN, due=5))) == [("applied", None)]
    h.send(body("leave"))
    h.goals["flags"]["bridge_fixed"] = 7
    h.run_to(LAST_NIGHT)
    h.send()
    (event,) = h.kinds("ending")
    block = event["festival"]
    assert block["lighter"] == ["old_he"] and block["given"] and block["slighted"] == ""
    assert ["old_he", "given:light"] in h.goals["ending"]["epilogue"]
    assert not any(
        row[0] == "li_laotai" and row[1] == "given:light" for row in h.goals["ending"]["epilogue"]
    )


def test_the_night_keeps_the_open_promises_of_what_it_shows_and_nothing_else_comes_of_it(
    eve_snapshot,
):
    h = Hand(Game.from_snapshot_json(eve_snapshot))
    h.goals["flags"]["bridge_fixed"] = 7
    promises = (
        role("li_laotai", LANTERN),
        stall("back", "li_da"),
        slot(1, "shitou"),
        wage("zuzhang", "open"),
        stall("front", "zhou_zhanggui", "broken"),
    )
    h.state["player"]["pledges"] = [pledge(i, *row) for i, row in enumerate(promises)]
    before = json.loads(json.dumps(h.state["player"]))
    out = h.send()
    assert h.kinds("ending")
    assert [p["state"] for p in h.state["player"]["pledges"]] == [
        "kept", "kept", "kept", "open", "broken",
    ]  # fmt: skip
    after = h.state["player"]
    assert after["trust"] == before["trust"] and after["deeds"] == before["deeds"]
    assert not [e for e in out["events"] if e["kind"] in ("pledge_kept", "pledge_broken")]
    assert [p["id"] for p in out["frame"]["hud"]["pledges"]] == ["k3"]  # only the wage is open


def test_with_no_way_across_the_night_keeps_nothing(eve_snapshot):
    h = Hand(Game.from_snapshot_json(eve_snapshot))
    h.state["player"]["pledges"] = [pledge(0, *role("li_laotai", LANTERN))]
    h.send()
    assert h.kinds("ending")[0]["festival"]["route"] == "none"
    assert h.state["player"]["pledges"][0]["state"] == "open"


# --------------------------------------------------------------------------- three played nights


class Giver(Bot):
    """Walks up to one person and promises them the main lantern."""

    name = "giver"

    def __init__(self, scene: dict[str, Any], person: str) -> None:
        super().__init__(scene)
        self.person = person
        self.result: tuple[str, str | None] | None = None

    def play(self):
        met = yield from self.meet(self.person)
        assert met, f"no talk with {self.person}"
        self.result = yield from self.act("promise", what="role", item=LANTERN)
        yield from self.leave()


def records_of(game: Game, action: dict[str, Any] | None) -> str:
    inputs = [] if action is None else [{"seq": game.next_seq, "kind": "player", "body": action}]
    return json.dumps(inputs)


def follow_to(recorder: Recorder, tick: int) -> None:
    """The follower of the cards, never let promise the main lantern: where it would, it promises
    a place on the programme instead."""
    named = preset("slice")
    game = recorder.game
    bot = bots.make("follower", json.loads(game.scene_json()), named["seed"], mode="tracked")
    obs = bots.Obs(json.loads(recorder.step("[]")))
    while game.tick < tick:
        action = bot.decide(obs)
        if action and action["type"] == "promise" and action.get("item") == LANTERN:
            offer = obs.offer("promise", "slot:")
            action = None if offer is None else {**action, **offer["body"]}
        obs = bots.Obs(json.loads(recorder.step(records_of(game, action))))


def to_the_ending(recorder: Recorder, giver: Giver | None) -> dict[str, Any]:
    game = recorder.game
    obs = bots.Obs(json.loads(recorder.step("[]")))
    while game.tick < LAST_NIGHT + 100:
        action = None if giver is None else giver.decide(obs)
        out = json.loads(recorder.step(records_of(game, action)))
        obs = bots.Obs(out)
        for event in out["events"]:
            if event["kind"] == "ending":
                return event
    raise AssertionError("the night did not come")


@pytest.fixture(scope="module")
def played():
    """One game played to noon of the last day, and from there the main lantern promised to
    Li Laotai, to Li Er and to nobody: the ending event and the recordings of each."""
    named = preset("slice")
    game = Game(named["seed"], "bridge", {"days": 5, "budget_cap": 0, **named["config"]})
    first = Recorder(game, NEVER)
    follow_to(first, at(5, 12))
    scene = json.loads(game.scene_json())
    eve = game.snapshot_json()
    nights = {}
    for person in (None, "li_laotai", "li_er"):
        recorder = Recorder(Game.from_snapshot_json(eve), NEVER)
        giver = None if person is None else Giver(scene, person)
        ending = to_the_ending(recorder, giver)
        assert giver is None or giver.result == ("applied", None)
        nights[person] = (ending, recorder)
    return first, nights


def page_of(ending: dict[str, Any]) -> list[tuple[str, str, str]]:
    return [(row["npc"], row["id"], row["text"]["zh"]) for row in ending["epilogue"]]


def test_the_main_lantern_given_three_ways_makes_three_different_nights(played):
    _, nights = played
    nobody, li_laotai, li_er = (nights[person][0] for person in (None, "li_laotai", "li_er"))
    assert nobody["festival"]["route"] == "bridge" and nobody["festival"]["together"]
    blocks = [night["festival"] for night in (nobody, li_laotai, li_er)]
    assert [(b["lighter"], b["given"], b["beside"]) for b in blocks] == [
        (HEADS, False, []),
        (["li_laotai"], True, ["zhou_zhanggui"]),
        (["li_er"], True, HEADS),
    ]
    # the rest of what was given is the same in the three
    assert len({json.dumps([b["stalls"], b["programme"], b["leader"]]) for b in blocks}) == 1
    pages = [page_of(night) for night in (nobody, li_laotai, li_er)]
    assert len({tuple(page) for page in pages}) == 3
    assert [row[:2] for row in pages[1] if row[1] == "given:light"] == [
        ("li_laotai", "given:light")
    ]
    assert [row[:2] for row in pages[2] if row[1] == "given:light"] == [("li_er", "given:light")]
    assert not any(row[1] == "given:light" for row in pages[0])
    assert ("li_laotai", "full") in [row[:2] for row in pages[0]]  # met on the bridge instead


def test_a_replay_of_each_of_the_three_nights_gives_the_same_hashes(played):
    first, nights = played
    for recorder in (first, *(recorder for _, recorder in nights.values())):
        replayed = rebuild(recorder.recording())  # raises where a hash differs
        assert replayed.snapshot_json() == recorder.game.snapshot_json()
