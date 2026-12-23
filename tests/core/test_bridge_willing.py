"""A yes to helping that leaves the person waiting (``willing``): the line over their head, what
the event ``entrusted`` carries, what the board lists, and what the preview says before."""

from __future__ import annotations

import json
from typing import Any

import pytest
from agenda_helpers import frame_now, meet
from bridge_helpers import state_of, step, world_of
from dealings_helpers import believe, talking, tell, told_event, trust
from goals_helpers import crew_of_five
from player_helpers import acks, act, events, me
from reply_helpers import Room
from test_bridge_wording import at_total, entrusted, judge_of

import bots
from bots.base import Obs
from lantern_core.api import Game, preset
from lantern_core.kernel import Ctx
from lantern_core.replay import Recorder, rebuild
from lantern_core.world.bridge import entrust, goals, goals_call, repute, voice_data
from lantern_core.world.bridge.sim import Sim

KEEPER = "cha_laoban"  # the Teahouse Keeper, who is asked in most of these
NUMBERS = {1: ("一", "one more familiar face"), 2: ("两", "two more familiar faces")}
LIE = {"how": "fabricate", "pred": "damaged", "subject": "zhou_dalang", "object": "t_rail"}


def sim_of(game: Game) -> Sim:
    """A ``Sim`` on the live game, to make people join as other modules do."""
    return Sim(world_of(game), Ctx(game._kernel))


def call_of(game: Game) -> dict[str, Any]:
    return state_of(game)["goals"]["call"]


def joined(game: Game, who: str) -> bool:
    return goals_call.has_joined(call_of(game), who)


def waiting_for(game: Game, who: str) -> int:
    return goals_call.waiting_for(world_of(game), state_of(game), who)


def set_waiting(game: Game, who: str, count: int) -> None:
    """Move the threshold of ``who`` so that they wait for ``count`` more now."""
    for shift in range(-goals_call.MAX_SHIFT, goals_call.MAX_SHIFT + 1):
        call_of(game)["shift"][who] = shift
        if waiting_for(game, who) == count:
            return
    raise AssertionError((who, count))


def leave_waiting(game: Game, who: str, count: int) -> None:
    """Move the threshold of ``who`` so that a yes would leave them waiting for ``count`` more."""
    for shift in range(-goals_call.MAX_SHIFT, goals_call.MAX_SHIFT + 1):
        call_of(game)["shift"][who] = shift
        if goals_call.waiting_once_asked(world_of(game), state_of(game), who) == count:
            return
    raise AssertionError((who, count))


def weakly(game: Game, who: str) -> None:
    """Trust the manager just far enough for a yes that does not bring ``who`` in at once."""
    for value in range(101):
        trust(game, who, value)
        weighed = entrust.weigh_request(world_of(game), state_of(game), who, "join", "").weighed
        if 0 <= weighed.total - weighed.need < entrust.JOIN_MARGIN:
            return
    raise AssertionError(who)


def nobody_ready(game: Game, but: str = "") -> None:
    """Put every threshold as high as it goes, so that a call brings nobody in yet."""
    for person in call_of(game)["shift"]:
        if person != but:
            call_of(game)["shift"][person] = goals_call.MAX_SHIFT


def call_for_helpers(game: Game, who: str) -> None:
    """Call for helpers, which nobody answers yet, and come back to the talk with ``who``."""
    nobody_ready(game)
    act(game, "leave")
    assert acks(act(game, "rally")) == [("applied", None)] and call_of(game)["joined"] == []
    meet(game, who)


def before_a_yes(count: int = 2, called: bool = True, who: str = KEEPER) -> Game:
    """A talk with ``who``, whose yes would leave them waiting for ``count`` more, after a call for
    helpers if ``called``."""
    game = talking(who)
    if called:
        call_for_helpers(game, who)
    weakly(game, who)
    leave_waiting(game, who, count)
    return game


def ask(game: Game) -> dict[str, Any]:
    """Ask the person of the talk to help. The one ``entrusted`` event."""
    (event,) = events(act(game, "entrust", kind="join"), "entrusted")
    return event


def line_of(game: Game) -> list[str]:
    """The kind, the code and the number of the line on show."""
    return me(game)["line"][2:]


def bubble(game: Game, who: str) -> dict[str, str]:
    return next(b["text"] for b in frame_now(game)["bubbles"] if b["npc"] == who)


