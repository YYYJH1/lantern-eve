"""The contract of a reply, apart from any game: how the JSON is read, how a line is searched for
words, and what an act is made of."""

from __future__ import annotations

import json

import pytest
from cog_world import REGISTRY, TABLES

from lantern_core.cognition._fields import ShapeError
from lantern_core.cognition.beliefs import BeliefStore
from lantern_core.cognition.contract import (
    ERROR_TYPES,
    MAX_ACTS,
    MAX_TAIL,
    PICKED,
    ContractError,
    Features,
    Gated,
    Offer,
    Reply,
    Script,
    Speaker,
    carried,
    line_errors,
    mentioned,
    parse,
    repeats,
    tail,
)
from lantern_core.cognition.lexicon import (
    CLASSES,
    CONDITION,
    NAME,
    Lexicon,
    TermSet,
    Vocabulary,
    blank,
    holds,
    normalise,
    scan,
)
from lantern_core.cognition.props import Prop
from lantern_core.world.bridge.speech_data import SPEECH

LEX = Lexicon(SPEECH)
NAMES = {
    "old_he": {"zh": "船夫老何", "en": "Boatman He"},
    "t_boat": {"zh": "老何的船", "en": "Old He's Boat"},
    "p_bridge": {"zh": "石桥", "en": "the Stone Bridge"},
    "t_rail": {"zh": "石桥栏杆", "en": "the Stone Bridge Railing"},
}


def acts(*items):
    return json.dumps({"acts": list(items)})


def codes(text: str) -> list[tuple[str, str]]:
    with pytest.raises(ContractError) as caught:
        parse(text, LEX)
    return [(e.where, e.code) for e in caught.value.errors]


# ------------------------------------------------------------------------------ the normal form


def test_a_text_is_searched_in_one_normal_form():
    assert normalise("Ｌｉ　Ｅｒ’s  “Boat”\t\nWAS Here！") == 'li er\'s "boat" was here!'
    assert normalise("  ") == ""
    assert normalise("李二，你好。") == "李二,你好。"


def test_the_text_is_read_from_the_left_and_the_longest_word_at_each_place_wins():
    terms = TermSet(
        [("石桥", "bridge", False), ("石桥栏杆", "rail", False), ("栏杆", "rail alone", False)]
    )
    assert scan("石桥栏杆和石桥", terms) == [(0, "石桥栏杆", "rail"), (5, "石桥", "bridge")]
    clash = TermSet([("坏了", "broken", False), ("弄坏", "damaged", False)])
    assert scan("弄坏了", clash) == [(0, "弄坏", "damaged")]  # 弄坏 starts first, 坏了 is not read
    assert scan("", clash) == [] and scan("没有", clash) == []


def test_an_english_word_is_found_only_as_a_whole_word():
    terms = TermSet([("no", "no", True), ("bridge", "bridge", True), ("old he", "he", True)])
    assert [h[1] for h in scan("i know. no bridgework. old he's bridge", terms)] == [
        "no",
        "old he",
        "bridge",
    ]
    assert [h[1] for h in scan("the bridge,no", terms)] == ["bridge", "no"]
    assert scan("下桥no桥", terms) == [(2, "no", "no")]  # next to Chinese letters it is a word


def test_a_chinese_word_is_found_inside_a_run_of_characters():
    terms = TermSet([("因为", "because", False)])
    assert scan("这是因为那是因为", terms) == [(2, "因为", "because"), (6, "因为", "because")]


def test_whether_a_text_holds_a_word():
    assert holds("这事我不能答应", "不") and not holds("这事我来办", "不")
    assert holds("sorry, i can't agree", "can't") and holds("no", "no")
    assert not holds("i know the cannon", "no")  # inside another word it is not the word
    assert holds("i know: no", "no")  # and a later one that is whole counts


def test_blanking_leaves_the_rest_of_the_text_where_it_was():
    text = "这不错但不对"
    masked = blank(text, scan(text, TermSet([("不错", "m", False)])))
    assert masked == "这  但不对" and len(masked) == len(text)


def test_the_same_terms_are_searched_in_the_same_order_on_every_run():
    forms = [("甲乙", 1, False), ("甲", 2, False), ("ab", 3, True), ("a", 4, True)]
    assert TermSet(forms).terms == TermSet(list(reversed(forms))).terms
    assert [t[0] for t in TermSet(forms).terms] == ["ab", "甲乙", "a", "甲"]


# ------------------------------------------------------------------------------ the lexicon


