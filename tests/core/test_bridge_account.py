"""The matter between the families (``world/bridge/account.py``): whole games by the ordinary moves
of a page (no dev actions, nothing set by hand), one for each way the clan book comes to be put
right, each in the three stories with the same words and the same numbers and replayed from its
inputs to the same state; and, on cases set up by hand, what its notes are and are not."""

from __future__ import annotations

import functools
import json
from typing import Any

import pytest
from bridge_helpers import CLEAR, at, player, run_to, state_of
from dealings_helpers import talking
from player_helpers import acks, act, beside, events, me, seed_of, silence

from bots.base import TEAHOUSE, Bot, Obs
from lantern_core.api import Game
from lantern_core.replay import Recorder, rebuild
from lantern_core.world.bridge import bonds, goals, goals_call, judge, notebook
from lantern_core.world.bridge.data import SCRIPT
from lantern_core.world.bridge.lore import lore

TABLE = SCRIPT["account"]
STEPS = TABLE["steps"]
SCENE = TABLE["scene"]
WHO = TABLE["who"]
GRANNY, ELDER, ACCOUNTANT, SHOPKEEPER, HUB, WRITER = (
    WHO[role] for role in ("granny", "elder", "accountant", "shopkeeper", "hub", "writer")
)
NOTE = {key: TABLE["notes"][key] for key in ("told_by_granny", "clan_book", "town_accounts")}
PROPS = [row["prop"] for row in NOTE.values()] + [SCENE["prop"]]
AFTER = TABLE["after"]
TOPIC = TABLE["topic"]["id"]
CARD = "t_old_account"
STORIES = ("v_boat", "v_flood", "v_drunk")
TRUSTED = (GRANNY, SHOPKEEPER, ELDER)


# ---------------------------------------------------------------------------- the manager


class Manager(Bot):
    """A manager who goes about the matter in the way it is given."""

    name = "account"

    def __init__(self, scene: dict[str, Any], seed: int, way) -> None:
        super().__init__(scene, seed)
        self.way = way
        self.finished = False
        self.mended: list[dict[str, Any]] = []  # the ``book_mended`` events
        self.meals: list[list[dict[str, str]]] = []  # the lines of the ``feast`` events
        self.said: list[tuple[str, str]] = []  # what the people said to the manager's acts

    def _read(self, obs: Obs) -> None:
        super()._read(obs)
        self.mended += obs.events_of("book_mended")
        self.meals += [event["lines"] for event in obs.events_of("feast")]

    def play(self):
        yield from self.way(self)
        self.finished = True
        while True:
            yield None

    # -- moves --------------------------------------------------------------------------------

    def heard(self, who: str) -> str:
        (words,) = [b["text"] for b in self.o.frame["bubbles"] if b["npc"] == who]
        return words["zh"]

    def say(self, who: str, verb: str, **fields: Any):
        """Walk up to ``who``, do one act and leave: what they said back."""
        assert (yield from self.meet(who)), who
        result, reason = yield from self.act(verb, **fields)
        assert result == "applied", (who, verb, fields, reason)
        words = self.heard(who)
        self.said.append((who, words))
        yield from self.leave()
        return words

    def ask(self, who: str, topic: str = TOPIC):
        return (yield from self.say(who, "ask", topic=topic))

    def tell(self, who: str, key: str):
        (entry,) = [n["id"] for n in self.o.notebook if n["text"]["zh"] == NOTE[key]["zh"]]
        return (yield from self.say(who, "tell", entry=entry, how="faithful"))

    def greeting(self, who: str):
        """What ``who`` says as a talk opens."""
        assert (yield from self.meet(who)), who
        words = self.heard(who)
        yield from self.leave()
        return words

    def meal(self):
        yield from self.goto(TEAHOUSE)
        result, reason = yield from self.act("speak", kind="meal")
        assert result == "applied", reason

    def until_mended(self, day: int, hour: int):
        yield from self.wait_until(day, hour)
        assert self.mended, self.o.clock

    # -- what is on show ----------------------------------------------------------------------

    def card(self) -> dict[str, Any] | None:
        return next((t for t in self.o.frame["tasks"] if t["id"] == CARD), None)

    def shows(self, next_zh: str, action: dict[str, str] | None, window: int | None = None):
        card = self.card()
        assert card is not None and card["state"] == "open", card
        shown = card["action"]
        if shown is not None and shown["verb"] == "tell":  # the note, whatever its number
            shown = {key: value for key, value in shown.items() if key != "item"}
        assert (card["next"]["zh"], shown) == (next_zh, action), (self.o.clock, card)
        day = None if card["window"] is None else card["window"]["day"]
        assert window is None or day == window, (self.o.clock, card["window"])
        assert self.o.frame["tracked"] != CARD, self.o.frame["tracked"]

    def noted(self, zh: str) -> list[dict[str, Any]]:
        return [n for n in self.o.notebook if n["text"]["zh"] == zh]


