"""What people say of each other (``account.about``, the table ``about`` of the script): that
whether a line comes gives no story away, in games where nobody does anything, the three stories
side by side; and, on cases set up by hand, when a line comes and what it leaves behind."""

from __future__ import annotations

import json
import pickle
from itertools import combinations
from types import SimpleNamespace
from typing import Any

import pytest
from bridge_helpers import CLEAR, at, bridge, player, run_to, state_of, world_of
from dealings_helpers import believe, talking
from player_helpers import act, add_telling, beside, events, me, seed_of, silence

from bots.base import Bot, Obs
from lantern_core.api import Game
from lantern_core.cognition.beliefs import Claim
from lantern_core.replay import Recorder, rebuild
from lantern_core.world.bridge import account, answers, clock, replies
from lantern_core.world.bridge import player as manager
from lantern_core.world.bridge.data import SCRIPT
from lantern_core.world.bridge.lore import PLAYER, lore

ABOUT = SCRIPT["about"]
LINES = ABOUT["lines"]
FIRST = {(asked, subject) for asked, subjects in ABOUT["first"].items() for subject in subjects}
STORIES = ("v_boat", "v_flood", "v_drunk")
HOURS = (9, 14, 20)


def line_of(asked: str, subject: str, table: str = "lines") -> str:
    return ABOUT[table][asked][subject]["zh"]


# ---------------------------------------------------------------------------- no story given away


class Town:
    """The town as it stands at one moment. A question is put to it with a copy of the manager's
    section, so that asking changes nothing."""

    def __init__(self, game: Game) -> None:
        self.state, self.tick, self.world = state_of(game), game.tick, world_of(game)
        self.blank = pickle.dumps(self.state["player"])

    def thrice(self, who: str, topic: str) -> list[tuple[str, str, str]]:
        """What ``who`` answers to a first, a second and a third question of ``topic``."""
        section = pickle.loads(self.blank)
        return [self._ask(section, who, topic) for _ in range(3)]

    def _ask(self, section: dict[str, Any], who: str, topic: str) -> tuple[str, str, str]:
        """``(kind, words, path)`` of one answer: a kind is ``line``, ``claim``, ``evade``,
        ``point_heard``, ``point_hub``, ``unknown`` or ``step`` (of the matter)."""
        section["talk"] = {
            "npc": who, "start": self.tick, "until": self.tick + 900, "hold": [0, 0], "tier": 1,
        }  # fmt: skip
        out: list[tuple[str, dict[str, Any]]] = []

        def keep(kind: str, **fields: Any) -> None:
            out.append((kind, fields))

        sim = SimpleNamespace(
            state={**self.state, "player": section},
            world=self.world,
            ctx=SimpleNamespace(tick=self.tick),
            now=clock.at(self.tick),
            replies=0,
            told=[],
            act_seconds=0,
            emit=keep,
            signal=keep,
        )
        body = {"action_id": "a", "type": "ask", "topic": topic}
        manager._converse(sim, body, topic, answers.TOPIC, None)
        (asked,) = [fields for kind, fields in out if kind == "asked"]
        (words,) = [fields["text"]["zh"] for kind, fields in out if kind == "replied"]
        code = section["line"][3]
        if asked["answer"] == "about":
            kind = "line" if code.startswith("about.") else "step"
        elif "pointer" in asked:
            kind = code
        else:
            kind = {"claim": "claim", "evasive": "evade"}.get(asked["answer"], "unknown")
        return kind, words, asked["path"]


def kept_back(seq: list[tuple[str, str, str]]) -> list[bool]:
    """Which of the answers keep something back."""
    return [kind == "evade" or path in ("lie", "ignorance") for kind, _, path in seq]


def topics_about(who: str) -> list[str]:
    """Every subject that ``who`` can be asked about: the people of the script, the two families
    and the people of the town that ``who`` has a line about."""
    registry = lore().book.registry
    cast = [person for person in lore().people if registry.get(person) is not None]
    return [t for t in (*cast, *ABOUT["families"], *account.town_subjects(who)) if t != who]


