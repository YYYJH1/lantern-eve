"""The people a story can lay the deed on (``world/bridge/faces.py``): the account they give of the
night, what they answer to what is put to them, how they own up, and that none of it gives a story
away."""

from __future__ import annotations

import itertools
from typing import Any

import pytest
from agenda_helpers import frame_now, idle, meet, slice_game, tasks_of
from bridge_helpers import CAST, at, npc_of, run_to, state_of, world_of
from dealings_helpers import know, talking, tell, trust_of
from player_helpers import ack, acks, act, beside, events, me, put, seed_of, silence
from statement_helpers import fill, state_it, stated

from lantern_core.api import Game
from lantern_core.world.bridge import assembly, bonds, clock, faces, notebook, repute, tasks
from lantern_core.world.bridge.data import SCRIPT
from lantern_core.world.bridge.lore import lore

VARIANTS = ("v_boat", "v_flood", "v_drunk")
TABLE = SCRIPT["faces"]
ITEMS = {item["id"]: item for item in SCRIPT["evidence"]}
FULL = [person for person, entry in TABLE.items() if entry.get("deed")]
SHORT = [person for person, entry in TABLE.items() if not entry.get("deed")]
BLAMED = {
    person: [v["id"] for v in SCRIPT["variants"] if TABLE[person]["deed"] in v["true_props"]]
    for person in FULL
}
HOUR = {"old_he": 10, "zhou_dalang": 17, "li_er": 10}


def scene(variant: str, person: str, held: tuple[str, ...] = (), day: int = 4) -> Game:
    """The manager in a talk with ``person``, holding ``held``."""
    game = talking(person, seed=seed_of(variant), day=day, hour=HOUR[person])
    section = me(game)
    section["trust"] = [60] * len(section["trust"])
    section["evidence"].extend(held)
    return game


def note(game: Game, prop_id: str) -> str:
    """The id of a note of ``prop_id``, written down now if there is none."""
    held = notebook.by_prop(me(game), prop_id)
    return held["id"] if held is not None else know(game, prop_id)["id"]


def line_of(out: dict[str, Any], person: str) -> dict[str, str] | None:
    found = [b["text"] for b in out["frame"]["bubbles"] if b["npc"] == person]
    return found[0] if found else None


def put_to(game: Game, person: str, prop_id: str, how: str = "faithful") -> tuple[str, dict]:
    """Tell ``person`` the note of ``prop_id``: the outcome and the words over their head."""
    out = tell(game, note(game, prop_id), how=how)
    assert ack(out) == ("applied", None)
    (told,) = events(out, "told")
    return told["outcome"], line_of(out, person)


def ask(game: Game, person: str, topic: str) -> tuple[dict[str, Any], dict[str, str]]:
    out = act(game, "ask", topic=topic)
    assert ack(out) == ("applied", None)
    (asked,) = events(out, "asked")
    return asked, line_of(out, person)


def words(person: str, code: str) -> dict[str, str]:
    return faces.words(person, code)


def tellings(items: list[str]) -> list[str]:
    """A prop of each item that no other of them backs, to put them one telling each."""
    return [
        next(
            p
            for p in ITEMS[item]["supports"]
            if not any(p in ITEMS[other]["supports"] for other in items if other != item)
        )
        for item in items
    ]


def night_topics(person: str) -> list[str]:
    entry = TABLE[person]
    return [person, *entry["about"], entry["deed"], entry["night"]]


# ------------------------------------------------------------------------------- the account


@pytest.mark.parametrize("person", FULL)
@pytest.mark.parametrize("variant", VARIANTS)
def test_asked_about_the_night_they_give_their_account_the_same_in_every_story(variant, person):
    entry = TABLE[person]
    night = entry["night"]
    true = night in next(v for v in SCRIPT["variants"] if v["id"] == variant)["true_props"]
    for topic in night_topics(person):
        game = scene(variant, person)
        asked, said = ask(game, person, topic)
        assert said == words(person, "account"), topic
        assert (asked["answer"], asked["prop"], asked["source"]) == ("claim", night, "self_seen")
        assert asked["path"] == ("belief" if true else "lie")
        claim = notebook.answer(me(game), me(game)["faces"][person]["account"])
        assert (claim.speaker, claim.prop, claim.claimed_source) == (person, night, "self_seen")
    again, said = ask(game, person, night)
    assert said == words(person, "account_again")
    assert (again["prop"], again["new"]) == (night, False)
    assert len(me(game)["claims"]) == 1  # claimed once