def card_next(number: int) -> str:
    return next(t for t in SCRIPT["tasks"] if t["id"] == CARD)["next"][number]["zh"]


WATCH, TELL_ELDER, ASK_ACCOUNTANT, WAIT_BOOKS, ASK_ELDER, ASK_GRANNY = map(card_next, range(6))
TELL = {"verb": "tell", "npc": ELDER}
WALK = {"verb": "move", "place": SCENE["place"]}


def asks(who: str) -> dict[str, str]:
    return {"verb": "ask", "npc": who, "item": TOPIC}


# ---------------------------------------------------------------------------- the ways


def gather(m: Manager):
    """What Granny Li tells on the second morning, and the accounts on the fourth."""
    yield from m.wait_until(2, 9, 30)
    yield from m.ask(GRANNY)
    yield from m.wait_until(4, 10, 0)
    yield from m.ask(ACCOUNTANT)


def all_steps(m: Manager):
    """Every step in its order, the manager at the scene, and a meal after it."""
    yield from m.wait_until(1, 10, 0)
    assert m.card() is None
    assert (yield from m.ask(GRANNY)) == STEPS["granny_early"]["zh"]
    assert not m.noted(NOTE["told_by_granny"]["zh"])
    yield from m.wait_until(2, 9, 30)
    assert (yield from m.ask(GRANNY, "fam_zhou")) == STEPS["granny"]["zh"]
    m.shows(ASK_ELDER, asks(ELDER))
    assert (yield from m.ask(GRANNY)) == STEPS["granny_again"]["zh"]
    assert (yield from m.ask(ELDER)) == STEPS["elder_book"]["zh"]
    m.shows(WAIT_BOOKS, None)
    assert (yield from m.ask(ELDER, NOTE["told_by_granny"]["prop"])) == STEPS["elder_book"]["zh"]
    assert len(m.noted(NOTE["clan_book"]["zh"])) == 1
    early = yield from m.ask(ACCOUNTANT)
    assert not m.noted(NOTE["town_accounts"]["zh"]), early
    assert (yield from m.tell(SHOPKEEPER, "told_by_granny")) == STEPS["shopkeeper_heard"]["zh"]
    assert (yield from m.tell(SHOPKEEPER, "clan_book")) == STEPS["shopkeeper"]["zh"]
    assert (yield from m.tell(SHOPKEEPER, "clan_book")) == STEPS["shopkeeper"]["zh"]
    yield from m.wait_until(4, 6, 30)
    m.shows(ASK_ACCOUNTANT, asks(ACCOUNTANT))
    yield from m.wait_until(4, 10, 0)
    assert (yield from m.ask(ACCOUNTANT)) == STEPS["accountant"]["zh"]
    m.shows(TELL_ELDER, TELL)
    assert (yield from m.tell(ELDER, "town_accounts")) == STEPS["elder_yes"]["zh"]
    m.shows(WATCH, None, window=4)
    yield from m.wait_until(4, 16, 45)
    m.shows(WATCH, WALK, window=4)
    yield from m.goto(TEAHOUSE)
    yield from m.until_mended(4, 18)
    assert (m.card()["state"], m.card()["action"]) == ("done", None)
    yield from m.meal()
    first = yield from m.greeting(GRANNY)
    assert first == AFTER[GRANNY]["zh"]
    assert (yield from m.greeting(GRANNY)) != first
    assert (yield from m.ask(GRANNY)) == AFTER[GRANNY]["zh"]
    yield from m.wait_until(5, 9, 0)