@pytest.mark.parametrize(("seed", "kept"), [(3, "li_laotai"), (4, "zhou_zhanggui")])
def test_whether_a_line_comes_gives_no_story_away(monkeypatch, seed, kept):
    """A pair of an asked person and a subject passes when a line comes in the same places in the
    three stories, or in other places only where the answers differ without the lines. Where one
    story has somebody keep something back and another does not, the missing line would tell, so
    the pair is one of ``first``. In these two seeds the boatman keeps something back about a head
    of a family in one story: the sample has to meet that."""
    monkeypatch.setattr(replies, "after_ask", lambda *args, **kwargs: None)  # no model
    games = {story: bridge(seed, variant=story, **CLEAR) for story in STORIES}
    met = set()
    for day in range(1, 6):
        for hour in HOURS:
            towns = {}
            for story, game in games.items():
                run_to(game, at(day, hour))
                towns[story] = Town(game)
            for who in lore().people:
                for topic in topics_about(who):
                    subject = account.subject_of(topic)
                    new = {story: towns[story].thrice(who, topic) for story in STORIES}
                    if subject not in LINES.get(who, {}):
                        assert not any(k == "line" for s in new.values() for k, _, _ in s)
                        continue
                    with monkeypatch.context() as patch:
                        patch.setattr(account, "about", lambda *args: None)
                        base = {story: towns[story].thrice(who, topic) for story in STORIES}
                    case = (day, hour, who, topic)
                    keeping = {story: kept_back(base[story]) for story in STORIES}
                    if len({tuple(k) for k in keeping.values()}) > 1:
                        assert (who, subject) in FIRST, (case, base)
                        met.add((who, subject))
                    for story in STORIES:
                        if (who, subject) in FIRST:  # the line first, then as without it
                            assert new[story][0][0] == "line", (case, story, new[story])
                            assert new[story][1:] == base[story][:2], (case, story)
                        else:  # no line in place of what is kept back
                            for a, b, keeps in zip(
                                new[story], base[story], keeping[story], strict=True
                            ):
                                assert not keeps or a == b, (case, story, new[story])
                    for one, other in combinations(STORIES, 2):
                        for a, b, x, y in zip(
                            new[one], new[other], base[one], base[other], strict=True
                        ):
                            if a[:2] != b[:2]:  # only where they differ without the lines too
                                assert x[:2] != y[:2], (case, new, base)
                                break
    assert ("old_he", kept) in met


# ---------------------------------------------------------------------------- the rules


def asking(game: Game, topic: str) -> tuple[dict[str, Any], str]:
    """Ask the person of the talk about ``topic``: the ``asked`` event and the words."""
    out = act(game, "ask", topic=topic)
    (event,) = events(out, "asked")
    (reply,) = events(out, "replied")
    return event, reply["text"]["zh"]


def past_claims(game: Game, topic: str) -> tuple[dict[str, Any], str]:
    """Ask about ``topic`` until the answer is no claim: every claim is one not made before."""
    claimed: list[str] = []
    event, words = asking(game, topic)
    while event["answer"] == "claim":
        assert event["prop"] not in claimed, claimed
        claimed.append(event["prop"])
        event, words = asking(game, topic)
    return event, words


def meet(game: Game, who: str) -> None:
    """Leave the talk there is and open one with ``who``."""
    if me(game)["talk"]:
        act(game, "leave")
    beside(game, who)
    silence(game)
    act(game, "talk", npc=who)
    assert me(game)["talk"]["npc"] == who


def holdings(game: Game) -> str:
    """The notebook, what was claimed to whom and who believes what."""
    social = state_of(game)["social"]
    kept = [me(game)["notebook"], me(game)["claims"], social["claims"], social["beliefs"]]
    return json.dumps(kept, sort_keys=True)


def test_claims_come_before_the_line_and_the_line_before_the_same_claim_again():
    game = talking("li_da")
    believe(game, "li_da", "pr_liner_at_bridge")
    event, words = past_claims(game, "li_er")
    assert "pr_liner_at_bridge" in [e["prop"] for e in me(game)["notebook"]]
    held = holdings(game)
    for _ in range(2):
        assert words == line_of("li_da", "li_er")
        assert (event["answer"], event["prop"], event["entry"]) == ("about", None, None)
        assert event["new"] is False and "pointer" not in event
        assert holdings(game) == held  # no note, and nobody's belief
        event, words = asking(game, "li_er")