def test_asked_about_their_thing_they_say_its_line_and_claim_nothing():
    for variant in VARIANTS:
        game = scene(variant, "old_he")
        for topic in TABLE["old_he"]["thing"]["topics"]:
            asked, said = ask(game, "old_he", topic)
            assert (asked["answer"], asked["prop"]) == ("evasive", None), topic
            assert said == words("old_he", "thing"), topic
        assert me(game)["claims"] == {} and "faces" not in me(game)


def account_shown(out: dict[str, Any]) -> dict[str, str] | None:
    return out["frame"]["player"]["talk"]["account"]


def note_text(out: dict[str, Any], game: Game, prop_id: str) -> dict[str, str]:
    """The words of the note of ``prop_id`` in the notebook of a frame."""
    row = notebook.by_prop(me(game), prop_id)["id"]
    return next(e["text"] for e in out["frame"]["notebook"] if e["id"] == row)


def test_the_talk_has_their_account_once_they_have_given_it():
    game = scene("v_boat", "old_he")
    assert frame_now(game)["player"]["talk"]["account"] is None
    out = act(game, "ask", topic=TABLE["old_he"]["thing"]["topics"][0])
    assert account_shown(out) is None
    out = act(game, "ask", topic="t_rail")
    assert account_shown(out) == note_text(out, game, TABLE["old_he"]["night"])
    assert account_shown(act(game, "ask", topic="old_he")) == account_shown(out)
    assert act(game, "leave")["frame"]["player"]["talk"] is None


@pytest.mark.parametrize("person", FULL)
def test_once_they_owned_up_the_talk_has_what_they_owned_up_to(person):
    entry, prop = TABLE[person], TABLE[person]["yields"]["prop"]
    items = [i for i in entry["own_when"][0]["items"] if i != "account"]
    game = scene(BLAMED[person][0], person, held=tuple(items))
    given = account_shown(act(game, "ask", topic="t_rail"))
    for backed in tellings(items):
        out = tell(game, note(game, backed))
    assert faces.owned(me(game), person)
    assert account_shown(out) == note_text(out, game, prop) != given
    row = notebook.by_prop(me(game), prop)["id"]
    roles = {e["id"]: e.get("case_role") for e in out["frame"]["notebook"]}
    assert roles.pop(row) == "admission" and "admission" not in roles.values()


def test_the_account_is_not_worded_as_whoever_else_said_it():
    """The temple keeper's note of that night came first: the notebook keeps their words, and the
    talk says what the one in it claims, and none of the keeper's."""
    game = scene("v_drunk", "old_he")
    night = TABLE["old_he"]["night"]
    know(game, night, source="heard", teller="miaozhu", claimed="self_seen")
    out = act(game, "ask", topic="t_rail")
    plain = notebook.sentence(notebook.view(state_of(game)["social"])[night])
    assert account_shown(out) == plain
    assert note_text(out, game, night) != plain


def told_marks(out: dict[str, Any]) -> dict[str, bool]:
    return {o["id"]: o.get("told", False) for o in out["frame"]["player"]["offers"]["tell"]}


def test_a_note_they_have_been_told_is_marked_among_the_offers():
    game = scene("v_drunk", "zhou_dalang")
    first = note(game, "pr_dalang_drank")
    other = note(game, "pr_dalang_at_bridge")
    before = told_marks(act(game, "ask", topic="t_rail"))
    assert f"{first}:faithful" in before and not any(before.values())
    out = tell(game, first)
    marks = told_marks(out)
    assert {key for key, told in marks.items() if told} == {
        key for key in marks if key.partition(":")[0] == first
    }
    assert marks[f"{first}:faithful"] and not marks[f"{other}:faithful"]
    act(game, "leave")  # somebody else has not been told it
    beside(game, "old_he")
    silence(game)
    assert ack(act(game, "talk", npc="old_he")) == ("applied", None)
    assert not any(told_marks(act(game, "ask", topic="t_rail")).values())


# ------------------------------------------------------------------------------- what is put


def rows_of(person: str) -> list[tuple[int, dict[str, Any]]]:
    return list(enumerate(TABLE[person]["shown"]))


@pytest.mark.parametrize(
    ("person", "number"), [(p, n) for p in FULL for n, row in rows_of(p) if row["items"]]
)
def test_each_row_answers_once_all_of_its_items_have_been_put(person, number):
    row = TABLE[person]["shown"][number]
    items = row["items"]
    game = scene(BLAMED[person][0], person, held=tuple(items))
    said = None
    for prop in tellings(items):
        outcome, said = put_to(game, person, prop)
    assert outcome == "faced"
    assert said == words(person, f"shown.{number}")
    assert sorted(me(game)["put"][person]) == sorted(items)
    assert put_to(game, person, prop) == ("faced", said)  # told again: the same row