def test_the_lexicon_reads_the_compiled_document():
    assert set(LEX.classes) == {*CLASSES, CONDITION} == set(LEX.masks)
    assert LEX.moods["plain"] == {"zh": "", "en": ""} and "manager" in LEX.addresses
    assert LEX.events["damaged"]["zh"] and LEX.motives["spite"]["en"]
    assert "old_he" in LEX.aliases and "old_he" in LEX.secrets
    assert all(len(terms) for terms in LEX.classes.values())


@pytest.mark.parametrize(
    "damage",
    [
        lambda d: d.pop("words"),
        lambda d: d.update(extra={}),
        lambda d: d["words"].pop("hedge"),
        lambda d: d["words"]["hedge"].pop("mask"),
        lambda d: d["words"]["hedge"].update(zh="可能"),
        lambda d: d["words"]["hedge"]["zh"].append(7),
        lambda d: d["words"].update(condition=d["condition"]),
        lambda d: d.pop("condition"),
        lambda d: d.pop("goods"),
        lambda d: d["condition"].pop("mask"),
        lambda d: d["moods"].update(sad={"zh": 1, "en": ""}),
        lambda d: d.update(aliases=[]),
    ],
)
def test_a_lexicon_of_the_wrong_shape_is_refused(damage):
    doc = json.loads(json.dumps(SPEECH))
    damage(doc)
    with pytest.raises(ShapeError):
        Lexicon(doc)


def test_a_name_is_known_by_its_labels_and_its_other_names_without_the_article():
    vocab = Vocabulary(LEX, NAMES)
    forms = vocab.forms
    assert forms["old_he"]["zh"][0] == "船夫老何" and "老何" in forms["old_he"]["zh"]
    assert forms["old_he"]["en"][0] == "boatman he" and "old he" in forms["old_he"]["en"]
    assert forms["p_bridge"]["en"][0] == "stone bridge" and "bridge" in forms["p_bridge"]["en"]
    assert forms["t_boat"]["en"][0] == "old he's boat"
    assert vocab.words_of(NAME, "old_he")[0] == ("船夫老何", False)
    assert ("boatman he", True) in vocab.words_of(NAME, "old_he")
    assert vocab.words_of(NAME, "nobody") == []


def test_a_word_that_says_several_acts_stands_for_all_of_them():
    vocab = Vocabulary(LEX, NAMES)
    broke = [ids for form, ids in vocab.pred_words.items() if form == ("broke", True)]
    assert broke == [("broken", "damaged")]
    assert ("event", ("broken", "damaged")) in [payload for _, payload, _ in vocab.terms]


def test_the_terms_of_a_vocabulary_find_names_events_and_motives():
    vocab = Vocabulary(LEX, NAMES)
    found = scan(normalise("老何的船坏了，是故意的"), vocab.terms)
    assert [(form, payload) for _, form, payload in found] == [
        ("老何的船", ("name", "t_boat")),
        ("坏了", ("event", ("broken",))),
        ("故意", ("motive", ("on_purpose",))),
    ]


# ------------------------------------------------------------------------------ the shape


def test_the_object_is_found_among_other_words_and_the_first_one_is_taken():
    reply = parse('Here you go {not json} then {"acts": []} and {"acts": [1]}', LEX)
    assert reply == Reply((), None, "plain", "none", reply.fixes)
    assert parse('{"acts": []} trailing', LEX).fixes == ()
    assert parse("｛“acts”：［］｝", LEX).fixes  # full-width brackets, smart quotes


def test_what_the_forgiving_reader_repaired_is_kept():
    assert parse("{'acts': [],}", LEX).fixes == ("single_quotes", "trailing_comma")
    assert parse('{"acts": []', LEX).fixes == ("unclosed",)


def test_every_way_a_reply_breaks_the_shape_is_listed_at_once():
    got = codes(
        '{"acts": [{"path": "wish", "prop": "P"}, 5], "mood": "angry", "address": 3, "x": 1}'
    )
    assert got == [
        ("$", "unknown_key"),
        ("acts[0].path", "bad_path"),
        ("acts[0].prop", "bad_prop"),
        ("acts[0].modality", "bad_modality"),
        ("acts[0].source", "bad_source"),
        ("acts[1]", "bad_act"),
        ("mood", "bad_mood"),
        ("address", "bad_address"),
    ]


def test_an_act_and_a_prop_are_held_to_ids_and_the_closed_lists():
    ok = {"path": "belief", "prop": "pr_x", "modality": "assert", "source": "unknown"}
    assert len(parse(acts(ok), LEX).acts) == 1
    for change in (
        {"prop": ["pr_x"]},
        {"prop": "pr x"},
        {"prop": "x" * 65},
        {"source": ""},
        {"rule": "Rule"},
        {"template": 7},
        {"premises": "pr_a"},
        {"premises": ["a", "b", "c", "d", "e"]},
        {"premises": [1]},
        {"op": "polish"},
        {"modality": "believe"},
    ):
        assert codes(acts({**ok, **change})), change
    # absent or null stays absent
    assert parse(acts({**ok, "rule": None, "premises": None, "op": None, "template": None}), LEX)


