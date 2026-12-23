"""The voices of the townsfolk: each person says the fixed words of the town in their own way.

The way is chosen by the person, the kind of line and a tick, with integers only. These tests hold
that choice to what it promises: it is the same every time and in every host, it uses every
variant, a bubble keeps its words while it is on show, and the state never knows the voices are
there. Then they ask the twenty people the same four things, one after the other, and listen to
what each of them says.
"""

import copy
import json
import re

import bridge_driver
import pytest
from bridge_helpers import state_of, step
from dealings_helpers import acks, act, believe, events, know, me, talking, tell, told_event, trust
from voice_helpers import VOICED, bubble, claim_wordings

from lantern_core.api import Game
from lantern_core.cognition.lines import frame_key
from lantern_core.world.bridge import phrases, player, prompts, social, voices
from lantern_core.world.bridge.lore import lore
from lantern_core.world.bridge.voice_data import VOICES

LO = lore()
CODES = sorted(phrases.PHRASES)
FRAMES = ("seen", "heard", "unknown", "own", "guess_own", "guess_heard", "guess_unknown")
# when each is awake and within reach, and has most of an hour before the routine calls them (a
# conversation ends when it does, and the first act of the test takes ten minutes)
HOURS = {
    "zhou_dalang": 11,
    "gengfu": 16,
    "xiao_man": 11,
    "shitou": 9,
    "sishu_xiansheng": 10,
    "zuzhang": 9,
    "zhangfang": 9,
    "miaozhu": 9,
}
NOBODY_KNOWS = "t_honor_light"  # a thing that no townsperson holds anything about
HUB = "cha_laoban"  # whom they send the manager to, and who can send no one else


def pointing(who: str) -> str:
    """The code of what a person says to a question they know nothing of: they name the hub, and
    the hub herself says that she does not know."""
    return "unknown" if who == HUB else "point_hub"


def ways(who: str, code: str) -> list[dict[str, str]]:
    """The ways a person says a fixed line, with the hub named in the lines that point to her."""
    found = voices.variants(who, code)
    named = voices.called(who, HUB)  # as the one who points names her
    return [phrases.named(w, named) for w in found] if code == "point_hub" else found


# ------------------------------------------------------------------------------ the choice


def test_the_mix_is_a_fixed_function_of_three_integers():
    # the same numbers in every host and every process: no hash() of a string, no RNG
    assert voices.mix("li_laotai", "line:unknown", 0) == 42475618
    assert voices.mix("cha_laoban", "line:unknown", 0) == 2454150170
    assert voices.mix("old_he", "line:busy", 1234) == 1308056160
    assert voices.mix("zuzhang", "line:elder_yes", 9999) == 132457714
    assert voices.mix("xiao_man", "frame:seen", 70) == 2920066377
    assert voices.mix("zhangfang", "frame:guess_heard", 10350) == 3633817707
    assert [voices.choose("xiao_man", "frame:seen", 70, n) for n in (1, 2, 3, 5, 7)] == [
        0,
        1,
        0,
        2,
        4,
    ]


def test_nothing_but_integers_goes_in_or_comes_out_and_nothing_is_drawn():
    for tick in (0, 1, 59, 2070, 10_349):
        value = voices.mix("gengfu", "line:timeout", tick)
        assert type(value) is int and 0 <= value < 2**32
        assert voices.choose("gengfu", "line:timeout", tick, 2) in (0, 1)
    assert not {"random", "rng", "Pcg32"} & set(vars(voices))  # not a thing the module can reach


def test_the_same_three_things_make_the_same_choice_in_any_order():
    keys = [(p, voices.LINE + c, t) for p in VOICED for c in CODES for t in range(0, 60, 11)]
    forward = {key: voices.choose(*key, 2) for key in keys}
    backward = {key: voices.choose(*key, 2) for key in reversed(keys)}
    assert forward == backward and len(forward) == len(keys)


