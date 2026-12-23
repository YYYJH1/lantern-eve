"""What was seen is passed on in the words of the one who saw it (``world/bridge/retold.py``).

The child saw a boat strike the railing and the watchman saw somebody poling a boat, and neither
could say who it was. The props of what they saw name the boatman. These tests go two and three
hands on from them, through the notebook, a neighbour's answer, a card, the paper and what a model
is given, and find the witness's words and no name, until somebody makes a story of their own of it.
"""

from __future__ import annotations

import dataclasses
import json

import pytest
from agenda_helpers import slice_game
from bridge_helpers import at, run_to, state_of
from dealings_helpers import believe, know, talking, tell
from player_helpers import act, add_telling, me, seed_of, silence

from lantern_core.api import Game
from lantern_core.cognition.beliefs import SELF_SEEN, Belief, Claim
from lantern_core.world.bridge import (
    assembly,
    notebook,
    notes,
    offers,
    overhear,
    prompts,
    recall,
    retold,
    speech,
    voices,
)
from lantern_core.world.bridge.lore import lore

LO = lore()
BOOK = LO.book.props
BOAT, POLE, DALANG, FLOOD, LI_ER = (
    "pr_boat_damaged",
    "pr_he_under_bridge",
    "pr_dalang_at_bridge",
    "pr_flood_damaged",
    "pr_liner_damaged",
)
NAMES = ("老何", "Boatman He", "Old He")
STRUCK = {"zh": "那晚有条船撞上了桥栏", "en": "a boat struck the railing that night"}


def text_of(value) -> str:
    return json.dumps(value, ensure_ascii=False)


def nameless(value) -> bool:
    return not any(name in text_of(value) for name in NAMES)


def said(out, person: str) -> dict[str, str]:
    (found,) = [b["text"] for b in out["frame"]["bubbles"] if b["npc"] == person]
    return found


def turn_to(game, person: str) -> None:
    """The talk goes on with somebody else, in the same minute."""
    me(game)["talk"]["npc"] = person


def passed_on(game, prop: str, *people: str, path: str = "belief", op: str | None = None) -> None:
    """``people`` told it one to the next, each naming the one before, and the first of them saw
    what the prop was made from. The last telling is by ``path``."""
    social = state_of(game)["social"]
    if prop not in BOOK:
        social["props"][prop] = notes.encode_prop(
            dataclasses.replace(BOOK[BOAT], id=prop, motive="on_purpose", parent=BOAT, op=op)
        )
    seen = prop if path == "belief" else BOAT
    believe(game, people[0], seen, source="saw")
    for number, (speaker, listener) in enumerate(zip(people, people[1:], strict=False)):
        last = number == len(people) - 2
        said_of = prop if last else seen
        source = SELF_SEEN if number == 0 else people[number - 1]
        claim_id = f"c{900 + number}"
        claim = Claim(
            claim_id, speaker, (listener,), said_of, "assert", source, game.tick,
            path if last else "belief", op=op if last else None,
        )  # fmt: skip
        social["claims"][claim_id] = notes.encode_claim(claim)
        believe(game, listener, said_of, 85, "heard", speaker, source, number + 1, claim_id)


def v_boat(person: str, **when):
    game = talking(person, seed=seed_of("v_boat"), **when)
    section = me(game)
    section["trust"] = [100] * len(section["trust"])
    return game


# ---------------------------------------------------------------------------- the words


def test_every_account_says_the_same_in_both_languages_as_a_clause():
    for words in (*retold.SEEN.values(), *retold.FOUND.values()):
        zh, en = words
        assert not zh.endswith("。") and not en.endswith(".")
        assert ("{who}" in zh) == ("{who}" in en)
        assert en[0].islower() or en.startswith("{who}")


def test_who_saw_a_boat_and_nobody_in_it_gives_no_name():
    for prop, witness in retold.UNNAMED.items():
        assert BOOK[prop].arg("who") == "old_he"
        zh, en = retold.SEEN[witness, prop]
        assert nameless((zh, en)) and "{who}" not in zh and "{who}" not in en