def test_a_note_row_answers_to_its_note():
    game = scene("v_drunk", "zhou_dalang")
    (number,) = [n for n, row in rows_of("zhou_dalang") if row["note"]]
    outcome, said = put_to(game, "zhou_dalang", "pr_dalang_drank")
    assert (outcome, said) == ("faced", words("zhou_dalang", f"shown.{number}"))
    assert "put" not in me(game)


# ------------------------------------------------------------------------------- owning up


SETS = [(p, n) for p in FULL for n in range(len(TABLE[p]["own_when"]))]


@pytest.mark.parametrize(("person", "number"), SETS)
def test_they_own_up_once_a_set_is_covered(person, number):
    entry, chosen = TABLE[person], TABLE[person]["own_when"][number]
    items = [i for i in chosen["items"] if i != "account"]
    game = scene(BLAMED[person][0], person, held=tuple(items))
    if "account" in chosen["items"]:
        ask(game, person, entry["night"])
    for prop in tellings(items):
        out = tell(game, note(game, prop))
    (told,) = events(out, "told")
    outcome, said = told["outcome"], line_of(out, person)
    assert outcome == "owned"
    had = set(items) | set(chosen["items"])
    first = next(n for n, one in enumerate(entry["own_when"]) if set(one["items"]) <= had)
    assert said == words(person, f"own.{first}")
    one = entry["own_when"][first]
    assert said["zh"] == one["zh"] + entry["own"]["zh"] + entry["join"]["zh"]
    assert said["en"] == " ".join([one["en"], entry["own"]["en"], entry["join"]["en"]])
    yields = entry["yields"]
    assert yields["item"] in me(game)["evidence"]
    row = notebook.by_prop(me(game), yields["prop"])
    belief = notebook.belief_of(row)
    assert (belief.teller, belief.claimed_source, belief.source) == (person, "self_seen", "heard")
    frame = {e["id"]: e for e in out["frame"]["notebook"]}
    assert frame[row["id"]]["text"] == {"zh": yields["note"]["zh"], "en": yields["note"]["en"]}
    for topic in (*night_topics(person), yields["prop"]):
        asked, said = ask(game, person, topic)
        assert said == words(person, "after"), topic
        assert asked["prop"] == yields["prop"]
    for prop in (entry["deed"], entry["night"], yields["prop"]):
        assert put_to(game, person, prop) == ("faced", words(person, "after"))


def test_owning_up_emits_the_item_and_the_note():
    game = scene("v_boat", "old_he", held=("e_boat_scratches", "e_gengfu_boat"))
    put_to(game, "old_he", "pr_boat_scratched")
    out = tell(game, note(game, "pr_he_under_bridge"))
    (owned,) = events(out, "owned")
    row = notebook.by_prop(me(game), "pr_he_owns_up")
    assert (owned["npc"], owned["item"], owned["entry"]) == ("old_he", "e_he_owns", row["id"])


def test_being_told_never_puts_the_account_on_record():
    """The watchman's words first: a row, as often as you like. Asked and then told them: they own
    up. Asked first and then told: they own up at once."""
    game = scene("v_drunk", "zhou_dalang", held=("e_gengfu_dalang",))
    for _ in range(3):
        outcome, said = put_to(game, "zhou_dalang", "pr_dalang_at_bridge")
        assert (outcome, said) == ("faced", words("zhou_dalang", "shown.1"))
    assert put_to(game, "zhou_dalang", "pr_dalang_at_home")[0] == "faced"
    assert me(game)["claims"] == {}
    ask(game, "zhou_dalang", "zhou_dalang")
    assert put_to(game, "zhou_dalang", "pr_dalang_at_bridge")[0] == "owned"

    game = scene("v_drunk", "zhou_dalang", held=("e_gengfu_dalang",))
    ask(game, "zhou_dalang", "pr_dalang_at_bridge")
    assert put_to(game, "zhou_dalang", "pr_dalang_at_bridge")[0] == "owned"


def test_asking_does_not_own_up_by_itself():
    game = scene("v_drunk", "zhou_dalang", held=("e_gengfu_dalang",))
    put_to(game, "zhou_dalang", "pr_dalang_at_bridge")
    ask(game, "zhou_dalang", "t_rail")
    ask(game, "zhou_dalang", "t_rail")
    assert not faces.owned(me(game), "zhou_dalang")
    # a telling that puts nothing of the set does nothing of it either
    assert put_to(game, "zhou_dalang", "pr_dalang_drank")[0] == "faced"
    assert not faces.owned(me(game), "zhou_dalang")