def test_every_variant_of_every_line_and_frame_of_every_person_is_used():
    for person in VOICED:
        for code in CODES:
            used = {voices.choose(person, voices.LINE + code, t, 2) for t in range(200)}
            assert used == {0, 1}, (person, code)
        for key in FRAMES:
            used = {voices.choose(person, voices.FRAME + key, t, 2) for t in range(200)}
            assert used == {0, 1}, (person, key)


def test_the_two_variants_share_the_ticks_about_evenly():
    counts = [0, 0]
    for person in VOICED:
        for code in CODES:
            for tick in range(0, 400, 3):
                counts[voices.choose(person, voices.LINE + code, tick, 2)] += 1
    assert abs(counts[0] - counts[1]) < sum(counts) // 50  # within two in a hundred


def test_the_choice_changes_with_the_person_with_the_kind_and_with_the_tick():
    by_person = {voices.choose(p, "line:unknown", 100, 2) for p in VOICED}
    by_kind = {voices.choose("li_er", voices.LINE + c, 100, 2) for c in CODES}
    by_tick = {voices.choose("li_er", "line:unknown", t, 2) for t in range(100, 140)}
    assert by_person == by_kind == by_tick == {0, 1}


def test_a_person_without_a_voice_speaks_the_plain_words():
    assert not voices.has_voice("stranger") and voices.has_voice("old_he")
    assert voices.phrase("stranger", "busy", 5) == phrases.phrase("busy")
    assert voices.variants("stranger", "busy") == [phrases.phrase("busy")]
    assert voices.frame("stranger", "seen", 5) is None and voices.hedges("stranger") is None
    with pytest.raises(KeyError):
        voices.phrase("old_he", "no_such_code", 5)
    with pytest.raises(KeyError):
        voices.variants("stranger", "no_such_code")


def test_what_a_person_tells_is_worded_in_their_frame_and_hedged_in_their_words():
    prop = LO.book.props["pr_liner_at_bridge"]
    for person in ("cha_laoban", "old_he", "zuzhang"):
        for pick in (0, 1, 2, 3):
            for source in ("self_seen", "unknown", "zhou_huoji", person):
                for modality in ("assert", "speculate"):
                    said = voices.claim_words(prop, modality, source, person, pick, 77)
                    assert said in claim_wordings(prop, modality, source, person, pick)
    guess = [
        voices.claim_words(prop, "speculate", "self_seen", "cha_laoban", pick, 0) for pick in (0, 1)
    ]
    hedges = VOICES["cha_laoban"]["hedges"]
    assert [hedges["en"][0] in g["en"] for g in guess] == [True, False]
    assert [hedges["en"][1] in g["en"] for g in guess] == [False, True]
    assert frame_key("speculate", "unknown", "x") == "guess_unknown"


# ------------------------------------------------------------------------------ every code, said


@pytest.mark.parametrize("code", CODES)
def test_every_fixed_line_is_made_in_the_voice_of_the_one_who_says_it(code):
    for who in ("cha_laoban", "old_he", "zuzhang", "shitou"):
        seen = set()
        for until in range(100, 140):
            words = voices.phrase(who, code, until)
            assert words in voices.variants(who, code) and words != phrases.phrase(code)
            seen.add(json.dumps(words, sort_keys=True, ensure_ascii=False))
        assert len(seen) == 2  # both of their ways of saying it were used


def test_the_frame_makes_a_line_on_show_from_the_state_alone():
    game = talking("cha_laoban")
    state = state_of(game)
    for code in CODES:
        line = ["cha_laoban", game.tick + 60, "text", code, ""]
        assert player.words(state, line) == voices.phrase("cha_laoban", code, game.tick + 60)
    with pytest.raises(KeyError):
        player.words(state, ["cha_laoban", 5, "text", "no_such_code", ""])


# ------------------------------------------------------------------------------ twenty people


# what the manager and the person have both seen: the boatman has an answer of his own to his boat
SEEN = {"old_he": "pr_liner_at_bridge"}