def test_a_feigned_ignorance_is_a_lie_with_a_template_and_no_prop():
    reply = parse(acts({"path": "lie", "template": "lie_x"}), LEX)
    (act,) = reply.acts
    assert act.prop is None and act.template == "lie_x" and act.modality is None
    assert codes(acts({"path": "lie"})) == [("acts[0]", "no_prop")]
    assert codes(acts({"path": "belief", "template": "lie_x"})) == [("acts[0]", "no_prop")]


WRITTEN = {
    "path": "belief",
    "prop": "pr_rail_broken",
    "modality": "assert",
    "source": "cha_laoban",
}
ENTRY = {"id": "pr_rail_broken", "zh": "栏杆坏了。", "en": "The rail is broken.", "known": "x"}
MENU = Offer({"pr_rail_broken": WRITTEN})


@pytest.mark.parametrize(
    ("picked", "source"),
    [
        ("pr_rail_broken", "cha_laoban"),
        ({"id": "pr_rail_broken"}, "cha_laoban"),
        ({**ENTRY, "act": WRITTEN}, "cha_laoban"),
        ({"id": "pr_rail_broken", "source": "unknown"}, "unknown"),
        ({**ENTRY, "act": WRITTEN, "source": "unknown"}, "unknown"),
        ({**ENTRY, "act": {**WRITTEN, "source": "unknown"}}, "unknown"),
    ],
)
def test_an_act_picked_from_the_menu_is_the_act_of_the_entry(picked, source):
    got = parse(acts(picked), LEX, MENU)
    assert got.acts == parse(acts({**WRITTEN, "source": source}), LEX).acts
    assert got.fixes == (PICKED,)
    assert MENU.acts["pr_rail_broken"] == WRITTEN  # the menu is as it was
    twice = parse(acts(picked, WRITTEN), LEX, MENU)
    assert len(twice.acts) == 2 and twice.fixes == (PICKED,)


def test_an_act_that_is_written_out_is_read_as_it_is():
    assert parse(acts(WRITTEN), LEX, MENU) == parse(acts(WRITTEN), LEX)
    assert parse(acts(WRITTEN), LEX, MENU).fixes == ()


@pytest.mark.parametrize(
    "raw",
    [
        "pr_boat_damaged",
        {"id": "pr_boat_damaged"},
        {**ENTRY, "id": "pr_boat_damaged", "act": WRITTEN},
        {"id": ["pr_rail_broken"]},
        {"act": WRITTEN},
        {"id": "pr_rail_broken", "act": "pr_rail_broken"},
        {"id": "pr_rail_broken", "authorized": True},
        {"id": "pr_rail_broken", "path": "belief"},
        ["pr_rail_broken"],
        7,
        None,
    ],
)
def test_what_is_not_an_entry_of_the_menu_is_refused_as_it_was(raw):
    def errors(offer):
        with pytest.raises(ContractError) as caught:
            parse(acts(raw), LEX, offer)
        return caught.value.errors

    assert errors(MENU) == errors(Offer()) != ()


def test_the_limit_on_acts_counts_the_picked_ones():
    with pytest.raises(ContractError) as caught:
        parse(acts(*["pr_rail_broken"] * (MAX_ACTS + 1)), LEX, MENU)
    assert [e.code for e in caught.value.errors] == ["too_many_acts"]


GIVEN = {"zh": "对不住，这事我不能答应。", "en": "Sorry, I can't agree to that."}


@pytest.mark.parametrize(
    ("zh", "en", "again"),
    [
        (GIVEN["zh"], GIVEN["en"], True),
        ("对不住，这事我不能答应！", "sorry — i can’t agree to that", True),
        ("对不住，  这事我不能答应……", "Not that.", True),  # over again in one language is enough
        ("这事我可不能答应。", "Sorry, I can't agree to that.", True),
        ("这事我可不能答应。", "That I can't do.", False),
        ("对不住，这事我不能答应，总管。", "Sorry, Manager, I can't agree to that.", False),
        ("", "", False),
        ("。", ".", False),
    ],
)
def test_whether_a_line_says_the_given_one_over_again(zh, en, again):
    assert repeats({"zh": zh, "en": en}, GIVEN) is again


def test_two_lines_of_nothing_do_not_repeat_each_other():
    assert not repeats({"zh": "……", "en": "..."}, {"zh": "", "en": "?"})


