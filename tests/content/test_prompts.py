"""The prompts that ask a model for the words of a townsperson: their content, their compiled form,
and what the tool refuses."""

from __future__ import annotations

import copy
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

import check_content as cc
import prompt_content as pc
from lantern_core import canon
from lantern_core.world.bridge import heard, prompt_data

ROOT = Path(__file__).resolve().parents[2]
COMPILED = ROOT / "content" / "compiled"
BASE = cc.load_sources(ROOT)
DOC = canon.loads((COMPILED / "prompts.json").read_bytes())
PLACE = re.compile(r"\{\{(\w+)\}\}")


def check(mutate: Callable[[dict[str, Any]], None]) -> list[str]:
    """Apply ``mutate`` to a copy of the prompts and return the errors of the checker."""
    src = copy.deepcopy(BASE)
    mutate(src.prompts)
    return cc.validate(src).errors


def has(errors: list[str], *needles: str) -> bool:
    return any(all(n in e for n in needles) for e in errors)


# ------------------------------------------------------------------------------ the content


def test_the_module_of_the_core_is_the_compiled_document():
    assert prompt_data.PROMPTS == DOC
    assert sorted(DOC) == [
        "hows",
        "intent_examples",
        "outcomes",
        "promises",
        "requests",
        "standing",
        "tail_examples",
        "templates",
        "voices",
    ]


def test_every_template_fills_exactly_the_places_it_is_allowed_to():
    assert sorted(DOC["templates"]) == sorted(pc.TEMPLATES)
    for name, text in DOC["templates"].items():
        allowed, required = pc.TEMPLATES[name]
        found = PLACE.findall(text)
        assert set(found) == required <= allowed, name
        assert len(found) == len(set(found)), name
        assert text.isascii() and text == text.strip(), name


def test_the_tables_have_the_keys_the_core_asks_for():
    assert tuple(DOC["outcomes"]) == tuple(sorted(pc.OUTCOMES))
    assert tuple(DOC["hows"]) == tuple(sorted(pc.HOWS))
    assert tuple(DOC["standing"]) == tuple(sorted(pc.STANDING))
    for table in ("outcomes", "hows", "standing"):
        for key, text in DOC[table].items():
            assert text.isascii() and "\n" not in text and "{{" not in text, (table, key)


def test_every_person_has_a_note_on_how_they_speak_in_both_languages():
    people = [p["id"] for p in BASE.casts["bridge_v0"]["people"]]
    assert sorted(DOC["voices"]) == sorted(people)
    for person in people:
        note = DOC["voices"][person]
        assert note == {k: BASE.voices[person]["voice"][k].strip() for k in ("zh", "en")}
        assert note["zh"] and note["en"] and not note["zh"].isascii() and note["en"].isascii()


def test_every_example_of_an_added_sentence_says_what_came_before_it():
    """The answer that was given, then what the manager had said."""
    examples = DOC["tail_examples"]
    assert len({row["zh"] for row in examples}) == len({row["en"] for row in examples}) > 3
    for row in examples:
        assert sorted(row) == ["en", "when", "zh"]
        first, second = row["when"].split(". ", 1)
        assert first.startswith("You had ") and second.startswith("The manager had "), row
        assert second.endswith(".") and row["zh"][-1] in "。！？" and row["en"][-1] in ".!?"


def test_the_reply_prompt_holds_the_contract_and_the_checks():
    system = DOC["templates"]["reply_system"]
    for needle in ('"acts"', '"line"', '"mood"', '"address"', "JSON", "quotation marks"):
        assert needle in system, needle
    for needle in ("Chinese", "English", "second refusal"):
        assert needle in system, needle
    for step in ("1. ", "2. ", "3. "):
        assert step in system, step
    judge = DOC["templates"]["judge_system"]
    assert '{"score": N}' in judge and "-10" in judge and "10" in judge
    assert "quotation marks" in judge


# ------------------------------------------------------------------------------ what is refused


def test_the_content_passes_the_checker():
    assert check(lambda p: None) == []


def test_a_template_with_a_place_it_may_not_fill_is_refused():
    errors = check(lambda p: p.update(situation_ask=p["situation_ask"] + " {{nope}}"))
    assert has(errors, "situation_ask", "nope", "is not a place here")


def test_a_template_that_leaves_out_a_place_it_must_fill_is_refused():
    errors = check(lambda p: p.update(reply_user=p["reply_user"].replace("{{facts}}", "")))
    assert has(errors, "reply_user", "{{facts}}", "must be written")


def test_a_place_written_twice_is_refused():
    errors = check(lambda p: p.update(judge_user=p["judge_user"] + " {{words}}"))
    assert has(errors, "judge_user", "{{words}}", "more than once")