def scene(who: str) -> tuple[Game, str]:
    """``who`` in a conversation with the manager, who has seen a thing that ``who`` has seen too.
    The game and the id of the entry."""
    game = talking(who, hour=HOURS.get(who, 8))
    trust(game, who, 40)
    prop = SEEN.get(who, "pr_boat_scratched")
    entry = know(game, prop)
    believe(game, who, prop, 90, "saw")
    return game, entry["id"]


@pytest.fixture(scope="module")
def heard():
    """``{person: {code: words}}``: what each of the twenty says when the same four things are
    asked, told or left to run out on them."""
    out: dict[str, dict[str, dict[str, str]]] = {}
    for who in VOICED:
        game, entry = scene(who)
        snapshot = game.snapshot_json()
        words: dict[str, dict[str, str]] = {}
        # asked about something that nobody knows anything of
        fork = Game.from_snapshot_json(snapshot)
        result = act(fork, "ask", topic=NOBODY_KNOWS)
        (asked,) = events(result, "asked")
        assert asked["answer"] == "ignorant"
        words[pointing(who)] = bubble(result, who)
        # told what they know already
        fork = Game.from_snapshot_json(snapshot)
        result = tell(fork, entry, "as_seen")
        assert told_event(result)["outcome"] == "knew"
        words["knew"] = bubble(result, who)
        # asked to lend the bamboo: only Granny Li has any to lend, and she has a condition
        fork = Game.from_snapshot_json(snapshot)
        result = act(fork, "entrust", kind="lend")
        assert acks(result)[0][0] == "rejected"
        words["hard_hc_li_bamboo" if who == "li_laotai" else "cannot"] = bubble(result, who)
        # asked until their routine calls them away (the world stands still between the acts)
        fork = Game.from_snapshot_json(snapshot)
        result = act(fork, "ask", topic="p_bridge")
        while not events(result, "talk_end"):
            result = act(fork, "ask", topic="p_bridge") if fork.paused else step(fork)
        words["timeout"] = bubble(result, who)
        out[who] = words
    return out


@pytest.mark.parametrize("who", VOICED)
def test_each_person_says_it_in_a_voice_that_is_theirs_and_not_the_plain_one(who, heard):
    assert set(heard[who]) == {
        pointing(who),
        "knew",
        "timeout",
        "hard_hc_li_bamboo" if who == "li_laotai" else "cannot",
    }
    for code, words in heard[who].items():
        assert words in ways(who, code), (who, code, words)
        plain = phrases.phrase(code)
        if code == "point_hub":
            plain = phrases.named(plain, lore().names[HUB])
        assert words != plain


@pytest.mark.parametrize("code", ["point_hub", "knew", "timeout", "cannot"])
def test_two_people_asked_the_same_thing_answer_in_different_words(code, heard):
    texts = {who: heard[who][code] for who in VOICED if code in heard[who]}
    assert len(texts) >= 19
    for lang in ("zh", "en"):
        said_by: dict[str, list[str]] = {}
        for who, words in texts.items():
            said_by.setdefault(words[lang], []).append(who)
        twins = {text: who for text, who in said_by.items() if len(who) > 1}
        assert not twins, (code, lang, twins)


@pytest.mark.parametrize("who", VOICED)
def test_no_other_voice_has_a_word_of_this_ones_fixed_lines(who):
    mine = {
        (code, lang): {v[lang] for v in VOICES[who]["lines"][code]}
        for code in CODES
        for lang in ("zh", "en")
    }
    for other in VOICED:
        if other == who:
            continue
        for (code, lang), texts in mine.items():
            theirs = {v[lang] for v in VOICES[other]["lines"][code]}
            assert not texts & theirs, (who, other, code, lang)


# ------------------------------------------------------------------------------ the state


def run(ticks: int):
    """The scripted game of the cross-host driver to ``ticks``: the state hash and the outputs of
    every call."""
    driver = bridge_driver.Driver(restores=False)
    hashes, outputs = [], []
    while driver.game.tick < ticks:
        _, out = driver.call()
        hashes.append(driver.game.hash())
        outputs.append(out)
    return hashes, outputs