# ------------------------------------------------------------------------------- what else is told


@pytest.mark.parametrize("person", FULL)
def test_what_speaks_for_them_is_cleared_and_trust_is_won_once(person):
    item = TABLE[person]["cleared"]["item"]
    variant = next(v for v in ITEMS[item]["real_in"])
    game = scene(variant, person, held=(item,))
    night = TABLE[person]["night"]
    before = trust_of(game, person)
    assert put_to(game, person, night) == ("cleared", words(person, "cleared"))
    assert trust_of(game, person) == before + faces.CLEARED_TRUST
    assert put_to(game, person, night) == ("cleared", words(person, "cleared"))
    assert trust_of(game, person) == before + faces.CLEARED_TRUST


@pytest.mark.parametrize("person", FULL)
@pytest.mark.parametrize("variant", VARIANTS)
def test_blamed_with_nothing_in_hand_they_ask_for_proof_at_the_same_cost(variant, person):
    game = scene(variant, person)
    before = trust_of(game, person)
    deed = TABLE[person]["deed"]
    assert put_to(game, person, deed) == ("faced", words(person, "no_proof"))
    assert trust_of(game, person) == before - 6
    assert put_to(game, person, deed) == ("faced", words(person, "no_proof"))
    assert trust_of(game, person) == before - 12
    assert notebook.by_prop(me(game), deed) is not None
    assert state_of(game)["social"]["beliefs"].get(person, {}).get(deed, "").find("player") < 0


@pytest.mark.parametrize("how", ["as_seen", "hide_source", "sharpen"])
@pytest.mark.parametrize("person", FULL)
@pytest.mark.parametrize("variant", VARIANTS)
def test_their_own_deed_told_otherwise_gets_the_line_for_blame_without_proof(variant, person, how):
    """A bluff finds nothing out: who did it and who did not say the same, whatever is in hand, and
    neither catches the manager in a lie by it."""
    game = scene(variant, person)
    entry = TABLE[person]
    me(game)["evidence"].extend(i for row in entry["shown"] for i in row.get("items", ()))
    before = trust_of(game, person)
    out = tell(game, note(game, entry["deed"]), how=how)
    if ack(out)[0] == "rejected":
        assert (person, how) == ("zhou_dalang", "sharpen")  # nothing heavier can be made of it
        return
    assert [e["outcome"] for e in events(out, "told")] == ["faced"]
    assert line_of(out, person) == words(person, "no_proof")
    assert trust_of(game, person) == before - 6
    assert events(out, "lie_caught") == [] and "put" not in me(game)


@pytest.mark.parametrize("how", ["as_seen", "hide_source", "sharpen"])
@pytest.mark.parametrize("person", FULL)
def test_no_story_is_told_away_by_a_note_about_them_told_otherwise(person, how):
    plays = [Play(variant, person) for variant in VARIANTS]
    notes_of_them = told_props(person, ())
    for steps in (notes_of_them, [*notes_of_them, *notes_of_them], notes_of_them[::-1]):
        one, *others = (play.run((), [(how, prop) for prop in steps]) for play in plays)
        assert all(one == other for other in others), steps


def test_a_note_about_them_is_never_known_or_doubted():
    for variant, person in itertools.product(VARIANTS, FULL):
        game = scene(variant, person)
        view = notebook.view(state_of(game)["social"])
        about = [p for p in view if view[p].arg("who") == person or p in _things(person)]
        for prop_id in sorted(about):
            if prop_id == TABLE[person]["yields"]["prop"]:
                continue  # had only from them
            outcome, _ = put_to(game, person, prop_id)
            assert outcome in ("faced", "cleared", "owned"), (variant, person, prop_id)


def _things(person: str) -> list[str]:
    thing = TABLE[person].get("thing")
    return thing["topics"] if thing else []


def _thing_notes(person: str) -> list[str]:
    return [topic for topic in _things(person) if topic.startswith("pr_")]


# --------------------------------------------------------------------------- the one on the bridge


@pytest.mark.parametrize("variant", VARIANTS)
@pytest.mark.parametrize("prop", TABLE["li_er"]["own_when_note"])
def test_told_of_the_bridge_they_own_up_and_keep_nothing_back(variant, prop):
    game = scene(variant, "li_er")
    lied, _ = ask(game, "li_er", "pr_liner_at_bridge")
    assert (lied["path"], lied["prop"]) == ("lie", "pr_liner_not_bridge")
    out = tell(game, note(game, prop))
    (told,) = events(out, "told")
    assert (told["outcome"], line_of(out, "li_er")) == ("owned", words("li_er", "own"))
    assert events(out, "owned") == []  # nothing is handed over
    assert notebook.by_prop(me(game), "pr_liner_looking") is not None
    for topic in ("pr_liner_at_bridge", "pr_liner_looking", "pr_liner_damaged"):
        asked, _ = ask(game, "li_er", topic)
        assert asked["path"] == "belief" and asked["prop"] != "pr_liner_not_bridge", topic
    assert put_to(game, "li_er", prop) == ("faced", words("li_er", "own"))
    index = CAST.index["li_er"]
    assert repute.trust(me(game), index) == 60  # owning up moves no trust


