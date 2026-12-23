"""Whole games of the slice by the ordinary moves of a page (no dev actions, nothing set by hand):
the boatman and the eldest son of Zhou are brought to own up and the town hears the statement with
them there and without them; in the story of the flood everything is put to both, and neither owns
to anything. Each game is replayed from its inputs to the same state."""

from __future__ import annotations

import json
from typing import Any

import slice_driver
from bridge_helpers import state_of

from bots.base import ELDER, HALL, TEAHOUSE, Obs
from lantern_core.api import Game, preset
from lantern_core.replay import Recorder, rebuild
from lantern_core.world.bridge.data import SCRIPT

TABLE = SCRIPT["faces"]
# what the card of the telling says once somebody owned up: the boatman on the last day and before
# it, the eldest son on the last day and before it
WORDS = [
    {"zh": option["zh"], "en": option["en"]}
    for task in SCRIPT["tasks"]
    if task["id"] == "t_tell_town"
    for option in task["next"][:4]
]
FLOOD_ITEMS = [
    "e_boat_scratches",
    "e_dalang_home",
    "e_flood_debris",
    "e_gengfu_flood",
    "e_he_lamp",
]


class FacesRoute(slice_driver.Evening):
    """The first day of the slice with its clarification, and the moves that follow."""

    name = "faces-route"

    def __init__(self, scene: dict[str, Any], seed: int = 0) -> None:
        super().__init__(scene, seed)
        self.stay = self.held = self.speech = -1
        self.finished = False
        self.when: dict[str, tuple[int, int, int]] = {}  # what was done -> (day, hour, minute)
        self.answers: list[tuple[str, str, dict[str, str]]] = []  # (who, outcome, their words)
        self.owners: list[str] = []  # the ``owned`` events, by person
        self.cards: dict[str, tuple[Any, Any]] = {}  # label -> the action and next of the telling

    def _read(self, obs: Obs) -> None:
        super()._read(obs)
        self.owners += [e["npc"] for e in obs.events if e["kind"] == "owned"]

    def mark(self, label: str) -> None:
        self.when[label] = (self.o.day, self.o.hour, self.o.minute)

    def read_card(self, label: str) -> None:
        """Keep what the card of the telling says now."""
        card = next(t for t in self.o.frame["tasks"] if t["id"] == "t_tell_town")
        self.cards[label] = (card["action"], card["next"])

    # -- moves --------------------------------------------------------------------------------

    def first_day(self):
        yield from slice_driver.Evening.play(self)
        yield from self.act("speak", kind="clarify", claim="n1", basis=["n2"])

    def promise_to(self, who: str):
        assert (yield from self.meet(who)), who
        assert (yield from self.sweeten(set())), who
        yield from self.leave()

    def noted(self, before: set[str]) -> list[str]:
        return [entry["id"] for entry in self.o.notebook if entry["id"] not in before]

    def look_for(self, target: str, place: str):
        """Look, and return the notes that it wrote."""
        yield from self.goto_reach(place)
        before = {entry["id"] for entry in self.o.notebook}
        assert (yield from self.look(target)) is None, target
        return self.noted(before)

    def testimony(self, who: str):
        """Ask the person what they saw, promising a little if need be; the notes it wrote."""
        assert (yield from self.meet(who)), who
        before = {entry["id"] for entry in self.o.notebook}
        result, reason = yield from self.persuade("testify")
        assert result == "agreed", (who, result, reason)
        notes = self.noted(before)
        yield from self.leave()
        return notes

    def ask_of_the_night(self, who: str):
        assert (yield from self.meet(who)), who
        result, reason = yield from self.act("ask", topic="p_bridge")
        assert result == "applied", (who, reason)
        yield from self.leave()

    def put_to(self, who: str, *notes: str):
        assert (yield from self.meet(who)), who
        for note in notes:
            result, reason = yield from self.act("tell", entry=note, how="faithful")
            assert result == "applied", (who, note, reason)
            event = self.last_event("told")
            line = next(b["text"] for b in self.o.frame["bubbles"] if b["npc"] == who)
            self.answers.append((who, str(event["outcome"]), line))
            if event["outcome"] == "owned":
                self.mark("owned")
        yield from self.leave()

    def make_the_statement(self):
        yield None  # the cards look again at the end of the tick in which the hour turns
        yield from self.fill_the_card()
        assert self.o.frame["statement"]["can_state"], self.o.clock
        self.read_card("statement")
        self.mark("statement")
        yield from self.act("speak", kind="statement")

    # -- the game -----------------------------------------------------------------------------

    def play(self):
        yield from self.first_day()
        yield from self.story()
        self.finished = True
        while True:
            yield None

    def story(self):
        raise NotImplementedError