def test_a_stray_double_brace_is_refused():
    errors = check(lambda p: p.update(words_none=p["words_none"] + " {{ oops"))
    assert has(errors, "words_none", "stray double brace")


def test_a_prompt_that_is_not_plain_ascii_is_refused():
    errors = check(lambda p: p.update(words_none=p["words_none"] + " —"))
    assert has(errors, "words_none", "plain ASCII")


def test_a_template_that_is_missing_is_refused():
    errors = check(lambda p: p.pop("judge_user"))
    assert has(errors, "judge_user")


def test_an_outcome_that_is_missing_or_is_not_one_the_core_asks_for_is_refused():
    errors = check(lambda p: p["outcomes"].pop("agreed"))
    assert has(errors, "outcomes.agreed", "is missing")
    errors = check(lambda p: p["outcomes"].update(maybe="Perhaps."))
    assert has(errors, "outcomes.maybe", "is not one the core asks for")


def test_a_sentence_of_a_table_with_a_place_or_a_second_line_is_refused():
    errors = check(lambda p: p["hows"].update(faithful="as it is {{topic}}"))
    assert has(errors, "hows.faithful", "no place can be filled")
    errors = check(lambda p: p["standing"].update(close="one\ntwo"))
    assert has(errors, "standing.close", "one line")


def example(n: int, **changes: Any) -> Callable[[dict[str, Any]], None]:
    """Change the ``n``-th example of a typed sentence: its sentences, or the fields of its
    answer, a field of the value None being taken out."""

    def mutate(prompts: dict[str, Any]) -> None:
        row = prompts["intent_examples"][n]
        for key, value in changes.items():
            if key in ("zh", "en"):
                row[key] = value
            elif value is None:
                del row["answer"][key]
            else:
                row["answer"][key] = value

    return mutate


def test_the_tool_and_the_core_know_the_same_acts_and_ways():
    assert pc.ACTS == heard.ACTS and pc.WAYS == heard.WAYS
    assert tuple(a for a in heard.ACTS if a not in (*heard.BARE, "none")) == pc.ID_ACTS


@pytest.mark.parametrize(
    ("change", "needle"),
    [
        (dict(zh="So kind."), "tail_examples.1: the Chinese must be Chinese text"),
        (dict(en="真好。"), "tail_examples.1: the English must be English text"),
        (dict(zh="您真\n好。"), "tail_examples.1 (zh): one line"),
        (dict(en='So "kind".'), "tail_examples.1 (en): no double quote"),
        (dict(when="You had agreed.\nThen it rained."), "tail_examples.1.when: one line"),
        (dict(when="You had agreed — at last."), "tail_examples.1.when: plain ASCII only"),
        (dict(when="You had agreed, {{name}}."), "tail_examples.1.when: no place can be filled"),
        (dict(when=" "), "tail_examples.1.when: empty"),
        (dict(when=None), "tail_examples.1.when"),
        (dict(mood="glad"), "tail_examples.1.mood"),
    ],
)
def test_an_example_of_an_added_sentence_that_the_prompt_could_not_hold_is_refused(change, needle):
    errors = check(lambda p: p["tail_examples"][1].update(change))
    assert has(errors, needle), errors


def test_there_is_an_example_of_an_added_sentence():
    assert has(check(lambda p: p.update(tail_examples=[])), "tail_examples: at least one example")
    assert has(check(lambda p: p.pop("tail_examples")), "tail_examples")


@pytest.mark.parametrize(
    ("mutate", "needle"),
    [
        (lambda p: p.update(intent_examples=[]), "at least one example"),
        (example(0, zh="What is he like?"), "the Chinese must be Chinese text"),
        (example(0, en="他怎么样？"), "the English must be English text"),
        (example(0, en="What is he\nlike?"), "one line"),
        (example(0, en='What is "He" like?'), "no double quote"),
        (example(0, act="persuade"), "is not an act the core knows"),
        (example(0, way="faithful"), "a way goes with tell only"),
        (example(2, way="sharpen"), "a way goes with tell only"),
        (example(0, id=None), "ask needs an id"),
        (example(5, id="n1"), "none takes no id"),
        (example(0, confidence=101), "from 0 to 100"),
        (example(0, confidence=-1), "from 0 to 100"),
        (example(0, confidence="95"), "intent_examples.0.answer.confidence"),
    ],
)
def test_an_example_that_the_core_could_not_read_is_refused(mutate, needle):
    errors = check(mutate)
    assert has(errors, needle), errors


def test_a_person_without_a_note_on_how_they_speak_is_refused():
    def lose(src: cc.Sources) -> None:
        del src.voices["li_er"]["voice"]

    src = copy.deepcopy(BASE)
    lose(src)
    errors = cc.validate(src).errors
    assert has(errors, "li_er", "voice")