def test_a_name_in_an_account_is_left_to_the_one_who_says_it():
    """Neighbours call each other by names of their own, so no account has the name written in."""
    pairs = [(a, b) for a in LO.people for b in LO.people if a != b]
    names = {name for a, b in pairs for name in voices.called(a, b).values()}
    assert {"老何", "Boatman He", "大郎"} <= names
    for words in (*retold.SEEN.values(), *retold.FOUND.values()):
        assert not [name for name in names if any(name in clause for clause in words)], words


# ---------------------------------------------------------------------------- what is repeated


@pytest.mark.parametrize(
    ("witness", "day", "hour", "prop"),
    [("xiao_man", 3, 18, BOAT), ("xiao_man", 3, 18, POLE), ("gengfu", 4, 16, POLE)],
)
def test_who_is_told_repeats_what_the_witness_said(witness, day, hour, prop):
    game = v_boat(witness, day=day, hour=hour)
    out = act(game, "entrust", kind="testify", target="", cite=[])
    entry = notebook.by_prop(me(game), prop)
    (note,) = [row["text"] for row in out["frame"]["notebook"] if row["id"] == entry["id"]]
    turn_to(game, "zuzhang")
    tell(game, entry["id"])
    out = act(game, "ask", topic=prop)
    answer = said(out, "zuzhang")
    assert nameless(answer)
    assert note["zh"].rstrip("。") in answer["zh"]
    assert note["en"][1:] in answer["en"]  # (the first letter is a capital in the notebook)
    cards = {card["id"]: card["stance"] for card in out["frame"]["cards"]}
    for person in (witness, "zuzhang"):
        assert nameless(cards.get(person))


@pytest.mark.parametrize("how", ["faithful", "as_seen"])
def test_the_manager_who_says_they_saw_it_themselves_adds_no_name(how):
    game = v_boat("xiao_man", day=3, hour=18)
    act(game, "entrust", kind="testify", target="", cite=[])
    entry = notebook.by_prop(me(game), BOAT)
    turn_to(game, "zuzhang")
    tell(game, entry["id"], how=how)
    assert STRUCK["zh"] in said(act(game, "ask", topic=BOAT), "zuzhang")["zh"]


def test_three_hands_on_it_is_still_a_boat_and_so_is_the_note():
    game = v_boat("zhou_zhanggui")
    passed_on(game, BOAT, "xiao_man", "zhangfang", "zhou_zhanggui")
    out = act(game, "ask", topic="t_rail")
    answer = said(out, "zhou_zhanggui")
    assert STRUCK["zh"] in answer["zh"] and STRUCK["en"] in answer["en"]
    assert nameless(answer)
    entry = notebook.by_prop(me(game), BOAT)
    assert entry["seen_by"] == ["xiao_man", BOAT]
    (row,) = [row for row in out["frame"]["notebook"] if row["id"] == entry["id"]]
    assert row["text"] == {"zh": STRUCK["zh"] + "。", "en": "A boat struck the railing that night."}
    tells = [offer for offer in offers.tell(state_of(game)) if offer["id"].startswith(entry["id"])]
    assert tells and all(nameless(offer) for offer in tells)
    turn_to(game, "li_laotai")  # and from the manager on
    tell(game, entry["id"])
    assert nameless(said(act(game, "ask", topic=BOAT), "li_laotai"))


def test_what_the_manager_overhears_is_written_down_as_it_was_said():
    game = v_boat("mujiang")
    passed_on(game, BOAT, "xiao_man", "zhangfang", "zhou_zhanggui")
    claim, entry, new = overhear.take_in(state_of(game), "c901")
    assert new and claim.speaker == "zhangfang" and entry["seen_by"] == ["xiao_man", BOAT]
    assert nameless(notebook.record_text(BOOK[BOAT], entry))