def test_the_item_of_an_owning_up_is_had_no_other_way():
    for person in FULL:
        item = ITEMS[TABLE[person]["yields"]["item"]]
        assert "acquire" not in item
    had = {item["id"] for item in SCRIPT["evidence"] if "acquire" not in item}
    assert had == {TABLE[person]["yields"]["item"] for person in FULL}
    assert not had & {i for ob in SCRIPT["observations"] for i in ob.get("shows", [])}


def test_every_set_of_a_person_a_story_blames_waits_for_the_fourth_day():
    for person in FULL:
        for one in TABLE[person]["own_when"]:
            days = [
                (ITEMS[i]["acquire"].get("since") or 0) // 1440 + 1
                for i in one["items"]
                if i != "account"
            ]
            assert max(days) >= 4, (person, one["items"])


# ---------------------------------------------------------------------------- in public

TEAHOUSE, SON = "p_teahouse", "zhou_dalang"


def own(game: Game, person: str) -> None:
    """Set up the case: ``person`` has owned up to the manager."""
    me(game).setdefault("faces", {}).setdefault(person, {})["owned"] = game.tick


def place_of(game: Game, person: str) -> str:
    return npc_of(game, person)["place"]


def test_once_owned_up_the_eldest_son_keeps_the_evening_at_the_teahouse_until_the_town_knows():
    game, other = slice_game(variant="v_drunk"), slice_game(variant="v_drunk")
    run_to(game, at(4, 16))
    own(game, SON)
    run_to(game, at(4, 16, 55))
    assert place_of(game, SON) != TEAHOUSE
    run_to(game, at(4, 17, 45))
    assert SON in assembly.audience(state_of(game), TEAHOUSE)
    run_to(other, at(4, 17, 45))
    assert place_of(other, SON) != TEAHOUSE  # nobody owned up: the day as it was
    run_to(game, at(4, 19, 30))
    assert place_of(game, SON) != TEAHOUSE
    state_of(game)["goals"]["flags"]["truth_told"] = game.tick  # set up: the town has heard it
    run_to(game, at(5, 17, 45))
    assert place_of(game, SON) != TEAHOUSE


def test_owning_up_after_five_they_go_that_same_evening():
    game = slice_game(variant="v_drunk")
    run_to(game, at(4, 18))
    own(game, SON)
    run_to(game, at(4, 18, 45))
    assert SON in assembly.audience(state_of(game), TEAHOUSE)


@pytest.mark.parametrize("owned_up", [True, False])
def test_a_talk_with_them_lasts_as_their_evening_does(owned_up):
    game = slice_game(variant="v_drunk")
    run_to(game, at(4, 16))
    if owned_up:
        own(game, SON)
    run_to(game, at(4, 17, 30))
    meet(game, SON)
    until = me(game)["talk"]["until"]
    assert until == at(4, 19) if owned_up else until < at(4, 19)


@pytest.mark.parametrize("owned_up", [True, False])
def test_once_owned_up_they_are_called_to_the_hall(owned_up):
    game = talking("zuzhang", seed=seed_of("v_drunk"), day=4, hour=9)
    if owned_up:
        own(game, SON)
    section = me(game)
    section["trust"] = [100] * len(section["trust"])
    section["evidence"].append("e_gengfu_dalang")  # the elder wants some proof in hand
    out = act(game, "entrust", kind="convene")
    assert acks(out) == [("applied", None)]
    (convened,) = events(out, "convened")
    assert (SON in convened["invited"]) is owned_up


def an_evening(variant: str, proof: list[str], owned: str | None) -> Game:
    """The slice at the teahouse at five past six on the fourth evening, with ``proof`` in hand,
    ``owned`` having owned up at four, and the town as the opening left it."""
    game = slice_game(variant=variant)
    run_to(game, at(4, 16))
    if owned:
        own(game, owned)
    run_to(game, at(4, 18, 5))
    put(game, *world_of(game).town.places[TEAHOUSE].door)
    me(game)["evidence"].extend(proof)
    fill(game)
    return game