class BoatOwns(FacesRoute):
    """The shortest way for the boatman: the scratches of the second day, and the ledger of the
    fourth morning, which the accountant opens to a manager who has kept promises to them."""

    def story(self):
        yield from self.await_day()
        yield from self.wait_until(2, 8, 0)
        yield from self.promise_to("old_he")
        scratches = yield from self.look_for("t_he_boat", "p_ferry")
        yield from self.promise_to("zhangfang")
        yield from self.await_day()
        yield from self.wait_until(3, 9, 0)
        yield from self.promise_to("zhangfang")
        yield from self.await_day()
        yield from self.wait_until(4, 9, 0)
        ledger = yield from self.look_for("t_repair_ledger", "p_accountant_home")
        yield from self.put_to("old_he", ledger[0], scratches[0])
        yield from self.then()

    def then(self):
        return
        yield


class BoatBeforeSix(BoatOwns):
    """The statement at the teahouse before the boatman has come."""

    def then(self):
        yield from self.wait_until(4, 17, 30)
        yield from self.goto(TEAHOUSE)
        yield from self.wait_until(4, 17, 45)
        yield from self.make_the_statement()


class BoatAfterSix(BoatOwns):
    """The statement at the teahouse with the boatman there: they leave home at six and are at the
    teahouse by twenty to seven."""

    def then(self):
        yield from self.wait_until(4, 17, 30)
        yield from self.fill_the_card()
        self.read_card("before six")
        yield from self.goto(TEAHOUSE)
        yield from self.wait_until(4, 18, 45)
        yield from self.make_the_statement()


class BoatAtTheHall(BoatOwns):
    """The last day: the elder is asked to call the clan, and the statement is at the hall."""

    def then(self):
        yield from self.await_day()
        yield from self.wait_until(5, 9, 0)
        yield from self.fill_the_card()
        self.read_card("morning")
        assert (yield from self.meet(ELDER))
        result, reason = yield from self.persuade("convene")
        assert result == "agreed", reason
        self.invited = list(self.last_event("convened")["invited"])
        yield from self.leave()
        self.read_card("called")
        yield from self.goto(HALL)
        yield from self.wait_until(5, 11, 0)
        yield from self.make_the_statement()


class DalangOwns(FacesRoute):
    """The shortest way for the eldest son: ask them about the night at any time, take what the
    watchman saw on the fourth afternoon, and tell them."""

    puts = True

    def story(self):
        yield from self.await_day()
        yield from self.wait_until(2, 9, 0)
        yield from self.ask_of_the_night("zhou_dalang")
        yield from self.look_for("t_rail", "p_bridge")
        yield from self.await_day()
        yield from self.wait_until(4, 15, 0)
        seen = yield from self.testimony("gengfu")
        if self.puts:
            yield from self.put_to("zhou_dalang", seen[0])
        yield from self.wait_until(4, 17, 15)
        yield from self.goto(TEAHOUSE)
        yield from self.wait_until(4, 17, 30)
        yield from self.make_the_statement()


class DalangNotTold(DalangOwns):
    """The same evidence in hand and none of it put to them: they are not at the teahouse."""

    puts = False