def test_the_line_is_said_instead_of_not_knowing_and_of_being_sent_to_the_hub():
    game = talking("li_da")
    held = holdings(game)
    event, words = asking(game, "zhou_dalang")
    assert (event["answer"], words) == ("about", line_of("li_da", "zhou_dalang"))
    assert "pointer" not in event and holdings(game) == held
    meet(game, "mujiang")  # nobody has sent the manager anywhere about it yet
    assert "zhou_dalang" not in LINES["mujiang"]
    assert asking(game, "zhou_dalang")[0]["pointer"] == "cha_laoban"
    meet(game, "cha_laoban")  # who sends nobody and says "I don't know" without a line
    event, words = asking(game, "gengfu")
    assert (event["answer"], words) == ("about", line_of("cha_laoban", "gengfu"))


def test_a_pointer_to_the_one_they_heard_it_from_comes_first_once_a_day():
    game = talking("li_da")
    claim = Claim(
        "c900", "zhou_huoji", ("li_da",), "pr_dalang_drank", "assert", "self_seen", game.tick,
        "belief",
    )  # fmt: skip
    add_telling(game, claim)  # heard, and not taken in
    state_of(game)["social"]["bubbles"].clear()
    for day in (1, 2):
        if day == 2:
            act(game, "leave")
            run_to(game, at(2, 9))
            meet(game, "li_da")
        assert asking(game, "zhou_dalang")[0]["pointer"] == "zhou_huoji", day
        for _ in range(2):
            event, words = asking(game, "zhou_dalang")
            assert words == line_of("li_da", "zhou_dalang") and "pointer" not in event, day


@pytest.mark.parametrize(
    ("who", "topic", "head"),
    [("li_da", "fam_zhou", "zhou_zhanggui"), ("miaozhu", "fam_li", "li_laotai")],
)
def test_a_family_is_asked_about_as_its_head(who, topic, head):
    game = talking(who)
    assert asking(game, topic)[1] == line_of(who, head)


def put_right(game: Game, scene: bool = True) -> None:
    """Set the clan book as put right, with or without the scene."""
    spec = SCRIPT["account"]["scene"]
    me(game)["public"][account.BOOK] = {
        "tick": game.tick,
        "venue": spec["place"] if scene else None,
        "there": [],
        "scene": scene,
    }


def test_once_the_book_is_put_right_the_stale_pairs_say_the_later_line():
    after, late = SCRIPT["account"]["after"], SCRIPT["account"]["after_late"]
    game = talking("zuzhang")
    put_right(game)
    assert asking(game, "li_laotai")[1] == line_of("zuzhang", "li_laotai", "after")
    meet(game, "li_da")  # a pair that does not go stale keeps its line
    assert past_claims(game, "li_er")[1] == line_of("li_da", "li_er")
    meet(game, "cha_laoban")  # a stale pair without a line of its own
    assert asking(game, "li_laotai")[1] == after["cha_laoban"]["zh"]
    put_right(game, scene=False)
    assert asking(game, "fam_zhou")[1] == late["cha_laoban"]["zh"] != after["cha_laoban"]["zh"]


@pytest.mark.parametrize(
    "said",
    [
        answers.Reply(answers.EVASIVE),
        answers.Reply(answers.IGNORANT, path="ignorance"),
        answers.Reply(
            answers.CLAIM,
            Claim("c1", "li_da", (PLAYER,), "pr_liner_at_bridge", "assert", "self_seen", 0, "lie"),
            "lie",
        ),
    ],
    ids=["evade", "feigned ignorance", "lie"],
)
def test_no_line_comes_in_place_of_what_is_kept_back(said):
    game = talking("li_da")
    sim = SimpleNamespace(state=state_of(game), now=clock.at(game.tick))
    assert account.about(sim, "li_da", "zhou_dalang", said) is None
    nothing = answers.Reply(answers.IGNORANT)
    assert account.about(sim, "li_da", "zhou_dalang", nothing) is not None


