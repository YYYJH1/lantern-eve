"""What the game says is so: why hearts fall, a thing promised and asked for again, the record the
manager passed on, how low the grudge has to fall, and what stands between Li Da and the bamboo
before the rumour has been cleared in public."""

from __future__ import annotations

import json
from typing import Any

from agenda_helpers import frame_now, meet, slice_game
from bridge_helpers import at, run_to, state_of
from dealings_helpers import know, settle_hearts, talking, tell, trust
from player_helpers import acks, act, events, me
from test_bridge_clarify import clarify_, evening, send_away, snapshot  # noqa: F401 (fixtures)

from lantern_core.api import Game
from lantern_core.cognition.beliefs import SELF_SEEN
from lantern_core.world.bridge import clarify, hearts, objection, pledges, reveal
from lantern_core.world.bridge.data import SCRIPT

KEEPER = "cha_laoban"  # the Teahouse Keeper


def row_of(game: Game, who: str) -> dict[str, Any]:
    return next(p for p in frame_now(game)["people"] if p["id"] == who)


# ------------------------------------------------------------------------------ why hearts fall


def test_hearts_that_fall_because_a_favour_owed_is_used_up_say_so():
    game = talking(KEEPER)
    trust(game, KEEPER, 40)
    pledges.add_deed(me(game), "test:owed", KEEPER, 1, 1, game.tick)  # a favour owed the manager
    settle_hearts(game)
    before = hearts.of(me(game), KEEPER)
    out = act(game, "entrust", kind="join")
    (moved,) = events(out, "hearts")
    assert (moved["npc"], moved["delta"], moved["why"]) == (KEEPER, -1, "favour")
    assert moved["hearts"] == before - 1 and "favour" in hearts.WHY
    assert row_of(game, KEEPER)["card"]["changes"][-1]["why"] == "favour"


def test_a_yes_that_uses_up_no_favour_moves_no_heart():
    game = talking(KEEPER)
    trust(game, KEEPER, 40)
    out = act(game, "entrust", kind="join")
    assert acks(out) == [("applied", None)] and events(out, "hearts") == []


# ------------------------------------------------------------------------------ asked for again


def asked_by_the_boatman() -> Game:
    """A talk with Boatman He, who has turned a request to help down and names what would do."""
    game = slice_game()
    run_to(game, at(1, 9))
    meet(game, "old_he")
    assert acks(act(game, "entrust", kind="join")) == [("rejected", "refused")]
    return game


def test_the_same_thing_asked_for_after_it_was_promised_is_said_to_be_asked_again():
    game = asked_by_the_boatman()
    wants = frame_now(game)["player"]["talk"]["wants"]
    assert wants["offer"]["body"] == {"op": "make", "due": 3, "what": "wage", "amount": 10}
    assert wants["again"] is False and row_of(game, "old_he")["asked"]["again"] is False
    assert not pledges.promised(me(game), "old_he", "wage", "")
    assert acks(act(game, "promise", **wants["offer"]["body"])) == [("applied", None)]
    assert pledges.promised(me(game), "old_he", "wage", "")
    assert not pledges.promised(me(game), "old_he", "stall", "front")  # another thing
    assert not pledges.promised(me(game), "li_da", "wage", "")  # to somebody else
    # what was asked before the promise was not asked again
    assert row_of(game, "old_he")["asked"]["again"] is False
    assert acks(act(game, "entrust", kind="join")) == [("rejected", "refused")]
    assert frame_now(game)["player"]["talk"]["wants"]["again"] is True
    assert row_of(game, "old_he")["asked"]["again"] is True


# ------------------------------------------------------------------------------ what was said