def test_the_bubble_of_a_neighbour_says_what_was_seen():
    game = v_boat("zhou_zhanggui")
    passed_on(game, BOAT, "xiao_man", "zhangfang", "zhou_zhanggui")
    add_telling(game, notes.decode_claim("c901", state_of(game)["social"]["claims"]["c901"]))
    bubbles = json.loads(game.step("[]"))["frame"]["bubbles"]
    (words,) = [b["text"] for b in bubbles if b["npc"] == "zhangfang"]
    assert STRUCK["zh"] in words["zh"] and STRUCK["en"] in words["en"] and nameless(words)


def test_a_person_the_witness_knew_is_called_what_the_speaker_calls_them():
    game = talking("zhou_erlang", seed=seed_of("v_drunk"), day=2)
    passed_on(game, DALANG, "gengfu", "cha_laoban", "zhou_erlang")
    answer = said(act(game, "ask", topic="zhou_dalang"), "zhou_erlang")
    assert "我哥那晚脚步不稳，摇摇晃晃地上了桥" in answer["zh"]
    assert "my brother staggered onto the bridge that night" in answer["en"]


def test_what_the_manager_found_is_told_as_a_thing_found():
    game = talking("li_laotai", seed=seed_of("v_drunk"))
    entry = know(game, DALANG)
    tell(game, entry["id"])
    answer = said(act(game, "ask", topic=DALANG), "li_laotai")
    assert "断栏旁留着一枚鞋印" in answer["zh"]
    assert "there is a shoeprint beside the broken railing" in answer["en"]


# ---------------------------------------------------------------------------- another story


def test_a_motive_that_was_added_on_the_way_is_said_after_what_was_seen():
    game = v_boat("zhou_zhanggui")
    child = f"{BOAT}__sh"
    passed_on(game, child, "xiao_man", "zhangfang", "zhou_zhanggui", path="mutation", op="sharpen")
    answer = said(act(game, "ask", topic="t_rail"), "zhou_zhanggui")
    assert STRUCK["zh"] + "。" in answer["zh"] and "故意" in answer["zh"]
    assert STRUCK["en"] + "." in answer["en"] and "on purpose" in answer["en"]
    assert nameless(answer)


def test_a_story_of_somebody_else_is_theirs_and_keeps_its_name():
    """Who was under the bridge becomes who broke the railing: a conclusion, said as one."""
    concluded = dataclasses.replace(
        BOOK[BOAT], id="pr_he_under_bridge__as", parent=POLE, op="assimilate", motive=None
    )
    prop, words = retold.worded(concluded, ("gengfu", POLE))
    assert words is None and prop == concluded


def test_what_is_known_by_name_is_said_by_name():
    """The boatman knows whose boat it was, and so does whoever heard it said in public."""
    game = v_boat("old_he")
    world = state_of(game)
    assert retold.account(world, "old_he", BOOK[BOAT]) == (BOOK[BOAT], None)
    from lantern_core.kernel import Ctx
    from lantern_core.world.bridge.sim import Sim

    sim = Sim(game._kernel.world, Ctx(game._kernel))
    assembly.take_in_truth(sim, "mujiang", "v_boat")
    assert retold.account(world, "mujiang", BOOK[BOAT]) == (BOOK[BOAT], None)
    assert "老何" in notebook.held_words(world, "mujiang", BOOK[BOAT])["zh"]


def test_what_nobody_can_be_asked_about_is_said_as_a_witness_would():
    game = v_boat("mujiang")
    believe(game, "mujiang", BOAT, 40, "street")
    prop, words = retold.account(state_of(game), "mujiang", BOOK[BOAT])
    assert words == (STRUCK["zh"], STRUCK["en"]) and prop.motive is None
    believe(game, "mujiang", FLOOD, 40, "street")
    assert retold.account(state_of(game), "mujiang", BOOK[FLOOD]) == (BOOK[FLOOD], None)


# ---------------------------------------------------------------------------- the paper, a model