def grudges(game: Game) -> dict[str, int]:
    social = state_of(game)["social"]
    return {
        head: bonds.value(social, lore(), head, other, bonds.GRUDGE)
        for head, other in (assembly.HEADS, assembly.HEADS[::-1])
    }


def test_the_one_who_owned_up_stands_to_it_before_the_town():
    game = an_evening("v_drunk", ["e_gengfu_dalang"], SON)
    control = an_evening("v_drunk", ["e_gengfu_dalang"], SON)
    del me(control)["faces"][SON]["owned"]  # the same room, and nothing owned
    before, plain_before = grudges(game), grudges(control)
    event, plain = stated(state_it(game)), stated(state_it(control))
    assert event["told"] and plain["told"] and event["named"] == plain["named"]
    assert (event["owned"], plain["owned"]) == (SON, None)
    assert me(game)["public"]["owned"] == SON and "owned" not in me(control)["public"]
    row = next(r for r in event["audience"] if r["npc"] == SON)
    assert row["after"] == "for"
    assert row["reason"] == {key: TABLE[SON]["stand"][key] for key in ("zh", "en")}
    assert event["accepted"] - plain["accepted"] > 1  # more than the one themselves
    dropped = {head: before[head] - grudges(game)[head] for head in before}
    plainly = {head: plain_before[head] - grudges(control)[head] for head in before}
    assert set(dropped.values()) <= {0, assembly.GRUDGE_DROP_OWNED}
    assert set(plainly.values()) <= {0, assembly.GRUDGE_DROP}
    assert sum(dropped.values()) > sum(plainly.values()) > 0, (dropped, plainly)


def test_the_one_who_owned_up_and_is_not_there_changes_nothing():
    game = an_evening("v_boat", ["e_gengfu_boat", "e_boat_scratches"], "old_he")
    control = an_evening("v_boat", ["e_gengfu_boat", "e_boat_scratches"], None)
    assert "old_he" not in assembly.audience(state_of(game), TEAHOUSE)  # still on the way
    event, plain = stated(state_it(game)), stated(state_it(control))
    assert event == plain and event["owned"] is None
    assert "owned" not in me(game)["public"]


# ---------------------------------------------------------------------------- the task cards

BOOK = {task["id"]: task for task in SCRIPT["tasks"]}


def morning(variant: str = "v_flood", day: int = 4) -> Game:
    game = slice_game(variant=variant)
    run_to(game, at(day, 9))
    return game


def hold(game: Game, *items: str) -> None:
    """Set up the case: the manager holds these items, and the tasks look again."""
    me(game)["evidence"].extend(items)
    game._kernel.state["version"] += 1
    idle(game)


def card_of(game: Game, task_id: str) -> dict[str, Any] | None:
    return tasks_of(frame_now(game)).get(task_id)


def next_of(task_id: str, number: int) -> dict[str, str]:
    option = BOOK[task_id]["next"][number]
    return {"zh": option["zh"], "en": option["en"]}


@pytest.mark.parametrize("variant", VARIANTS)
def test_the_card_to_face_them_names_whoever_has_the_most_to_hear(variant):
    game = morning(variant)
    assert card_of(game, "t_face") is None
    hold(game, "e_boat_scratches")
    card = card_of(game, "t_face")
    assert (card["state"], card["next"]) == ("open", next_of("t_face", 0))
    assert card["action"] == {"verb": "talk", "npc": "old_he"}
    hold(game, "e_footprint", "e_gengfu_dalang")
    card = card_of(game, "t_face")  # two items against one
    assert (card["action"]["npc"], card["next"]) == (SON, next_of("t_face", 1))
    hold(game, "e_repair_record")
    assert card_of(game, "t_face")["action"]["npc"] == "old_he"  # two each: the table's order


def test_the_card_names_no_hours_for_someone_who_is_out_on_an_errand():
    game = morning()
    hold(game, "e_boat_scratches")
    usual = card_of(game, "t_face")
    assert usual["action"] == {"verb": "talk", "npc": "old_he"} and usual["window"] is not None
    job = {"npc": "old_he", "kind": "work", "place": "p_bridge", "hours": 1}
    tasks.assign(world_of(game), state_of(game), job)  # set up: a promise sends the person there
    run_to(game, game.tick + 1)
    out = card_of(game, "t_face")  # the button goes to the person, the hours were the boat's
    assert out["action"] == usual["action"] and out["window"] is None
    run_to(game, game.tick + 3 * clock.DAY_TICKS_PER_HOUR)
    assert state_of(game)["tasks"]["queue"] == []
    assert card_of(game, "t_face")["window"] == usual["window"]  # and back at the boat again