def test_the_reveal_quotes_the_record_the_manager_passed_on():
    game = talking(KEEPER)
    trust(game, KEEPER, 90)
    told = know(game, "pr_boat_damaged", "heard", "xiao_man", claimed=SELF_SEEN)
    seen = know(game, "pr_boat_scratched")
    tell(game, told["id"], "faithful")
    tell(game, seen["id"], "faithful")
    tell(game, how="fabricate", pred="at", subject="li_er", object="p_bridge", neg=True)
    data = reveal.ending_reveal(state_of(game))
    spoke = data["spoke"]
    assert spoke["words"] == [
        {"zh": "那晚有条船撞上了桥栏。", "en": "A boat struck the railing that night."},
        None,
        None,
    ]
    assert len(spoke["words"]) == len(spoke["told"]) == 3
    # the sentence of the prop, which the reveal had for the telling, says more than the record did
    assert data["texts"]["pr_boat_damaged"] != spoke["words"][0]


def test_an_entry_that_was_sharpened_has_no_words_of_the_record():
    game = talking(KEEPER)
    trust(game, KEEPER, 90)
    heard = know(game, "pr_liner_damaged", "heard", "zhou_zhanggui", hop=2)
    tell(game, heard["id"], "as_seen")
    tell(game, heard["id"], "sharpen")
    spoke = reveal.ending_reveal(state_of(game))["spoke"]
    assert [row[3] for row in spoke["told"]] == ["as_seen", "sharpen"]
    assert spoke["words"][1] is None


# ------------------------------------------------------------------------------ the goal


def test_the_board_says_what_the_grudge_has_to_fall_below():
    (goal,) = [g for g in SCRIPT["goals"] if g["sets"] == "reconciled"]
    conditions = goal["done_when"].get("all", [goal["done_when"]])
    (bound,) = [c["value"] for c in conditions if c.get("metric") == "grudge"]
    assert frame_now(talking())["board"]["peace"]["goal"] == bound == 30


# ------------------------------------------------------------------------------ Li Da's bamboo

NEEDS_NOD = (
    "Li Da is waiting for Granny Li's approval. First set the talk about Li Er straight in public"
)
NOT_CLEARED = (
    "Li Da won't move the bamboo until the talk about Li Er has been set straight in public"
)
UNAWARE = "Li Da missed the public clarification. Tell Li Da what the witnesses said"
DISTRUST = "Li Da doesn't trust you enough to agree yet"


def blockers(game: Game) -> list[str]:
    """The blockers of the preview of asking Li Da for the bamboo, in English."""
    action = json.dumps({"verb": "entrust", "npc": "li_da", "kind": "material"})
    return [b["en"] for b in json.loads(game.preview_json(action))["blockers"]]


def test_before_anybody_has_cleared_the_rumour_nobody_has_missed_the_clarification():
    game = slice_game()
    run_to(game, at(1, 9))
    meet(game, "li_da")
    trust(game, "li_da", 0)
    state = state_of(game)
    assert blockers(game) == [NEEDS_NOD, DISTRUST]  # the first morning
    assert objection.gaps(state) == ["needs_nod", "distrust"]
    assert objection.gate(state) == "needs_nod"
    me(game)["nod"]["bamboo"] = game.tick  # his mother has agreed to lend another way
    assert blockers(game) == [NOT_CLEARED, DISTRUST]
    assert objection.gaps(state) == ["not_cleared", "distrust"]
    assert objection.gate(state) == "unaware"  # what he says, and the code of the refusal, stay
    assert acks(act(game, "entrust", kind="material")) == [("rejected", "unaware")]
    assert not clarify.cleared_in_public(me(game))


def test_a_clarification_that_li_da_missed_is_what_the_preview_says_then(evening):  # noqa: F811
    assert not clarify.cleared_in_public(me(evening))
    send_away(evening, "li_da")
    clarify_(evening)
    assert clarify.cleared_in_public(me(evening))
    meet(evening, "li_da")
    trust(evening, "li_da", 0)
    assert blockers(evening) == [UNAWARE, DISTRUST]
    assert objection.gaps(state_of(evening)) == ["unaware", "distrust"]