def said(who: str, code: str, count: int = 0) -> dict[str, str]:
    """What ``content/lines`` has ``who`` say, with the number written in."""
    (words,) = voice_data.VOICES[who]["helping"][code]
    if not count:
        return words
    zh, faces = NUMBERS[count]
    return {"zh": words["zh"].replace("{n}", zh), "en": words["en"].replace("{faces}", faces)}


def willing(game: Game) -> list[dict[str, Any]]:
    return frame_now(game)["board"]["willing"]


def test_a_strong_yes_brings_the_person_in_at_once():
    game = talking(KEEPER)
    trust(game, KEEPER, 100)
    event = ask(game)
    assert (event["result"], event["joined"], event["waits"]) == ("agreed", True, 0)
    assert event["friends"] == [] and joined(game, KEEPER)
    assert line_of(game)[:2] == ["text", "will_do"]
    assert willing(game) == [] and "willing" not in me(game)


@pytest.mark.parametrize("count", [1, 2])
def test_after_the_call_a_yes_says_how_many_more_the_person_wants_to_see(count):
    game = before_a_yes(count)
    event = ask(game)
    assert (event["result"], event["joined"], event["called"], event["waits"]) == (
        ("agreed", False, True, count)
    )
    assert not joined(game, KEEPER) and line_of(game) == ["willing", "will_wait", str(count)]
    assert bubble(game, KEEPER) == said(KEEPER, "will_wait", count)
    assert willing(game) == [{"npc": KEEPER, "waits": count}]
    assert frame_now(game)["board"]["called"] is True


@pytest.mark.parametrize(("count", "code"), [(0, "will_call"), (1, "will_wait")])
def test_before_the_call_nobody_comes_and_the_yes_says_what_it_waits_for(count, code):
    game = before_a_yes(count, called=False)
    event = ask(game)
    assert (event["joined"], event["called"], event["waits"]) == (False, False, count)
    assert line_of(game) == ["willing", code, str(count) if count else ""]
    assert bubble(game, KEEPER) == said(KEEPER, code, count)
    assert willing(game) == [{"npc": KEEPER, "waits": count}]
    assert frame_now(game)["board"]["called"] is False


def test_a_judged_yes_that_waits_is_said_by_the_rules_and_no_words_are_asked_for():
    room = Room(KEEPER)
    at_total(room, -3)
    request = judge_of(room.act("entrust", kind="join", words="The town needs you."))
    out = room.result(request, "ok", '{"score": 4}')
    event = entrusted(out)
    assert event["joined"] is False and event["waits"] and out["requests"] == []
    assert room.line()[2:] == ["willing", "will_wait", str(event["waits"])]


def test_somebody_who_said_yes_leaves_the_list_when_the_call_brings_them_in():
    game = before_a_yes(0, called=False)
    ask(game)
    nobody_ready(game, but=KEEPER)
    act(game, "leave")
    out = act(game, "rally")
    assert [e["npc"] for e in events(out, "joined")] == [KEEPER]
    assert willing(game) == []


def test_the_friends_named_are_those_who_wait_for_fewest_and_have_not_said_no_today():
    game = before_a_yes(2)
    meet(game, "zhou_huoji")
    trust(game, "zhou_huoji", 0)
    assert acks(act(game, "entrust", kind="join")) == [("rejected", "refused")]
    meet(game, KEEPER)
    for person in goals_call.lay(world_of(game)).knows[KEEPER]:
        set_waiting(game, person, 4)
    for person, count in (("zhou_huoji", 1), ("zuzhang", 1), ("old_he", 2), ("li_da", 2)):
        set_waiting(game, person, count)
    # the clerk said no today. Two wait for as many as each other: in the order of the cast
    assert ask(game)["friends"] == ["zuzhang", "li_da", "old_he"]


def test_asked_again_after_a_friend_has_joined_the_person_says_the_new_number():
    game = before_a_yes(3)
    ask(game)
    first, second = goals_call.lay(world_of(game)).knows[KEEPER][:2]
    assert goals.join(sim_of(game), first) and not joined(game, KEEPER)
    assert willing(game) == [{"npc": KEEPER, "waits": 2}]  # what was told, less the friend
    weakly(game, KEEPER)  # the first yes is a favour, which counts against asking again
    leave_waiting(game, KEEPER, 1)
    event = ask(game)
    assert (event["joined"], event["waits"]) == (False, 1)
    assert line_of(game) == ["willing", "will_wait", "1"]
    assert willing(game) == [{"npc": KEEPER, "waits": 1}]
    assert goals.join(sim_of(game), second)  # the one they were waiting for
    assert joined(game, KEEPER) and willing(game) == []