def test_the_card_to_face_them_is_done_once_all_is_put_and_opens_again():
    game = morning()
    hold(game, "e_boat_scratches")
    meet(game, "old_he")
    assert put_to(game, "old_he", "pr_boat_scratched")[0] == "faced"
    assert card_of(game, "t_face")["state"] == "done"
    act(game, "leave")
    hold(game, "e_repair_record")
    assert card_of(game, "t_face")["state"] == "open"
    run_to(game, at(5, 18, 1))
    assert card_of(game, "t_face")["state"] == "stale"


def test_owning_up_ends_the_card_to_face_them():
    game = morning("v_boat")
    hold(game, "e_boat_scratches", "e_repair_record", "e_xiaoman_testimony")
    meet(game, "old_he")
    put_to(game, "old_he", "pr_he_repaired")
    assert put_to(game, "old_he", "pr_boat_scratched")[0] == "owned"
    assert card_of(game, "t_face")["state"] == "done"  # the testimony was never put


@pytest.mark.parametrize("person", FULL)
def test_owning_up_ends_the_lead(person):
    """Who did it is known, so the card that sends the manager to the places and the watchman gives
    way to the one that says when to tell the town."""
    game = morning(BLAMED[person][0])
    hold(game, "e_boat_scratches")
    assert card_of(game, "t_how_broke")["state"] == "open"
    own(game, person)
    hold(game, TABLE[person]["yields"]["item"])
    assert card_of(game, "t_how_broke")["state"] == "done"
    assert card_of(game, "t_tell_town")["state"] == "open"


def test_the_lead_is_over_once_the_town_knows():
    game = morning("v_flood")
    assert card_of(game, "t_how_broke")["state"] == "open"
    state_of(game)["goals"]["flags"]["truth_told"] = game.tick  # set up: the town has heard it
    hold(game)
    assert card_of(game, "t_how_broke")["state"] == "done"


def test_the_card_to_face_them_is_over_once_the_town_knows():
    game = morning("v_flood")
    hold(game, "e_boat_scratches")
    assert card_of(game, "t_face")["state"] == "open"
    state_of(game)["goals"]["flags"]["truth_told"] = game.tick  # set up: the town has heard it
    hold(game, "e_footprint")  # something more to put to the other one, which brings nothing back
    assert card_of(game, "t_face")["state"] == "done"


@pytest.mark.parametrize(
    ("person", "day", "number"),
    [("old_he", 5, 0), ("old_he", 4, 1), (SON, 5, 2), (SON, 4, 3)],
)
def test_once_somebody_owned_up_the_card_says_when_and_where_to_tell_it(person, day, number):
    game = morning(BLAMED[person][0], day)
    own(game, person)
    hold(game, "e_boat_scratches", TABLE[person]["yields"]["item"])
    assert card_of(game, "t_tell_town")["next"] == next_of("t_tell_town", number)


def ready(variant: str, owned: str | None, day: int, hour: int, minute: int = 0) -> Game:
    """The slice at this time with the card filled in, ``owned`` having owned up that morning."""
    game = morning(variant, day)
    if owned:
        own(game, owned)
    hold(game, "e_gengfu_dalang", "e_gengfu_boat", "e_boat_scratches")
    fill(game)
    run_to(game, at(day, hour, minute))
    return game


def action_of(game: Game) -> dict[str, Any] | None:
    return card_of(game, "t_tell_town")["action"]


def test_the_walk_to_the_teahouse_waits_for_six_on_the_boatmans_account():
    walk = {"verb": "move", "place": TEAHOUSE}
    assert action_of(ready("v_boat", None, 4, 16, 30)) == walk
    game = ready("v_boat", "old_he", 4, 16, 30)
    assert action_of(game) != walk
    run_to(game, at(4, 18, 5))
    assert action_of(game) == walk


def test_on_the_last_day_the_boatman_is_heard_at_the_hall():
    game = ready("v_boat", "old_he", 5, 9)
    assert action_of(game) == {"verb": "entrust", "npc": "zuzhang", "request": "convene"}
    me(game)["trust"] = [100] * len(me(game)["trust"])
    meet(game, "zuzhang")
    assert acks(act(game, "entrust", kind="convene")) == [("applied", None)]
    act(game, "leave")
    assert action_of(game) == {"verb": "move", "place": "p_clan_hall"}


@pytest.mark.parametrize("owned", [None, SON])
def test_the_statement_is_offered_from_five_once_the_eldest_son_owned_up(owned):
    game = ready("v_drunk", owned, 4, 17, 10)
    put(game, *world_of(game).town.places[TEAHOUSE].door)
    game._kernel.state["version"] += 1
    idle(game)
    speak = {"verb": "speak", "kind": "statement"}
    assert (action_of(game) == speak) is (owned is not None)