def unworded(out: dict) -> str:
    """The outputs of a call, without the words of the bubbles and those of the answers."""
    masked = copy.deepcopy(out)
    for shown in masked["frame"]["bubbles"]:
        shown["text"] = None
    for event in masked["events"]:
        if event["kind"] == "replied":
            event["text"] = None
    return json.dumps(masked, sort_keys=True)


def answers(outputs: list[dict]) -> list[tuple[str, dict[str, str]]]:
    """Who the manager talked to, and the words over their head, in every call of a conversation."""
    return [
        (talk["npc"], b["text"])
        for o in outputs
        if (talk := o["frame"]["player"]["talk"])
        for b in o["frame"]["bubbles"]
        if b["npc"] == talk["npc"]
    ]


def test_the_state_does_not_know_there_are_voices(monkeypatch):
    # a request holds the names the asked person uses for others (``prompts.calls_note``): that is
    # held by test_bridge_calls, and what is compared here is the words and the world
    monkeypatch.setattr(prompts, "calls_note", lambda person: "")
    with monkeypatch.context() as patch:
        patch.setattr(voices, "VOICES", {})  # everyone speaks the plain words again
        voices.claim_words.cache_clear()
        plain_hashes, plain_out = run(900)
    voices.claim_words.cache_clear()
    hashes, out = run(900)
    assert len(hashes) == len(plain_hashes) == 901  # the call that opens a talk simulates no tick
    assert hashes == plain_hashes  # the state is the same after every call
    assert [unworded(o) for o in out] == [unworded(o) for o in plain_out]  # and so is all else
    said = [(b["npc"], b["text"]) for o in out for b in o["frame"]["bubbles"]]
    plain = [(b["npc"], b["text"]) for o in plain_out for b in o["frame"]["bubbles"]]
    assert len(said) == len(plain) > 100 and said != plain  # only the words are not
    assert len(answers(out)) == len(answers(plain_out)) > 20  # the manager was answered in them
    assert answers(out) != answers(plain_out)
    voices.claim_words.cache_clear()


def test_a_bubble_does_not_change_its_words_while_it_is_on_show(monkeypatch):
    """Every line the state holds on show, the manager's partner's or a neighbour's, is worded the
    same in every frame it is in. (The manager hears every telling here: what is out of earshot
    has no words to compare, and a test of the hearing is in ``test_bridge_information``.)"""
    monkeypatch.setattr(social, "near", lambda state, who: True)
    driver = bridge_driver.Driver(restores=False)
    wording: dict[tuple, set[str]] = {}
    while driver.game.tick < 2900:
        _, out = driver.call()
        world, now = state_of(driver.game), driver.game.tick
        shown = {b["npc"]: json.dumps(b["text"], sort_keys=True) for b in out["frame"]["bubbles"]}
        line = world["player"]["line"]
        spoken = bool(line) and line[1] > now
        if spoken:
            wording.setdefault(("player", *line), set()).add(shown[line[0]])
        for npc, until, claim in world["social"]["bubbles"]:
            if until > now and not (spoken and line[0] == npc):
                wording.setdefault(("social", npc, until, claim), set()).add(shown[npc])
    assert sum(1 for key in wording if key[0] == "player") >= 4
    assert sum(1 for key in wording if key[0] == "social") >= 30
    assert {key: texts for key, texts in wording.items() if len(texts) != 1} == {}


def test_the_words_come_from_the_state_so_a_restored_game_says_the_same_things():
    game = talking("zhou_niangzi")
    before = bubble(act(game, "ask", topic=NOBODY_KNOWS), "zhou_niangzi")
    restored = Game.from_snapshot_json(game.snapshot_json())
    after = bubble(step(restored), "zhou_niangzi")
    pointing_to = phrases.named(
        voices.phrase("zhou_niangzi", "point_hub", me(game)["talk"]["until"]),
        voices.called("zhou_niangzi", "cha_laoban"),
    )  # she knows nothing of it, and sends the manager to the teahouse
    assert after == before == pointing_to