def ask_again(game: Game) -> dict[str, Any]:
    """Ask the person of the talk to help once more, who has said yes and waits. The answer is what
    they have said already, and it is no refusal that the day keeps."""
    out = act(game, "entrust", kind="join")
    assert acks(out) == [("rejected", "said_already")]
    assert not me(game).get("said_no", {})
    (event,) = events(out, "entrusted")
    assert event["result"] == "said_already"
    return event


def test_asked_again_at_once_the_person_says_the_same_and_does_not_turn_the_manager_down():
    game = before_a_yes(2)
    first = ask(game)
    assert line_of(game) == ["willing", "will_wait", "2"]
    again = ask_again(game)
    assert again["total"] < again["need"] <= first["total"]  # the yes was a favour: it falls short
    assert line_of(game) == ["willing", "will_wait", "2"]
    assert bubble(game, KEEPER) == said(KEEPER, "will_wait", 2)
    ask_again(game)  # and once more, when nothing at all has changed
    assert line_of(game) == ["willing", "will_wait", "2"]
    assert willing(game) == [{"npc": KEEPER, "waits": 2}] and not joined(game, KEEPER)


def test_asked_again_the_person_gives_the_number_as_it_is_now():
    game = before_a_yes(3)
    ask(game)
    friend = goals_call.lay(world_of(game)).knows[KEEPER][0]
    assert goals.join(sim_of(game), friend) and not joined(game, KEEPER)
    trust(game, KEEPER, 0)  # no longer won over, though a friend who went counts for the manager
    set_waiting(game, KEEPER, 2)
    ask_again(game)
    assert line_of(game) == ["willing", "will_wait", "2"]
    assert willing(game) == [{"npc": KEEPER, "waits": 2}]


def test_asked_again_before_the_call_the_person_still_waits_for_the_call():
    game = before_a_yes(0, called=False)
    ask(game)
    assert line_of(game) == ["willing", "will_call", ""]
    ask_again(game)
    assert line_of(game) == ["willing", "will_call", ""]


def test_somebody_who_never_said_yes_is_still_free_to_say_no():
    game = talking(KEEPER)
    trust(game, KEEPER, 0)
    out = act(game, "entrust", kind="join")
    assert acks(out) == [("rejected", "refused")]
    assert line_of(game)[:2] == ["text", "turned_down"]
    assert willing(game) == [] and me(game)["said_no"]


def test_persuading_through_a_friend_tells_of_the_friend_and_keeps_the_line_of_the_carrier():
    game = talking(KEEPER)
    call_for_helpers(game, KEEPER)
    trust(game, KEEPER, 100)
    set_waiting(game, "li_da", 3)
    (event,) = events(act(game, "entrust", kind="persuade", target="li_da"), "entrusted")
    assert (event["result"], event["joined"], event["called"], event["waits"]) == (
        ("agreed", False, True, 2)
    )
    assert "friends" not in event and line_of(game)[:2] == ["text", "will_ask"]
    assert willing(game) == []  # the manager asked the friend, not the one the friend speaks to


def test_news_of_somebody_who_said_yes_changes_the_number_the_board_gives():
    game = before_a_yes(3, who="li_da")
    ask(game)
    assert willing(game) == [{"npc": "li_da", "waits": 3}]
    meet(game, KEEPER)
    trust(game, KEEPER, 100)
    act(game, "entrust", kind="persuade", target="li_da")
    assert willing(game) == [{"npc": "li_da", "waits": 2}]


def lied_to(count: int) -> Game:
    """A talk with the Teahouse Keeper, after the call and after a lie that was taken in, where a
    yes would leave ``count`` more to wait for."""
    game = talking(KEEPER)
    call_for_helpers(game, KEEPER)
    trust(game, KEEPER, 40)
    assert told_event(tell(game, **LIE))["outcome"] == "took"
    weakly(game, KEEPER)
    leave_waiting(game, KEEPER, count)
    return game