def test_the_paper_prints_the_boat_of_the_street_s_story_without_a_name():
    from test_bridge_accounts import CROWD, MORNING, aloud_by, give_out, item_of, the_paper

    game = slice_game(variant="v_boat")
    section = state_of(game)["weather"]
    section["plan"], section["kind"] = ["clear"] * len(section["plan"]), "clear"
    run_to(game, MORNING)
    passed_on(game, BOAT, "xiao_man", CROWD[4])
    tick = at(1, 15)
    give_out(game, {**aloud_by(CROWD[:3], LI_ER, tick), **aloud_by(CROWD[3:], BOAT, tick)})
    silence(game)
    item = item_of(the_paper(game))
    assert STRUCK["zh"] in item["text"]["zh"] and STRUCK["en"] in item["text"]["en"]
    assert nameless(item)


def test_a_model_is_given_no_name_that_the_person_was_not_given():
    game = v_boat("zuzhang")
    passed_on(game, BOAT, "xiao_man", "zuzhang")
    world, tick = state_of(game), game.tick + 1
    (fact,) = [f for f in recall.facts(world, "zuzhang", tick, topic=(BOAT,)) if f.prop == BOAT]
    assert nameless(fact.text) and STRUCK["zh"] in fact.text["zh"]
    belief = notes.store(world["social"], "zuzhang").get(BOAT)
    notes.hold(world["social"], dataclasses.replace(belief, tick=game.tick))
    assert nameless(prompts.lately(world, "zuzhang", tick))
    voice = speech.BridgeVoice(world, "zuzhang", tick, 0)
    words = voice.claim(BOOK[BOAT], "assert", "xiao_man")
    assert STRUCK["zh"] in words["zh"] and nameless(words)


# ---------------------------------------------------------------------------- the state


def test_a_note_heard_from_the_witness_keeps_no_more_than_before():
    game = v_boat("xiao_man", day=3, hour=18)
    act(game, "entrust", kind="testify", target="", cite=[])
    assert all("seen_by" not in entry for entry in me(game)["notebook"])


def test_a_restored_game_words_it_the_same():
    game = v_boat("zhou_zhanggui")
    passed_on(game, BOAT, "xiao_man", "zhangfang", "zhou_zhanggui")
    act(game, "ask", topic="t_rail")
    twin = Game.from_snapshot_json(game.snapshot_json())
    assert twin.hash() == game.hash()
    ours, theirs = (json.loads(one.step("[]"))["frame"] for one in (game, twin))
    assert ours["notebook"] == theirs["notebook"] and ours["bubbles"] == theirs["bubbles"]


def test_nobody_in_a_town_left_to_itself_puts_a_name_to_the_boat():
    """Five days of talk between neighbours in the story of the boat: whoever tells of the railing
    or of the figure in the boat says what was seen."""
    game = talking("li_da", seed=seed_of("v_boat"), day=5, hour=12)
    world = state_of(game)
    social = world["social"]
    props = notes.PropView(notes.made_props(social), BOOK)
    told = 0
    for claim_id in social["claims"]:
        claim = notes.decode_claim(claim_id, social["claims"][claim_id])
        prop, words = retold.account(world, claim.speaker, props[claim.prop])
        if words is None or claim.prop.split("__")[0] not in retold.UNNAMED:
            continue
        told += 1
        assert nameless(
            voices.claim_words(
                prop, claim.modality, claim.claimed_source, claim.speaker, 1, claim.tick, words
            )
        )
    assert told


def test_a_belief_with_no_telling_behind_it_is_said_as_the_prop_says_it():
    game = v_boat("mujiang")
    notes.hold(
        state_of(game)["social"],
        Belief("mujiang", BOAT, "assert", 80, "heard", "xiao_man", SELF_SEEN, 1, 1, None),
    )
    assert retold.account(state_of(game), "mujiang", BOOK[BOAT]) == (BOOK[BOAT], None)