# ---------------------------------------------------------------- the composed answers, read whole

PROPS = dict(lore().book.props.items())
GUESSES = ("speculate",)
TELLERS = ("cha_laoban", "zhou_niangzi")  # someone who told the speaker, never the speaker


def every_wording(prop_id: str, speaker: str) -> list[dict[str, str]]:
    """Every way ``speaker`` can word the prop: each frame, told, seen, worked out and guessed, each
    hedge, and the rival account."""
    prop = PROPS[prop_id]
    teller = TELLERS[0] if speaker != TELLERS[0] else TELLERS[1]
    out = []
    for modality, sources in (
        ("assert", ("self_seen", "unknown", speaker, teller)),
        ("speculate", ("self_seen", "unknown", teller)),
    ):
        for source in sources:
            for pick in (0, 1):
                out += claim_wordings(prop, modality, source, speaker, pick=pick)
    for variant in VOICES[speaker]["frames"]["rival"]:
        out.append(
            lore().lines.rival(
                prop, voices.names_for(speaker), teller=teller, speaker=speaker, frame=variant
            )
        )
    return out


@pytest.mark.parametrize("speaker", VOICED)
def test_a_sentence_with_its_own_shi_says_shi_once(speaker):
    """渡船是老何的 and 栏杆是秋汛冲坏的 are never said after 说是 or a hedge in 是."""
    for prop_id in ("pr_he_owns_boat", "pr_flood_damaged"):
        for said in every_wording(prop_id, speaker):
            assert not re.search(r"是(渡船|栏杆)是", said["zh"]), (speaker, said["zh"])


@pytest.mark.parametrize("speaker", VOICED)
def test_a_guessed_motive_does_not_say_the_hedge_of_its_line_again(speaker):
    """The motive of a guess the speaker hedges is said in their other hedge, and a person's two
    hedges are two words (not 兴许是 and 许是)."""
    one, other = (h.removesuffix("是") for h in VOICES[speaker]["hedges"]["zh"][:2])
    assert one not in other and other not in one, (speaker, one, other)
    prop = PROPS["pr_li_damaged_jealous"]
    for pick, (line_hedge, motive_hedge) in enumerate(((one, other), (other, one))):
        for said in claim_wordings(prop, "speculate", "self_seen", speaker, pick=pick):
            (motive,) = [
                sentence for sentence in said["zh"].split("。") if "是眼红人家出风头" in sentence
            ]
            assert motive.startswith(motive_hedge) and line_hedge in said["zh"], (speaker, said)


@pytest.mark.parametrize("speaker", VOICED)
def test_a_person_says_the_bridge_and_the_water_as_people_do(speaker):
    for prop_id in ("pr_liner_at_bridge", "pr_he_under_bridge", "pr_flooded", "pr_gengfu_round"):
        for said in every_wording(prop_id, speaker):
            assert "在石桥" not in said["zh"] and "桥下的水面" not in said["zh"], said["zh"]
            assert "Water Beneath" not in said["en"] and "Stone Bridge" not in said["en"], said
    flood = lore().lines.statement(PROPS["pr_flooded"], lore().names)
    assert flood == {
        "zh": "这几天桥下的水涨了",
        "en": "the river under the bridge rose over the past few days",
    }


def test_the_one_who_told_it_is_themself_in_what_they_told():
    for speaker in VOICED:
        if speaker == "zhou_dalang":
            continue
        for said in claim_wordings(PROPS["pr_dalang_at_home"], "assert", "zhou_dalang", speaker):
            assert "自己" in said["zh"] and said["zh"].count("大郎") <= 1, (speaker, said["zh"])
            assert "they were at home" in said["en"].lower(), (speaker, said["en"])