def test_a_yes_won_by_a_lie_is_listed_until_it_is_taken_back():
    game = lied_to(2)
    event = ask(game)
    assert (event["pending"], event["joined"], event["waits"]) == (True, False, 2)
    assert line_of(game) == ["willing", "will_wait", "2"]
    ask_again(game)
    assert line_of(game) == ["willing", "will_wait", "2"]  # the number the yes will leave
    assert willing(game) == [{"npc": KEEPER, "waits": 2}]
    repute.prop(state_of(game)["social"], repute.LIED)
    believe(game, KEEPER, repute.LIED, 70, "heard", "li_er", "li_er")
    act(game, "leave")  # the world stands still in a conversation: the days go by outside it
    withdrawn = []
    for _ in range(entrust.PENDING_TICKS + 20):
        withdrawn += events(step(game), "entrust_withdrawn")
    assert [(e["npc"], e["request"]) for e in withdrawn] == [(KEEPER, "join")]
    assert willing(game) == [] and "willing" not in me(game)


def test_a_strong_yes_won_by_a_lie_waits_for_nobody():
    game = talking(KEEPER)
    trust(game, KEEPER, 40)
    assert told_event(tell(game, **LIE))["outcome"] == "took"
    trust(game, KEEPER, 100)
    event = ask(game)
    assert (event["pending"], event["joined"], event["waits"]) == (True, False, 0)
    assert line_of(game)[:2] == ["text", "will_do"]  # it is acted on when it falls due
    ask_again(game)
    assert line_of(game)[:2] == ["text", "said_already"]
    assert willing(game) == [{"npc": KEEPER, "waits": 0}]


def test_nobody_is_listed_once_the_crew_is_ready():
    game = before_a_yes(2)
    ask(game)
    assert willing(game) == [{"npc": KEEPER, "waits": 2}]
    sim = sim_of(game)
    for person in crew_of_five():
        assert goals.join(sim, person)
    assert goals_call.crew_ready(world_of(game), call_of(game)) and not joined(game, KEEPER)
    assert willing(game) == []  # the call takes nobody more


def ready(game: Game) -> None:
    """Make the crew of the bridge ready, with nobody of these tests in it."""
    for person in crew_of_five():
        assert goals.join(sim_of(game), person)
    assert goals_call.crew_ready(world_of(game), call_of(game))


def odds(game: Game, who: str, kind: str = "join", **more: str) -> str | None:
    action = json.dumps({"verb": "entrust", "npc": who, "kind": kind, **more})
    return json.loads(game.preview_json(action))["odds"]


def test_once_the_crew_is_ready_any_yes_brings_the_person_in():
    game = before_a_yes(2)
    ready(game)
    weakly(game, KEEPER)
    set_waiting(game, KEEPER, 3)  # they know few of those who are there
    assert not warned(game, KEEPER) and odds(game, KEEPER) == "high"
    event = ask(game)
    assert (event["result"], event["joined"], event["waits"]) == ("agreed", True, 0)
    assert joined(game, KEEPER) and line_of(game)[:2] == ["text", "will_do"]


def test_somebody_who_said_yes_and_waits_comes_when_asked_again_once_the_crew_is_ready():
    game = before_a_yes(2)
    ask(game)
    ask_again(game)
    ready(game)
    assert not joined(game, KEEPER)  # the call takes nobody more, and they were not asked
    assert not warned(game, KEEPER) and odds(game, KEEPER) == "high"
    event = ask(game)
    assert (event["result"], event["joined"], event["waits"]) == ("agreed", True, 0)
    assert joined(game, KEEPER) and "willing" not in line_of(game)


def test_once_the_crew_is_ready_a_no_is_still_a_no():
    game = talking(KEEPER)
    ready(game)
    trust(game, KEEPER, 0)
    assert odds(game, KEEPER) == "low"
    assert acks(act(game, "entrust", kind="join")) == [("rejected", "refused")]
    assert not joined(game, KEEPER)


def test_somebody_talked_round_once_the_crew_is_ready_comes_at_once():
    game = talking(KEEPER)
    call_for_helpers(game, KEEPER)
    ready(game)
    trust(game, KEEPER, 100)
    outside = next(p for p in ("mujiang", "miaozhu", "zhadeng_shifu") if not joined(game, p))
    set_waiting(game, outside, 3)
    (event,) = events(act(game, "entrust", kind="persuade", target=outside), "entrusted")
    assert (event["result"], event["joined"], event["waits"]) == ("agreed", True, 0)
    assert joined(game, outside)