def elder_skipped(m: Manager):
    """A meal on the third evening, then the accounts to the elder without the clan book."""
    yield from m.wait_until(2, 9, 30)
    yield from m.ask(GRANNY)
    yield from m.wait_until(3, 18, 0)
    yield from m.meal()
    yield from m.wait_until(4, 10, 0)
    yield from m.ask(ACCOUNTANT)
    m.shows(TELL_ELDER, TELL)
    assert (yield from m.tell(ELDER, "town_accounts")) == STEPS["elder_yes"]["zh"]
    assert not m.noted(NOTE["clan_book"]["zh"])
    yield from m.goto(TEAHOUSE)
    yield from m.until_mended(4, 18)


def told_in_the_evening(m: Manager):
    """The elder is told after seven on the fourth day: the scene is the next evening."""
    yield from gather(m)
    yield from m.wait_until(4, 19, 5)
    assert (yield from m.tell(ELDER, "town_accounts")) == STEPS["elder_yes_tomorrow"]["zh"]
    m.shows(WATCH, None, window=5)
    yield from m.wait_until(5, 16, 45)
    assert not m.mended
    m.shows(WATCH, WALK, window=5)
    yield from m.goto(TEAHOUSE)
    yield from m.until_mended(5, 18)


def told_at_the_teahouse(m: Manager):
    """The elder is told at the teahouse while all three are there."""
    yield from gather(m)
    yield from m.wait_until(4, 18, 0)
    yield from m.goto(TEAHOUSE)
    assert (yield from m.tell(ELDER, "town_accounts")) == STEPS["elder_yes_now"]["zh"]
    yield from m.wait(2)
    assert m.mended and m.o.day == 4 and m.o.hour == 18, m.o.clock


def told_too_late(m: Manager):
    """The elder is told after seven on the last day: the book is put right without a scene."""
    yield from m.wait_until(2, 9, 30)
    yield from m.ask(GRANNY)
    yield from m.wait_until(5, 10, 0)
    yield from m.ask(ACCOUNTANT)
    yield from m.wait_until(5, 19, 5)
    assert (yield from m.tell(ELDER, "town_accounts")) == STEPS["elder_yes_late"]["zh"]
    assert m.mended and not m.noted(SCENE["missed"]["zh"])
    assert (yield from m.greeting(GRANNY)) == AFTER[GRANNY]["zh"]


def absent_then_the_teahouse(m: Manager):
    """The manager is away from the scene and hears of it from the keeper of the teahouse."""
    yield from gather(m)
    yield from m.tell(ELDER, "town_accounts")
    yield from m.goto("p_ferry")
    yield from m.until_mended(4, 18)
    assert not m.noted(SCENE["missed"]["zh"])
    yield from m.greeting(HUB)
    assert len(m.noted(SCENE["missed"]["zh"])) == 1


def absent_then_the_paper(m: Manager):
    """The manager is away from the scene and reads of it in the paper of the morning."""
    yield from gather(m)
    yield from m.tell(ELDER, "town_accounts")
    yield from m.goto("p_ferry")
    yield from m.until_mended(4, 18)
    assert not m.noted(SCENE["missed"]["zh"])
    yield from m.wait_until(5, 9, 0)
    assert len(m.noted(SCENE["missed"]["zh"])) == 1


WAYS = {
    "all_steps": all_steps,
    "elder_skipped": elder_skipped,
    "told_in_the_evening": told_in_the_evening,
    "told_at_the_teahouse": told_at_the_teahouse,
    "told_too_late": told_too_late,
    "absent_then_the_teahouse": absent_then_the_teahouse,
    "absent_then_the_paper": absent_then_the_paper,
}