def test_a_structured_prop_is_read_into_a_draft_and_held_to_ints_and_ids():
    base = {"path": "mutation", "modality": "assert", "source": "unknown", "op": "level"}
    prop = {
        "pred": "at",
        "args": {"who": "li_er", "where": "p_bridge"},
        "span": [-110, -80],
        "neg": False,
        "motive": None,
        "parent": "pr_a",
        "op": "level",
    }
    (act,) = parse(acts({**base, "prop": prop}), LEX).acts
    assert isinstance(act.prop, Prop)
    assert (act.prop.id, act.prop.pred, act.prop.span, act.prop.parent) == (
        "_",
        "at",
        (-110, -80),
        "pr_a",
    )
    assert act.prop.args_dict() == {"who": "li_er", "where": "p_bridge"}
    plain = {"pred": "at", "args": {"who": "li_er"}}
    (act,) = parse(acts({**base, "prop": plain}), LEX).acts
    assert act.prop.span is None and act.prop.neg is False and act.prop.parent is None
    for bad in (
        {**plain, "span": [1.0, 2]},
        {**plain, "span": [3, 2]},
        {**plain, "span": [0, 10**7]},
        {**plain, "span": "-5..5"},
        {**plain, "neg": 1},
        {**plain, "args": {"who": 3}},
        {**plain, "args": {"Who": "li_er"}},
        {**plain, "args": {}},
        {**plain, "pred": None},
        {**plain, "motive": "Bad Motive"},
        {**plain, "oops": 1},
        "pr_a b",
    ):
        assert codes(acts({**base, "prop": bad})), bad


def test_the_size_of_a_reply_is_bounded():
    ok = {"path": "belief", "prop": "pr_x", "modality": "assert", "source": "unknown"}
    assert len(parse(acts(*[ok] * MAX_ACTS), LEX).acts) == MAX_ACTS
    assert codes(acts(*[ok] * (MAX_ACTS + 1))) == [("acts", "too_many_acts")]
    assert codes("x" * 30_000) == [("$", "bad_text")]
    assert codes(None) == [("$", "bad_text")]  # type: ignore[arg-type]
    assert codes("{" * 100) in ([("$", "no_object")], [("acts", "bad_acts")])


def test_a_line_is_a_pair_of_texts_that_may_be_left_out():
    for text in ('{"acts": []}', '{"acts": [], "line": null}', '{"acts": [], "line": {}}'):
        assert parse(text, LEX).line is None
    assert parse('{"acts": [], "line": {"zh": "  ", "en": ""}}', LEX).line is None
    got = parse('{"acts": [], "line": {"zh": " 你好。 ", "en": "Hi. "}}', LEX).line
    assert got == {"zh": "你好。", "en": "Hi."}
    for bad in (
        '"hi"',
        '{"zh": "你好"}',
        '{"zh": "你好", "en": "hi", "fr": "salut"}',
        '{"zh": 1, "en": 2}',
    ):
        assert codes(f'{{"acts": [], "line": {bad}}}') == [("line", "bad_line")], bad


def test_the_words_of_a_line_are_judged_when_it_is_used():
    assert line_errors({"zh": "你好。", "en": "Hello."}) == []
    where = lambda line: [(e.where, e.code) for e in line_errors(line)]  # noqa: E731
    assert where({"zh": "hello", "en": "Hello."}) == [("line.zh", "bad_line")]
    assert where({"zh": "你好。", "en": "你好"}) == [("line.en", "bad_line")]
    assert where({"zh": "你好。", "en": "，"}) == [("line.en", "bad_line")]
    assert where({"zh": "你\x00好。", "en": "Hi."}) == [("line.zh", "bad_line")]
    assert where({"zh": "好" * 241, "en": "Hi."}) == [("line.zh", "bad_line")]
    assert where({"zh": "你好。", "en": ""}) == [("line.en", "bad_line")]


# ------------------------------------------------------------------------------ what an act is


def test_what_carries_each_class_of_word():
    plain = Features(False, False, False, False, "unknown")
    cause = Features(False, True, False, False, "x")
    denial = Features(False, False, True, False, "unknown")
    guess = Features(False, True, False, True, "gengfu")
    seen = Features(True, False, False, False, "self_seen")
    told = Features(False, False, False, False, "old_he")
    pretence = Features(False, False, True, False, None)
    assert [plain.sensitive, cause.sensitive, denial.sensitive, guess.sensitive] == [
        False,
        True,
        True,
        True,
    ]
    assert seen.sensitive and told.sensitive and pretence.sensitive
    assert carried("connective", [cause], "me") and not carried("connective", [plain, denial], "me")
    assert carried("negation", [denial], "me") and not carried("negation", [plain, cause], "me")
    assert carried("hedge", [guess], "me") and not carried("hedge", [plain, seen], "me")
    assert carried("hearsay", [plain], "me") and carried("hearsay", [told], "me")
    assert not carried("hearsay", [seen, pretence], "me")
    assert carried("seen", [seen], "me") and not carried("seen", [plain, told], "me")
    assert not any(carried("certain", [plain, cause, denial, guess, seen, told], "me") for _ in "x")
    assert carried("anything else", [plain], "me") is False and not carried("hedge", [], "me")