class DalangOnTheLastDay(FacesRoute):
    """Without the account: the shoeprint of the second day and what the watchman saw, both put to
    them, and the statement on the last day before six."""

    def story(self):
        yield from self.await_day()
        yield from self.wait_until(2, 9, 0)
        shoeprint = yield from self.look_for("t_rail", "p_bridge")
        yield from self.await_day()
        yield from self.wait_until(4, 15, 0)
        seen = yield from self.testimony("gengfu")
        yield from self.put_to("zhou_dalang", seen[0], shoeprint[0])
        yield from self.await_day()
        yield from self.wait_until(5, 16, 30)
        yield from self.fill_the_card()
        self.read_card("afternoon")
        yield from self.goto(TEAHOUSE)
        yield from self.wait_until(5, 17, 30)
        yield from self.make_the_statement()


class EverythingShown(FacesRoute):
    """The story of the flood: everything that bears on either of them is found, and put to both."""

    def story(self):
        yield from self.await_day()
        yield from self.wait_until(2, 8, 0)
        yield from self.promise_to("old_he")
        scratches = yield from self.look_for("t_he_boat", "p_ferry")
        yield from self.promise_to("zhou_zhanggui")
        yield from self.await_day()
        yield from self.wait_until(3, 8, 30)
        yield from self.promise_to("zhou_zhanggui")
        water = yield from self.look_for("p_under_bridge", "p_under_bridge")
        yield from self.await_day()
        yield from self.wait_until(4, 8, 0)
        yield from self.promise_to("zhou_zhanggui")
        home = yield from self.testimony("zhou_huoji")
        yield from self.wait_until(4, 9, 0)
        yield from self.promise_to("miaozhu")
        lamp = yield from self.testimony("miaozhu")
        yield from self.wait_until(4, 15, 0)
        seen = yield from self.testimony("gengfu")
        notes = [scratches[0], water[0], seen[0], lamp[0], home[0]]
        for who in ("old_he", "zhou_dalang"):
            yield from self.put_to(who, *notes)
        yield from self.wait_until(4, 17, 30)
        yield from self.goto(TEAHOUSE)
        yield from self.wait_until(4, 18, 30)
        yield from self.make_the_statement()


def play(route: type[FacesRoute], variant: str) -> tuple[Game, FacesRoute, dict[str, Any]]:
    """Play the route in the story ``variant`` and check that the recording of its inputs gives
    the same game again. The game, the route, and the ``stated`` event of the statement."""
    started = preset("slice", variant=variant)
    game = Game(started["seed"], started["scenario"], started["config"])
    recorder = Recorder(game)
    bot = route(json.loads(game.scene_json()), started["seed"])
    obs = Obs(json.loads(recorder.step("[]")))
    while game.tick < 5 * 2070 and not bot.finished:
        action = bot.decide(obs)
        records = (
            [] if action is None else [{"seq": game.next_seq, "kind": "player", "body": action}]
        )
        obs = Obs(json.loads(recorder.step(json.dumps(records))))
    assert bot.finished, (obs.day, obs.hour, obs.minute, bot.rejections)
    again = rebuild(json.loads(json.dumps(recorder.recording())))  # checks every hash on the way
    assert again.hash() == game.hash() and again.snapshot_json() == game.snapshot_json()
    assert len(bot.stated) == 1, bot.rejections
    return game, bot, bot.stated[0]


def row_of(stated: dict[str, Any], person: str) -> dict[str, Any] | None:
    return next((row for row in stated["audience"] if row["npc"] == person), None)


def stands_up(stated: dict[str, Any], person: str) -> None:
    """The person owns to it before them all."""
    assert stated["owned"] == person and stated["told"]
    row = row_of(stated, person)
    assert row is not None and row["after"] == "for"
    assert row["reason"] == {key: TABLE[person]["stand"][key] for key in ("zh", "en")}