# ---------------------------------------------------------------------------- a game


def numbers(game: Game) -> tuple[list[int], list[int]]:
    """Trust in the manager of the three of the scene, and what each head holds against the
    other."""
    state = state_of(game)
    first, second = goals_call.HEADS
    held = [
        bonds.value(state["social"], lore(), a, b, bonds.GRUDGE)
        for a, b in ((first, second), (second, first))
    ]
    return [state["player"]["trust"][lore().index[who]] for who in TRUSTED], held


@functools.cache
def played(way: str, story: str) -> dict[str, Any]:
    """Play one way in one story, and what came of it."""
    game = Game(seed_of(story), "bridge", dict(CLEAR))
    recorder = Recorder(game)
    bot = Manager(json.loads(game.scene_json()), seed_of(story), WAYS[way])
    out = json.loads(recorder.step("[]"))
    moved, papers = [], []
    while not bot.finished:
        action = bot.decide(Obs(out))
        records = [] if action is None else [player(game.next_seq, action)]
        before = numbers(game)
        out = json.loads(recorder.step(json.dumps(records)))
        if any(event["kind"] == "book_mended" for event in out["events"]):
            after = numbers(game)
            moved = [
                [b - a for a, b in zip(x, y, strict=True)]
                for x, y in zip(before, after, strict=True)
            ]
        for key in ("gazette", "night"):
            found = out["frame"][key]
            if found is not None:
                items = [found["head"], *found["news"]] if key == "gazette" else [found["changed"]]
                papers += [(key, i["text"]["zh"]) for i in items if i["kind"] == "book_mended"]
        assert game.tick < at(6, 6), way
    bot._read(Obs(out))
    return {
        "game": game,
        "recording": recorder.recording(),
        "bot": bot,
        "moved": moved,
        "papers": papers,
        "final": json.loads(json.dumps(state_of(game))),
    }


def told_of(found: dict[str, Any]) -> list[dict[str, Any]]:
    keys = ("venue", "lines", "seen")
    return [{key: event[key] for key in keys} for event in found["bot"].mended]


@pytest.mark.parametrize("way", sorted(WAYS))
def test_each_way_to_the_book_is_the_same_in_every_story_and_replays(way):
    found = {story: played(way, story) for story in STORIES}
    first = found[STORIES[0]]
    for story, game in found.items():
        assert game["bot"].said == first["bot"].said, (way, story)
        assert told_of(game) == told_of(first), (way, story)
        assert game["bot"].meals == first["bot"].meals, (way, story)
        assert game["moved"] == first["moved"], (way, story)
        assert game["papers"] == first["papers"], (way, story)
        rebuilt = rebuild(game["recording"])
        assert rebuilt.hash() == game["game"].hash(), (way, story)
    # once, with the trust and the grudge of the table
    assert len(first["bot"].mended) == 1, way
    trust = [SCENE["trust"][who] for who in TRUSTED]
    grudge = [-SCENE["grudge"][head] for head in goals_call.HEADS]
    assert first["moved"] == [trust, grudge], way


def test_the_scene_is_said_and_shown_as_the_table_has_it():
    game = played("all_steps", "v_boat")
    (event,) = game["bot"].mended
    assert (event["venue"], event["seen"]) == (SCENE["place"], True)
    assert event["named"] >= 3
    rows = [(ELDER, "elder"), (GRANNY, "granny"), (SHOPKEEPER, "shopkeeper")]
    assert event["lines"] == [
        {"npc": who, "zh": SCENE[role]["zh"], "en": SCENE[role]["en"]} for who, role in rows
    ]
    state = game["final"]["player"]
    assert state["public"]["book"]["scene"] is True
    assert [e["prop"] for e in state["notebook"]].count(SCENE["prop"]) == 1
    assert ("night", SCENE["paper"]["zh"]) in game["papers"]
    assert ("gazette", SCENE["paper"]["zh"]) in game["papers"]