def test_the_types_of_error_are_the_five_in_the_order_of_the_steps():
    assert ERROR_TYPES == ("format", "path", "entity", "connective", "private")


@pytest.mark.parametrize(
    "text",
    [
        "{" * 20_000,
        '{"' * 9_000,
        '{"acts": ' + "[" * 5_000 + "]" * 5_000 + "}",
        '{"acts": [' + ",".join(["{}"] * 4_000) + "]}",
        "{'a': “x”, " * 1_500,
        "{" + ",".join(f'"k{i}": 1' for i in range(1_500)) + "}",
        '\ufeff{"acts": []}',
    ],
)
def test_text_made_to_stall_a_reader_is_refused_or_read_and_nothing_else(text):
    try:
        parse(text, LEX)
    except ContractError as caught:
        assert caught.errors and all(e.type == "format" for e in caught.errors)


# ------------------------------------------------------------------------------ the added sentence

TOWN_NAMES = {
    **NAMES,
    "li_er": {"zh": "李二", "en": "Li Er"},
    "player": {"zh": "总管", "en": "the Festival Manager"},
}
ADDING = Script(
    tables=TABLES,
    registry=REGISTRY,
    rules={},
    templates={},
    public=(),
    names=TOWN_NAMES,
    lexicon=LEX,
    critical=lambda prop: False,
)
CALLS = {"li_er": {"zh": "老二", "en": "my youngest"}}
ANSWER = {"zh": "这事我不能答应。", "en": "I can't agree to that."}


def adding(who: str = "old_he", calls: dict | None = None) -> Speaker:
    """``who``, who has nothing to guard, about to add a sentence to an answer to the manager."""
    return Speaker(
        id=who,
        listeners=("player",),
        tick=0,
        store=BeliefStore(who),
        book={},
        suspicion=0,
        relation=None,
        guards=lambda prop: False,
        settle=lambda prop: prop,
        voice=None,  # type: ignore[arg-type]  # the check of a sentence says nothing for them
        calls=CALLS if calls is None else calls,
    )


def sentence(zh: str, en: str = "Well.", **extra) -> str:
    return json.dumps({"line": {"zh": zh, "en": en}, **extra}, ensure_ascii=False)


def added(text: str, answer=ANSWER, named=(), who: str = "old_he", others=()) -> Gated:
    return tail(text, adding(who), ADDING, answer, named, others)


def wrong(got: Gated) -> list[tuple[str, str, str]]:
    assert not got.ok and got.line is None
    return [(e.type, e.where, e.code) for e in got.errors]


def test_the_entities_a_text_names_are_found_with_the_speakers_own_names():
    text = "老二在石桥上看见了老何的船，总管。"
    assert mentioned(text, adding(), ADDING) == {"li_er", "p_bridge", "t_boat", "player"}
    assert mentioned(text, adding(calls={}), ADDING) == {"p_bridge", "t_boat", "player"}
    assert mentioned("Li Er crossed the bridge.", adding(), ADDING) == {"li_er", "p_bridge"}
    assert mentioned("李二弄坏了，是故意的。", adding(), ADDING) == {"li_er"}  # no act, no motive
    assert mentioned("", adding(), ADDING) == mentioned("天气好。", adding(), ADDING) == frozenset()


def test_a_sentence_that_passes_is_the_models_and_says_no_act():
    got = added(sentence("您这份心意我记下了。", "I will remember that you asked."))
    assert got == Gated(
        True,
        by="model",
        line={"zh": "您这份心意我记下了。", "en": "I will remember that you asked."},
    )
    spaced = added(sentence("  您请坐。 ", " Sit down. "))
    assert spaced.line == {"zh": "您请坐。", "en": "Sit down."}


def test_only_the_line_of_the_object_is_read():
    got = added(sentence("您请坐。", "Sit down.", acts=[{"path": "wish"}], mood="angry", x=1))
    assert got.ok and got.line == {"zh": "您请坐。", "en": "Sit down."} and got.claims == ()
    read = added("Here: {'line': {'zh': '您请坐。', 'en': 'Sit down.',}} there.")
    assert read.ok and read.fixes == ("single_quotes", "trailing_comma")