# ---------------------------------------------------------------------------- nothing is told away


def observed(out: dict[str, Any], game: Game, person: str) -> tuple[Any, ...]:
    """What the manager can see of one act: the words, the outcome or answer, and trust."""
    came = []
    for event in out["events"]:
        if event["kind"] == "told":
            came.append(("told", event["prop"], event["outcome"]))
        elif event["kind"] == "asked":
            fields = ("topic", "answer", "prop", "source", "entry", "new")
            came.append(("asked", *(event[f] for f in fields)))
        elif event["kind"] == "owned":
            came.append(("owned", event["npc"], event["item"], event["entry"]))
    return (ack(out), line_of(out, person), tuple(came), trust_of(game, person))


def written(game: Game) -> tuple[Any, ...]:
    """The notebook and what is held, without where and when a note was written."""
    rows = [
        (e["prop"], e["note"].split("|")[:5], [hop[:2] for hop in e["trail"]])
        for e in me(game)["notebook"]
    ]
    return (rows, list(me(game)["evidence"]), me(game).get("put"), me(game).get("faces", {}))


class Play:
    """``person`` in a talk in one story, to be played from the same moment again and again."""

    def __init__(self, variant: str, person: str) -> None:
        self.person = person
        self.start = scene(variant, person).snapshot_json()

    def run(self, held: tuple[str, ...], steps: list[tuple[str, str]]) -> tuple[Any, ...]:
        game = Game.from_snapshot_json(self.start)
        me(game)["evidence"].extend(held)
        seen = []
        for kind, what in steps:
            if kind == "ask":
                seen.append(observed(act(game, "ask", topic=what), game, self.person))
            else:  # told, as it is or in another way
                how = "faithful" if kind == "tell" else kind
                out = tell(game, note(game, what), how=how)
                seen.append(observed(out, game, self.person))
        final = written(game)
        faced = {k: {f: v for f, v in s.items() if f != "owned"} for k, s in final[3].items()}
        return (tuple(seen), final[0], final[1], final[2], faced)


def backed(person: str, held: tuple[str, ...]) -> list[str]:
    """The props the items held back that answer for ``person``: the items the table names, and
    any prop of theirs. A note of somebody else is taken as anyone takes it, by what the town has
    heard."""
    entry = TABLE[person]
    named = {i for row in [*entry["shown"], *entry["own_when"]] for i in row["items"]}
    named.add(entry["cleared"]["item"])
    view = lore().book.props
    return list(
        dict.fromkeys(
            p
            for i in held
            for p in ITEMS[i]["supports"]
            if i in named or view[p].arg("who") == person
        )
    )


def told_props(person: str, held: tuple[str, ...]) -> list[str]:
    """What the manager may tell them: what the items back, the deed and the night, their thing
    and the drink, which the town talks of in every story."""
    entry = TABLE[person]
    props = [*backed(person, held), entry["deed"], entry["night"], *_thing_notes(person)]
    if person == "zhou_dalang":
        props += ["pr_dalang_drank", "pr_dalang_not_drank"]
    return list(dict.fromkeys(props))


def both_give(one: str, other: str) -> list[str]:
    return [
        item["id"]
        for item in SCRIPT["evidence"]
        if "acquire" in item and {one, other} <= set(item["real_in"])
    ]


def sequences(person: str, held: tuple[str, ...]) -> list[list[tuple[str, str]]]:
    """Without the account on record and with it: everything told, then told again, then the
    night and the thing asked about."""
    entry = TABLE[person]
    tells = [("tell", p) for p in told_props(person, held)]
    asks = [("ask", t) for t in (entry["night"], "t_rail", *_things(person)[:1])]
    out = [tells + tells[:3] + asks, asks + tells + tells[:3] + asks]
    if len(held) <= 3:  # every order of the items' tellings
        for order in itertools.permutations([("tell", p) for p in backed(person, held)]):
            out.append(list(order))
            out.append([("ask", entry["night"]), *order])
    return out


@pytest.mark.parametrize("pair", list(itertools.combinations(VARIANTS, 2)), ids="-".join)
@pytest.mark.parametrize("person", FULL)
def test_no_story_is_told_away_by_what_they_say(pair, person):
    plays = [Play(variant, person) for variant in pair]
    items = both_give(*pair)
    for size in range(len(items) + 1):
        for held in itertools.combinations(items, size):
            for steps in sequences(person, held):
                one, other = (play.run(held, steps) for play in plays)
                assert one == other, (held, steps)