def test_the_meal_says_the_lines_of_what_the_book_is():
    plain = [{"npc": r["npc"], "zh": r["zh"], "en": r["en"]} for r in TABLE["table"]["plain"]]
    mended = [{"npc": r["npc"], "zh": r["zh"], "en": r["en"]} for r in TABLE["table"]["mended"]]
    assert played("elder_skipped", "v_boat")["bot"].meals == [plain]
    assert played("all_steps", "v_boat")["bot"].meals == [mended]


def test_without_a_scene_the_book_is_put_right_at_once():
    game = played("told_too_late", "v_boat")
    assert told_of(game) == [{"venue": None, "lines": [], "seen": False}]
    assert game["bot"].mended[0]["named"] == 0
    assert game["final"]["player"]["public"]["book"]["scene"] is False
    assert "missed" not in game["final"]["player"]["matter"]


@pytest.mark.parametrize("way", ["absent_then_the_teahouse", "absent_then_the_paper"])
def test_a_manager_who_was_away_hears_of_it_once(way):
    game = played(way, "v_boat")
    assert told_of(game)[0]["seen"] is False
    (entry,) = [e for e in game["final"]["player"]["notebook"] if e["prop"] == SCENE["prop"]]
    belief = notebook.belief_of(entry)
    teller = HUB if way == "absent_then_the_teahouse" else WRITER
    assert (belief.source, belief.teller) == ("heard", teller)


def carried(state: dict[str, Any]) -> list[str]:
    """Where a note of the matter is held or passed on by anybody but the manager: the sections of
    the state that name one. The record of what was said has the manager's own tellings."""
    found = []
    for name, section in state.items():
        if name == "player":
            continue
        if name == "social":
            found += [
                f"claim {claim_id}"
                for claim_id, row in section["claims"].items()
                if not row.startswith("player|") and any(prop in row for prop in PROPS)
            ]
            section = {key: value for key, value in section.items() if key != "claims"}
        if any(prop in json.dumps(section, ensure_ascii=False) for prop in PROPS):
            found.append(name)
    return found


def test_the_notes_are_the_managers_alone():
    for way in ("all_steps", "absent_then_the_paper"):
        state = played(way, "v_boat")["final"]
        assert carried(state) == [], way
        assert not [item for item in state["player"]["evidence"] if item in PROPS]
        assert not any(prop in json.dumps(state["player"]["public"]) for prop in PROPS)


# ---------------------------------------------------------------------------- set up by hand


def holding(who: str, *keys: str, day: int = 2, hour: int = 10):
    """The manager in a talk with ``who``, with the notes of ``keys`` in the notebook."""
    game = talking(who, seed=seed_of("v_boat"), day=day, hour=hour)
    for key in keys:
        notebook.add_seen(me(game), NOTE[key]["prop"], game.tick)
    return game


def test_the_shopkeeper_who_says_what_he_left_unsaid_trusts_the_manager_more_once():
    game = holding(SHOPKEEPER, "told_by_granny", "clan_book")
    said = {e["prop"]: e["id"] for e in me(game)["notebook"]}
    trust = []
    for key in ("told_by_granny", "clan_book", "clan_book"):
        before = me(game)["trust"][lore().index[SHOPKEEPER]]
        act(game, "tell", entry=said[NOTE[key]["prop"]], how="faithful")
        trust.append(me(game)["trust"][lore().index[SHOPKEEPER]] - before)
    assert trust == [0, TABLE["shopkeeper_trust"], 0]


@pytest.mark.parametrize("who", ["zhou_huoji", "li_xiaomei", "mujiang"])
def test_a_note_told_to_others_is_taken_in_and_goes_no_further(who):
    game = holding(who, "clan_book")
    (entry,) = [e["id"] for e in me(game)["notebook"] if e["prop"] == NOTE["clan_book"]["prop"]]
    out = act(game, "tell", entry=entry, how="faithful")
    (told,) = events(out, "told")
    assert told["outcome"] == "took"
    quarrel = SCRIPT["about"]["quarrel"]
    (words,) = [b["text"] for b in out["frame"]["bubbles"] if b["npc"] == who]
    if who in quarrel:
        assert words == {
            lang: SCRIPT["about"]["lines"][who][quarrel[who]][lang] for lang in ("zh", "en")
        }
    assert carried(state_of(game)) == []