@pytest.mark.parametrize(
    "text",
    ["{}", '{"line": null}', '{"line": {}}', '{"line": {"zh": " ", "en": ""}}', '{"acts": []}'],
)
def test_no_line_or_a_blank_one_adds_nothing(text):
    assert added(text) == Gated(True, by="rules")


@pytest.mark.parametrize(
    ("text", "error"),
    [
        ("x" * 30_000, ("format", "$", "bad_text")),
        (None, ("format", "$", "bad_text")),
        ("Sorry, no.", ("format", "$", "no_object")),
        ('{"line": "您请坐。"}', ("format", "line", "bad_line")),
        ('{"line": {"zh": "您请坐。"}}', ("format", "line", "bad_line")),
        ('{"line": {"zh": "您请坐。", "en": ""}}', ("format", "line.en", "bad_line")),
        (sentence("Sit down.", "Sit down."), ("format", "line.zh", "bad_line")),
        (sentence("您请坐。", "您请坐。"), ("format", "line.en", "bad_line")),
    ],
)
def test_a_sentence_of_the_wrong_shape_is_refused(text, error):
    assert wrong(added(text)) == [error]


def test_a_sentence_is_held_to_a_length_of_its_own():
    zh, en = "好" * MAX_TAIL["zh"], "a" * MAX_TAIL["en"]
    assert MAX_TAIL == {"zh": 40, "en": 160} and added(sentence(zh, en)).ok
    assert wrong(added(sentence(zh + "好", en + "a"))) == [
        ("format", "line.en", "too_long"),
        ("format", "line.zh", "too_long"),
    ]


@pytest.mark.parametrize(
    ("zh", "en"),
    [
        (ANSWER["zh"], "Well."),
        ("您别见怪。", "I can’t agree to that!"),
        ("这事我不能", "Well."),  # a part of the answer
        ("您请回吧。", "Agree to that."),
    ],
)
def test_the_answer_or_a_part_of_it_over_again_adds_nothing(zh, en):
    assert added(sentence(zh, en)) == Gated(True, by="rules")


@pytest.mark.parametrize(
    ("zh", "en", "zh_left", "en_left"),
    [
        ("不成。您另找人吧。", "No. Ask someone else.", "您另找人吧。", "Ask someone else."),
        ("不成，您另找人吧。", "NO — ask someone else.", "您另找人吧。", "ask someone else."),
        ("不成 您另找人吧。", "No no. Ask someone else.", "您另找人吧。", "no. Ask someone else."),
        ("不成。“老二”在呢。", "Ask my youngest.", "“老二”在呢。", "Ask my youngest."),
        ("不成也得成。", "Yes, somehow.", "不成也得成。", "Yes, somehow."),
        ("您请回，不成。", "Well.", "您请回，不成。", "Well."),
    ],
)
def test_an_answer_written_out_first_is_taken_off_the_sentence(zh, en, zh_left, en_left):
    answer = {"zh": "不成。", "en": "No."}
    got = added(sentence(zh, en), answer, ("li_er",))
    assert got.line == {"zh": zh_left, "en": en_left}


def test_an_answer_written_out_twice_adds_nothing():
    answer = {"zh": "不成。", "en": "No."}
    assert added(sentence("不成。不成。"), answer) == Gated(True, by="rules")


def test_a_word_of_a_class_is_borrowed_from_the_answer_and_from_nowhere_else():
    assert added(sentence("我这把年纪不中用了。")).ok  # the answer has 不
    assert added(sentence("这年头不好过。", "It is hard to say I can't.")).ok
    assert wrong(added(sentence("您别见怪。", "Never mind me."))) == [
        ("connective", "line.en", "negation"),
        ("connective", "line.zh", "negation"),
    ]
    assert wrong(added(sentence("因为您开口，我记下了。"))) == [
        ("connective", "line.zh", "connective")
    ]


@pytest.mark.parametrize(
    ("given", "en", "lent"),
    [
        ("I can't agree to that.", "I won't mind, and I do not mind.", True),
        ("No.", "I can't, and I couldn't.", True),
        ("It isn't mine to decide.", "I don't know what to say.", True),
        ("I haven't agreed.", "I didn't expect such words.", True),
        # what is refused now says nothing of what was done or was not
        ("I can't agree to that.", "I didn't expect such words.", False),
        ("No.", "I haven't heard such words in years.", False),
        ("I haven't agreed.", "I won't mind.", False),
        ("I can't agree to that.", "No, thank you.", False),
        ("I can't agree to that.", "Nobody says such things to me.", False),
        ("All right.", "I don't know what to say.", False),
    ],
)
def test_an_english_no_lends_the_words_that_say_no_and_not_those_that_tell_what_was_not_done(
    given, en, lent
):
    got = added(sentence("您请坐。", en), {"zh": "好。", "en": given})
    if lent:
        assert got.ok
    else:
        assert set(wrong(got)) == {("connective", "line.en", "negation")}