def test_a_family_says_we_the_boatman_is_old_he_and_the_lantern_maker_says_li_er():
    for speaker in ("li_laotai", "li_da", "li_er", "shitou", "li_xiaomei"):
        said = voices.claim_words(PROPS["pr_li_damaged"], "assert", "cha_laoban", speaker, 0, 0)
        assert "出事那晚我们家把栏杆弄坏了" in said["zh"], said
        assert "our family" in said["en"].lower(), said
    for speaker in VOICED:
        if speaker == "old_he":
            continue
        said = voices.claim_words(PROPS["pr_boat_damaged"], "assert", "unknown", speaker, 0, 0)
        assert "船夫老何" not in said["zh"] and "老何" in said["zh"], (speaker, said["zh"])
    said = voices.claim_words(
        PROPS["pr_liner_at_bridge"], "assert", "unknown", "zhadeng_shifu", 0, 0
    )
    assert "出事那晚李二在桥边" in said["zh"] and "二郎" not in said["zh"]


def test_what_was_set_straight_is_said_in_two_sentences_what_was_seen_first():
    said = voices.claim_words(PROPS["pr_set_straight"], "assert", "cha_laoban", "zuzhang", 1, 0)
    assert "周家伙计只说在桥边见过李二。这句原话已当众核实。" in said["zh"]
    for speaker in VOICED:
        for wording in every_wording("pr_set_straight", speaker):
            assert "it it" not in wording["en"] and "made clear in public that" not in wording["en"]


def test_what_the_whole_town_knows_is_said_as_that():
    for speaker in VOICED:
        said = voices.claim_words(PROPS["pr_he_owns_boat"], "assert", "self_seen", speaker, 0, 0)
        assert said in claim_wordings(PROPS["pr_he_owns_boat"], "assert", "self_seen", speaker)
        assert "亲眼" not in said["zh"], (speaker, said["zh"])


def test_an_account_of_ones_own_actions_is_in_the_first_person():
    for tick in range(8):
        mended = voices.claim_words(
            PROPS["pr_he_repaired"], "assert", "self_seen", "old_he", 0, tick
        )
        assert mended == {
            "zh": "出事第二天一早，我就把渡船修好了。",
            "en": "I mended the boat first thing the next morning.",
        }
        denied = voices.claim_words(
            PROPS["pr_dalang_not_drank"], "assert", "self_seen", "zhou_dalang", 0, tick
        )
        assert denied["zh"] == "出事那晚，我没在酒肆喝酒。"
        assert denied["en"] == "I was not drinking at the Tavern that night."
        looking = voices.claim_words(
            PROPS["pr_liner_looking"], "assert", "self_seen", "li_er", 0, tick
        )
        assert looking["zh"] == "出事那晚，我在桥边找灯笼。灯笼掉进水里了。"
        assert "looking for the lantern" in looking["en"]
        # A different source still calls for the speaker's own reporting frame.
        for source, modality in (
            ("unknown", "assert"),
            ("mujiang", "assert"),
            ("self_seen", "speculate"),
        ):
            assert (
                voices.claim_words(PROPS["pr_he_repaired"], modality, source, "old_he", 0, tick)
                != mended
            )


def test_hearing_the_clarification_does_not_make_you_a_witness_at_the_bridge():
    def heard(person):
        return voices.claim_words(PROPS["pr_set_straight"], "assert", "self_seen", person, 0, 0)

    assert heard("mujiang") == {
        "zh": "核对原话时，我也在场。周家伙计只说在桥边见过李二。",
        "en": "I was there when we checked the account. "
        "Zhou's Clerk only reported seeing Li Er at the bridge.",
    }
    assert "见过我" in heard("li_er")["zh"] and "seeing me" in heard("li_er")["en"]
    assert "小的只说" in heard("zhou_huoji")["zh"]
    for person in VOICED:
        assert "亲眼" not in heard(person)["zh"]
        assert "lantern" not in heard(person)["en"].lower()