def test_two_notes_judge_as_two_that_have_nothing_to_do_with_each_other():
    game = holding(ELDER, "told_by_granny", "clan_book")
    first, second = [e["id"] for e in me(game)["notebook"] if e["prop"] in PROPS]
    for relation in judge.RELATIONS:
        for a, b in ((first, second), (second, first)):
            out = act(game, "judge", a=a, b=b, relation=relation)
            assert acks(out) == [("rejected", "not_shown")], (relation, a, b)


def test_the_statement_card_is_as_it_was_with_the_notes_held():
    game = talking(ELDER, seed=seed_of("v_boat"), day=4, hour=10)
    act(game, "leave")
    before = json.loads(game.step("[]"))["frame"]["statement"]
    for key in NOTE:
        notebook.add_seen(me(game), NOTE[key]["prop"], game.tick)
    after = json.loads(game.step("[]"))["frame"]["statement"]
    assert before == after


def test_a_meal_that_makes_the_peace_says_so_in_the_same_tick():
    game = talking(ELDER, seed=seed_of("v_boat"), day=3, hour=9)
    act(game, "leave")
    run_to(game, at(3, 18))
    silence(game)
    heads = goals_call.HEADS
    for head in heads:
        other = heads[1] if head == heads[0] else heads[0]
        social = state_of(game)["social"]
        held = bonds.value(social, lore(), head, other, bonds.GRUDGE)
        while held > 40:
            bonds.nudge(social, lore(), head, other, bonds.GRUDGE, -min(bonds.MAX_STEP, held - 40))
            held = bonds.value(social, lore(), head, other, bonds.GRUDGE)
    beside(game, heads[0])
    out = act(game, "speak", kind="meal")
    assert acks(out) == [("applied", None)], acks(out)
    order = [e.get("flag", e["kind"]) for e in out["events"]]
    assert order.index("reconciled") < order.index("feast") < order.index("action_ack"), order
    assert goals.flag_up(state_of(game), "reconciled")


def test_the_greeting_of_the_book_is_said_once_and_then_the_list_is_as_it_was():
    def greetings(put_right: bool) -> list[str]:
        game = talking(GRANNY, seed=seed_of("v_boat"), day=2, hour=16)
        act(game, "leave")
        if put_right:
            me(game)["public"]["book"] = {
                "tick": game.tick,
                "venue": SCENE["place"],
                "there": [GRANNY],
                "scene": True,
            }
        said = []
        for turn in range(3):
            if turn == 2:  # saved and loaded in between
                game = Game.from_snapshot_json(game.snapshot_json())
            beside(game, GRANNY)
            silence(game)
            out = act(game, "talk", npc=GRANNY)
            said += [b["text"]["zh"] for b in out["frame"]["bubbles"] if b["npc"] == GRANNY]
            act(game, "leave")
        return said

    before, after = greetings(False), greetings(True)
    assert after[0] == AFTER[GRANNY]["zh"] != before[0]
    assert after[1:] == before[1:]


def test_the_manager_is_sent_to_the_hub_about_a_topic_once_a_day():
    game = talking("li_da", seed=seed_of("v_boat"), day=1, hour=12, minute=30)

    def sent(who: str) -> str | None:
        if who != "li_da":
            act(game, "leave")
            beside(game, who)
            silence(game)
            assert acks(act(game, "talk", npc=who)) == [("applied", None)], who
        (asked,) = events(act(game, "ask", topic="li_xiaomei"), "asked")
        assert asked["answer"] == "ignorant", (who, asked)
        return asked.get("pointer")

    assert sent("li_da") == HUB
    assert sent("mujiang") is None