def taken_back(game: Game) -> None:
    """The Teahouse Keeper finds out about the lie, and the yes that it won is taken back."""
    repute.prop(state_of(game)["social"], repute.LIED)
    believe(game, KEEPER, repute.LIED, 70, "heard", "li_er", "li_er")
    act(game, "leave")
    withdrawn = []
    for _ in range(entrust.PENDING_TICKS + 20):
        withdrawn += events(step(game), "entrust_withdrawn")
    assert [(e["npc"], e["request"]) for e in withdrawn] == [(KEEPER, "join")]


def test_a_yes_taken_back_leaves_an_earlier_yes_and_its_favour_as_they_were():
    game = before_a_yes(3)
    ask(game)
    deed = f"asked:{KEEPER}|join|"
    favour = list(me(game)["deeds"][deed])
    trust(game, KEEPER, 40)
    assert told_event(tell(game, **LIE))["outcome"] == "took"
    weakly(game, KEEPER)
    leave_waiting(game, KEEPER, 1)
    event = ask(game)
    assert (event["pending"], event["joined"], event["waits"]) == (True, False, 1)
    assert me(game)["deeds"][deed] == favour  # it is the deed of the first yes
    taken_back(game)
    assert me(game)["deeds"][deed] == favour
    assert willing(game) == [{"npc": KEEPER, "waits": waiting_for(game, KEEPER)}]


def test_a_yes_taken_back_takes_its_own_favour_with_it():
    game = lied_to(2)
    ask(game)
    assert f"asked:{KEEPER}|join|" in me(game)["deeds"]
    taken_back(game)
    assert f"asked:{KEEPER}|join|" not in me(game)["deeds"] and "willing" not in me(game)


def warned(game: Game, who: str) -> bool:
    """Whether the preview of asking ``who`` to help says that they would wait."""
    action = json.dumps({"verb": "entrust", "npc": who, "kind": "join"})
    reasons = json.loads(game.preview_json(action))["reasons"]
    return any("would rather wait" in r["text"]["en"] for r in reasons)


@pytest.mark.parametrize("called", [False, True])
@pytest.mark.parametrize("count", [0, 1, 2])
def test_the_preview_says_a_person_would_wait_exactly_when_the_answer_says_so(called, count):
    game = before_a_yes(count, called)
    before = warned(game, KEEPER)
    ask(game)
    assert before == (line_of(game)[:2] == ["willing", "will_wait"]) == (count > 0)
    if not joined(game, KEEPER):  # and the same when they are asked once more
        before = warned(game, KEEPER)
        ask_again(game)
        assert before == (line_of(game)[:2] == ["willing", "will_wait"]) == (count > 0)


def test_the_preview_of_a_strong_yes_says_nothing_of_waiting():
    game = talking(KEEPER)
    trust(game, KEEPER, 100)
    assert not warned(game, KEEPER)
    assert ask(game)["joined"]


def record(game: Game, action: dict[str, Any]) -> dict[str, Any]:
    return {"seq": game.next_seq, "kind": "player", "body": action}


def played(name: str) -> tuple[Game, Recorder, list[tuple[dict[str, Any], list[str]]]]:
    """The first five days as the scripted player ``name`` plays them, recorded, with every yes to
    ``join`` and the line on show when it was given."""
    started = preset("slice")
    game = Game(1, started["scenario"], {**started["config"], "days": 5, "budget_cap": 0})
    recorder = Recorder(game)
    bot = bots.make(name, json.loads(game.scene_json()), 1)
    out = json.loads(recorder.step())
    answers = []
    while out["frame"]["ending"] is None:
        action = bot.decide(Obs(out))
        records = [] if action is None else [record(game, action)]
        out = json.loads(recorder.step(json.dumps(records)))
        for event in events(out, "entrusted"):
            if event["request"] == "join" and event["result"] == "agreed":
                answers.append((event, me(game)["line"][2:4]))
    return game, recorder, answers


@pytest.mark.parametrize("name", ["investigator", "talker"])
def test_no_yes_of_a_scripted_game_says_will_do_unless_the_person_joined(name):
    game, recorder, answers = played(name)
    waiting = [line for event, line in answers if not event["joined"]]
    assert waiting and len(waiting) < len(answers)  # the game has both kinds of yes
    assert all(line == ["willing", "will_wait"] for line in waiting), waiting
    assert all(line == ["text", "will_do"] for event, line in answers if event["joined"])
    assert rebuild(recorder.recording()).hash() == game.hash()  # and it replays hash for hash