@pytest.mark.parametrize(
    ("zh", "en", "where"),
    [
        ("您得先歇口气。", "Well.", ["line.zh"]),
        ("这种事，大伙儿点头才行。", "Well.", ["line.zh", "line.zh"]),
        ("我只等吩咐。", "I am waiting for instructions.", ["line.en", "line.zh"]),
        ("您请坐。", "It is up to other people.", ["line.en"]),
        ("您这话，倒像是夸我。", "You talk as if you meant to praise me.", []),
    ],
)
def test_a_sentence_sets_no_condition_and_says_nothing_of_who_decides(zh, en, where):
    got = added(sentence(zh, en))
    assert [(e.type, e.where, e.code) for e in got.errors] == [
        ("connective", at, "condition") for at in where
    ]
    assert all("which your answer does not have" in e.detail for e in got.errors)


@pytest.mark.parametrize(
    ("zh", "en", "where"),
    [
        ("您这样抬举，我倒推辞不得了。", "How can I refuse now?", ["line.en", "line.zh"]),
        ("那我就跑一趟。", "I'll go.", ["line.en", "line.zh"]),
        ("就依您吧。", "Have it your way.", ["line.en", "line.zh"]),
        ("依您这话，倒像是我小气。", "You make me sound mean.", []),
    ],
)
def test_a_sentence_after_a_no_does_not_open_the_answer_up_again(zh, en, where):
    no = {"zh": "这事我办不了，您另请高明。", "en": "I can't do it. Find somebody better."}
    got = added(sentence(zh, en), no)
    assert [(e.type, e.where, e.code) for e in got.errors] == [
        ("connective", at, "condition") for at in where
    ]
    assert got.ok is (where == [])


def test_a_word_of_a_condition_is_borrowed_from_an_answer_that_sets_one():
    text = sentence("点头的事，难为您了。", "A nod is a small thing.")
    assert added(text, {"zh": "等我爹点头。", "en": "My father has to nod first."}).ok
    assert wrong(added(text)) == [
        ("connective", "line.en", "condition"),
        ("connective", "line.zh", "condition"),
    ]


@pytest.mark.parametrize(
    ("given", "zh", "said"),
    [
        ("行，就照您说的办。", "你这张嘴真甜。", "您这张嘴真甜。"),
        ("你另请高明吧。", "您这张嘴真甜，您坐。", "你这张嘴真甜，你坐。"),
        ("行。", "你这张嘴真甜。", "你这张嘴真甜。"),
        ("行，您放心，你们都来。", "你和你们大伙儿都坐。", "您和你们大伙儿都坐。"),
        ("您说的是，你也坐。", "你这张嘴真甜。", "你这张嘴真甜。"),
    ],
    ids=["polite", "plain", "neither", "you all are others", "both"],
)
def test_the_manager_is_called_you_as_in_the_answer(given, zh, said):
    got = added(sentence(zh), {"zh": given, "en": "All right."})
    assert got.ok and got.line == {"zh": said, "en": "Well."}


@pytest.mark.parametrize(
    ("zh", "en"),
    [
        ("您这话我听见了。", "I heard what you said."),
        ("您的话，我听到了。", "I've heard you out."),
        ("你这话，我听见了。", "I have heard your words."),
    ],
)
def test_that_the_managers_words_were_heard_is_no_news_and_no_testimony(zh, en):
    assert added(sentence(zh, en)).ok


def test_what_was_heard_from_others_is_still_hearsay():
    got = added(sentence("您请坐。", "I heard what they said."))
    assert wrong(got) == [("connective", "line.en", "hearsay")]
    assert ("connective", "line.zh", "seen") in wrong(added(sentence("街上的话我听见了。")))


@pytest.mark.parametrize("zh", ["您坐下歇歇，have a rest。", "Well，您坐。", "您这话说得 OK。"])
def test_a_chinese_sentence_with_an_english_word_in_it_is_refused(zh):
    assert wrong(added(sentence(zh))) == [("format", "line.zh", "latin")]


OTHERS = (
    {"zh": "您这张嘴，比我灶上的糖还甜。", "en": "Your tongue is sweeter than my sugar."},
    {"zh": "整条街的人情，我可扛不动。", "en": "The thanks of a street are too heavy for me."},
)