def test_the_boatman_owns_up_on_the_fourth_morning_and_is_not_at_the_teahouse_before_six():
    game, bot, stated = play(BoatBeforeSix, "v_boat")
    assert bot.owners == ["old_he"]
    assert [(who, outcome) for who, outcome, _ in bot.answers] == [
        ("old_he", "faced"),
        ("old_he", "owned"),
    ]
    day, hour, _ = bot.when["owned"]
    assert (day, hour) == (4, 10), bot.when
    assert bot.when["statement"][:2] == (4, 17)
    assert stated["venue"] == TEAHOUSE and row_of(stated, "old_he") is None
    assert stated["owned"] is None and stated["told"]


def test_after_six_the_boatman_is_at_the_teahouse_and_stands_up():
    _, bot, stated = play(BoatAfterSix, "v_boat")
    assert bot.when["statement"][:2] == (4, 18)
    stands_up(stated, "old_he")
    assert stated["accepted"] == stated["named"]
    action, _ = bot.cards["before six"]
    assert action != {"verb": "move", "place": TEAHOUSE}
    assert bot.cards["statement"] == ({"verb": "speak", "kind": "statement"}, WORDS[1])


def test_on_the_last_day_the_boatman_is_called_to_the_hall_and_stands_up():
    _, bot, stated = play(BoatAtTheHall, "v_boat")
    assert "old_he" in bot.invited and "zhou_dalang" not in bot.invited
    assert bot.when["statement"][:2] == (5, 11) and stated["venue"] == HALL
    stands_up(stated, "old_he")
    convene = {"verb": "entrust", "npc": ELDER, "request": "convene"}
    assert bot.cards["morning"] == (convene, WORDS[0])
    assert bot.cards["called"] == ({"verb": "move", "place": HALL}, WORDS[0])
    assert bot.cards["statement"] == ({"verb": "speak", "kind": "statement"}, WORDS[0])


def test_the_eldest_son_owns_up_on_the_fourth_afternoon_and_is_at_the_teahouse_that_evening():
    _, bot, stated = play(DalangOwns, "v_drunk")
    assert bot.owners == ["zhou_dalang"]
    assert [outcome for _, outcome, _ in bot.answers] == ["owned"]
    day, hour, _ = bot.when["owned"]
    assert (day, hour) == (4, 15), bot.when
    assert stated["venue"] == TEAHOUSE
    stands_up(stated, "zhou_dalang")
    _, other, without = play(DalangNotTold, "v_drunk")
    assert other.owners == [] and without["owned"] is None
    assert row_of(without, "zhou_dalang") is None
    assert without["accepted"] * without["named"] < stated["accepted"] * stated["named"]


def test_without_the_account_the_shoeprint_and_the_watchman_bring_them_to_own_up_too():
    _, bot, stated = play(DalangOnTheLastDay, "v_drunk")
    assert [outcome for _, outcome, _ in bot.answers] == ["faced", "owned"]
    assert bot.when["owned"][:2] == (4, 15) and bot.when["statement"][:2] == (5, 17)
    stands_up(stated, "zhou_dalang")
    assert bot.cards["afternoon"] == ({"verb": "move", "place": TEAHOUSE}, WORDS[2])
    assert bot.cards["statement"] == ({"verb": "speak", "kind": "statement"}, WORDS[2])


def test_in_the_story_of_the_flood_everything_is_shown_and_nobody_owns_up():
    game, bot, stated = play(EverythingShown, "v_flood")
    assert sorted(bot.evidence) == FLOOD_ITEMS
    assert bot.owners == []
    outcomes = {(who, outcome) for who, outcome, _ in bot.answers}
    assert ("old_he", "cleared") in outcomes and ("zhou_dalang", "cleared") in outcomes
    assert not any(outcome == "owned" for _, outcome, _ in bot.answers)
    mine = state_of(game)["player"]["faces"]
    assert not any("owned" in state for state in mine.values())
    assert stated["owned"] is None and stated["told"]