@pytest.mark.parametrize("first", [True, False], ids=["a pair of first", "not of first"])
def test_the_boatman_feigns_ignorance_and_says_no_line_in_its_place(monkeypatch, first):
    if not first:
        monkeypatch.setitem(account.ABOUT, "first", {})
    game = talking("old_he")
    believe(game, "old_he", "pr_li_damaged")
    said = [asking(game, "fam_li") for _ in range(3)]
    if first:  # the line once, whatever the story
        event, words = said.pop(0)
        assert (event["answer"], words) == ("about", line_of("old_he", "li_laotai"))
    for event, words in said:
        assert event["path"] == "ignorance" and words != line_of("old_he", "li_laotai")


def test_a_line_said_first_is_said_once_and_a_save_keeps_that():
    game = talking("old_he")
    assert asking(game, "li_laotai")[1] == line_of("old_he", "li_laotai")
    game = Game.from_snapshot_json(game.snapshot_json())
    event, words = asking(game, "li_laotai")
    assert event["pointer"] == "cha_laoban" and words != line_of("old_he", "li_laotai")
    assert asking(game, "li_laotai")[0]["answer"] == "ignorant"


@pytest.mark.parametrize("who", sorted(a for a, lines in LINES.items() if "shitou" in lines))
def test_shitou_is_a_topic_for_those_with_a_line_about_the_child(who):
    game = talking(who, hour=12)
    shown = {t["id"]: t for t in json.loads(game.step("[]"))["frame"]["player"]["topics"]}
    assert shown["shitou"] == {
        "id": "shitou",
        "kind": "person",
        "label": {"zh": "石头", "en": "Shitou"},
    }
    assert asking(game, "shitou")[1] == line_of(who, "shitou")


# ---------------------------------------------------------------------------- a game

QUESTIONS = [  # (day, hour, who, topic, times)
    (1, 9, "old_he", "fam_li", 2),
    (1, 9, "old_he", "shitou", 1),
    (1, 10, "li_da", "li_er", 3),
    (2, 9, "cha_laoban", "zhou_zhanggui", 2),
    (2, 9, "cha_laoban", "li_laotai", 2),
]


class Asker(Bot):
    """A manager who puts the questions of ``QUESTIONS`` and does nothing else."""

    name = "about"

    def __init__(self, scene: dict[str, Any], seed: int) -> None:
        super().__init__(scene, seed)
        self.finished = False
        self.said: list[str] = []

    def play(self):
        for day, hour, who, topic, times in QUESTIONS:
            yield from self.wait_until(day, hour)
            assert (yield from self.meet(who)), who
            for _ in range(times):
                result, reason = yield from self.act("ask", topic=topic)
                assert result == "applied", (who, topic, reason)
                (words,) = [b["text"] for b in self.o.frame["bubbles"] if b["npc"] == who]
                self.said.append(words["zh"])
            yield from self.leave()
        self.finished = True
        while True:
            yield None


def test_a_game_with_such_questions_replays_and_a_save_goes_on_to_the_same_end():
    seed = seed_of("v_drunk")
    game = Game(seed, "bridge", dict(CLEAR))
    recorder = Recorder(game)
    bot = Asker(json.loads(game.scene_json()), seed)
    out = json.loads(recorder.step("[]"))
    saved, fed = None, []
    while not bot.finished:
        action = bot.decide(Obs(out))
        line = json.dumps([] if action is None else [player(game.next_seq, action)])
        if saved is None and len(bot.said) == 4:  # in the middle of the questions
            saved = game.snapshot_json()
        if saved is not None:
            fed.append(line)
        out = json.loads(recorder.step(line))
    for asked, subject in (("old_he", "li_laotai"), ("old_he", "shitou"), ("li_da", "li_er")):
        assert line_of(asked, subject) in bot.said
    assert rebuild(recorder.recording()).hash() == game.hash()
    resumed = Game.from_snapshot_json(saved)
    for line in fed:
        resumed.step(line)
    assert resumed.hash() == game.hash()