@pytest.mark.parametrize(
    ("zh", "en"),
    [
        ("您这张嘴，比我灶上的糖还甜。", "Your tongue is sweeter than my sugar."),
        ("您这张嘴比我灶上的糖还甜！", "What a tongue."),
        ("您真会说话。", "your tongue is sweeter than my sugar"),
        ("哎哟，您这张嘴，比我灶上的糖还甜。", "What a tongue."),  # with a word before it
        ("比我灶上的糖还甜。", "What a tongue."),  # a part of it
    ],
)
def test_a_sentence_of_another_talk_is_not_said_again(zh, en):
    assert added(sentence(zh, en)).ok
    assert wrong(added(sentence(zh, en), others=OTHERS)) == [("format", "line", "copied")]
    assert added(sentence("您这张嘴，抹了蜜似的。", "Honey on your lips."), others=OTHERS).ok


def test_a_copied_sentence_is_known_before_the_you_in_it_is_put_right():
    plain = {"zh": "你另请高明吧。", "en": "Find someone else."}
    got = added(sentence(OTHERS[0]["zh"], "What a tongue."), plain, others=OTHERS)
    assert wrong(got) == [("format", "line", "copied")]


def test_a_sentence_names_only_the_speaker_the_manager_and_those_it_is_given():
    assert added(sentence("老何记得总管的好。", "Boatman He remembers you, Manager.")).ok
    for zh in ("李二那孩子还小。", "老二那孩子还小。"):
        assert wrong(added(sentence(zh))) == [("entity", "line.zh", "name")]
        assert added(sentence(zh), named=("li_er",)).ok
    assert wrong(added(sentence("您去桥上看看。"), named=("li_er",))) == [
        ("entity", "line.zh", "name")
    ]


@pytest.mark.parametrize(
    ("zh", "en", "errors"),
    [
        ("谁弄坏的，您心里有数。", "Well.", [("entity", "line.zh", "event")]),
        ("您请坐。", "Someone broke it.", [("entity", "line.en", "event")]),
        ("有人记仇，您当心。", "Well.", [("entity", "line.zh", "motive")]),
    ],
)
def test_a_sentence_says_no_act_and_gives_no_motive(zh, en, errors):
    assert wrong(added(sentence(zh, en), named=("li_er",))) == errors


@pytest.mark.parametrize(
    ("zh", "en", "errors"),
    [
        ("那晚我在家。", "Well.", [("entity", "line.zh", "night")]),
        ("我在家。", "I was in last night.", [("entity", "line.en", "night")]),
        ("倒像老二真做了亏心事。", "Well.", [("entity", "line.zh", "night")]),  # guilt in it
        ("您请坐。", "As if my youngest did something wrong.", [("entity", "line.en", "night")]),
        (
            "出事那会儿我在家。",
            "I was in when it happened.",
            [
                ("entity", "line.en", "night"),
                ("entity", "line.zh", "night"),
                ("entity", "line.zh", "night"),
            ],
        ),
    ],
)
def test_the_words_of_the_night_are_refused_in_each_language(zh, en, errors):
    got = added(sentence(zh, en), named=("li_er",))
    assert wrong(got) == errors
    assert all("points to the night of the accident" in e.detail for e in got.errors)


@pytest.mark.parametrize(
    ("answer", "zh", "en", "code"),
    [
        (
            {"zh": "那晚的事我不想提。", "en": "I'd rather not speak of that night."},
            "那晚的话头打住。",
            "Leave that night be.",
            "night",
        ),
        (
            {"zh": "竹子不能动。", "en": "The bamboo stays where it is."},
            "竹子在晾着呢。",
            "The bamboo is drying.",
            "goods",
        ),
    ],
)
def test_the_night_and_the_goods_are_not_spoken_of_when_the_answer_did_it_either(
    answer, zh, en, code
):
    got = added(sentence(zh, en), answer)
    assert wrong(got) == [("entity", "line.en", code), ("entity", "line.zh", code)]


def test_a_word_the_speaker_keeps_back_is_private_and_not_of_the_night():
    assert LEX.secrets["old_he"]["zh"][:1] == ["撑船"]
    assert wrong(added(sentence("撑船的人记得您的好。"))) == [("private", "line.zh", "secret")]
    assert "夜里出去" in LEX.secrets["old_he"]["zh"]  # a secret that holds a word of the night
    assert wrong(added(sentence("我夜里出去惯了。"))) == [("private", "line.zh", "secret")]
    assert wrong(added(sentence("撑篙的活儿累人。"))) == [("private", "line.zh", "secret")]
    assert added(sentence("撑篙的活儿累人。"), who="zhou_dalang").ok


def test_the_errors_of_a_sentence_come_in_the_order_of_the_steps():
    got = added(sentence("因为那晚李二" + "好" * 40))
    assert got.types == ("format", "entity", "connective")
