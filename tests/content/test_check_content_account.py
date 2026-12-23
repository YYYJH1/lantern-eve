"""What the content checker holds of the matter between the families and of what people say of each
other (the tables ``account`` and ``about``), of the greeting that is said once, and of the terms
its card is written in.

Like the other tests of the checker these edit the parsed YAML in memory and run ``validate``, one
change at a time.
"""

from __future__ import annotations

import copy
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

import check_content as cc

ROOT = Path(__file__).resolve().parents[2]
BASE = cc.load_sources(ROOT)
LINE = {"zh": "这话没有别处说过。", "en": "Nobody has said this before."}


def check(mutate: Callable[[cc.Sources], Any]) -> list[str]:
    """Apply ``mutate`` to a copy of the parsed sources and return the errors."""
    src = copy.deepcopy(BASE)
    mutate(src)
    return cc.validate(src).errors


def script(src: cc.Sources) -> dict[str, Any]:
    return src.scripts["broken_bridge"]


def matter(src: cc.Sources) -> dict[str, Any]:
    return script(src)["account"]


def about(src: cc.Sources) -> dict[str, Any]:
    return script(src)["about"]


def task(src: cc.Sources) -> dict[str, Any]:
    return next(t for t in script(src)["tasks"] if t["id"] == "t_old_account")


def entry(src: cc.Sources, person: str, kind: str, entry_id: str) -> dict[str, Any]:
    return next(e for e in src.voices[person][kind] if e["id"] == entry_id)


def put(table: Callable[[cc.Sources], dict[str, Any]], *path: str, value: Any):
    """A change that sets ``value`` at ``path`` of a table."""

    def mutate(src: cc.Sources) -> None:
        found = table(src)
        for key in path[:-1]:
            found = found[key]
        found[path[-1]] = value

    return mutate


def test_the_tables_as_written_pass():
    assert check(lambda src: None) == []


ACCOUNT_CASES = [
    ("the topic is a thing of the world", put(matter, "topic", "id", value="p_bridge"),
     "snake_case name of its own"),
    ("one person holds two steps", put(matter, "who", "elder", value="li_laotai"),
     "are four people"),
    ("a person who does not exist", put(matter, "who", "accountant", value="nobody_at_all"),
     "nobody_at_all"),
    ("the hub is no hub", put(matter, "who", "hub", value="zuzhang"), "not one of `hubs`"),
    ("a day after the game", put(matter, "granny_from", value=9), "after the game"),
    ("accounts that never open", put(matter, "accounts_with", value="e_nothing"),
     "is not an item that opens"),
    ("a slot in a line", put(matter, "steps", "granny", "zh", value="{when}"), "has no slots"),
    ("a line that is missing", lambda src: matter(src)["steps"].pop("elder_yes"), "elder_yes"),
    ("a head with nothing to say at table", lambda src: matter(src)["table"]["mended"].pop(),
     "each head of the two says one line"),
    ("no line for after", lambda src: matter(src)["after"].pop("li_da"),
     "li_da answers the quarrel and has no line for after"),
    ("a late line for somebody else", put(matter, "after_late", "gengfu", value=LINE),
     "has no line in `after`"),
    ("two notes of one prop", put(matter, "notes", "clan_book", "prop", value="pr_account_granny"),
     "are different props"),
    ("a note that not every story has", put(matter, "scene", "prop", value="pr_he_repaired"),
     "must hold in every story"),
    ("a note that evidence holds too",
     lambda src: script(src)["evidence"][0]["supports"].append("pr_account_clan"),
     "nothing else holds it"),
    ("hours that run backwards", put(matter, "scene", "from", value=1140), "comes before `to`"),
    ("an hour that no day has", put(matter, "scene", "to", value=2000), "to"),
    ("a place that does not exist", put(matter, "scene", "place", value="p_nowhere"), "p_nowhere"),
    ("trust out of range", put(matter, "scene", "trust", "li_laotai", value=0), "from 1 to 100"),
    ("a grudge of somebody else", put(matter, "scene", "grudge", value={"zuzhang": 4}),
     "of the two heads"),
    ("a scene nobody can attend",
     lambda src: matter(src)["scene"].update({"from": 360, "to": 420}), "nobody can attend it"),
    ("no greeting after the book", lambda src: src.voices["li_laotai"]["greet"].remove(
        entry(src, "li_laotai", "greet", "book")), "one greeting says the line of `after`"),
    ("a greeting said again and again", lambda src: entry(src, "li_laotai", "greet", "book").pop(
        "once"), "said once, when the person knows of the book"),
    ("a chat that takes its words from the table",
     lambda src: entry(src, "li_laotai", "chat", "bamboo").update(words="account", lines=[]),
     "only a greeting of a person of `after` says it"),
]  # fmt: skip

ABOUT_CASES = [
    ("a head of another family", put(about, "families", "fam_li", value="zhou_zhanggui"),
     "is not of that family"),
    ("asked about themselves", put(about, "lines", "li_da", "li_da", value=LINE),
     "nobody is asked about themselves"),
    ("a slot in what is said of somebody", put(about, "lines", "li_da", "li_er", "en", value="{x}"),
     "about lines li_da li_er"),
    ("the quarrel names a line not there", put(about, "quarrel", "li_da", value="gengfu"),
     "there is no line about 'gengfu'"),
    ("a pair without a line", put(about, "first", value={"li_da": ["gengfu"]}),
     "about first li_da: there is no line about 'gengfu'"),
    ("a stale pair without a line", put(about, "stale", "li_da", value=["gengfu"]),
     "about stale li_da: there is no line about 'gengfu'"),
    ("a family's head who is not there", put(about, "families", "fam_li", value="nobody_at_all"),
     "nobody_at_all"),
    ("a line about one who is not of the town",
     put(about, "lines", "li_da", "apprentice", value=LINE),
     "'apprentice' is not one of the town"),
    ("a line said by one who is not of the town",
     put(about, "lines", "apprentice", value={"li_da": LINE}),
     "'apprentice' is not one of the town"),
    ("a later line for a pair that is not stale",
     put(about, "after", "li_da", "li_er", value=LINE), "the pair is not in `stale`"),
    ("a stale pair with nothing to say instead",
     lambda src: about(src)["stale"].update(gengfu=sorted(about(src)["lines"]["gengfu"])[:1]),
     "there is nothing to say instead"),
    ("no table of the matter", lambda src: script(src).pop("account"), "need the table `account`"),
]  # fmt: skip


@pytest.mark.parametrize(("what", "mutate", "needle"), ACCOUNT_CASES + ABOUT_CASES)
def test_a_table_broken_in_one_way_does_not_pass(what, mutate, needle):
    errors = check(mutate)
    assert any(needle in error for error in errors), (what, errors)


def test_a_greeting_said_once_is_never_the_last_of_its_list():
    errors = check(lambda src: src.voices["li_laotai"]["greet"][-1].update(once=True))
    assert any("the last entry of greet" in e and "not said once" in e for e in errors), errors


def test_an_entry_has_lines_or_takes_its_words_from_a_table():
    errors = check(lambda src: entry(src, "li_laotai", "greet", "book").update(lines=[LINE]))
    assert any("has lines, or takes its words from one" in e for e in errors), errors


@pytest.mark.parametrize(
    ("what", "mutate", "needle"),
    [
        ("a state of the book there is not",
         lambda src: task(src)["next"][0].update(when=[{"kind": "book", "is": "lost"}]),
         "agreed, today"),
        ("a minute before the day",
         lambda src: task(src)["window"].update(when=[{"kind": "minutes", "from": 100, "to": 200}]),
         "minutes"),
        ("an act that is not one of the peace",
         lambda src: task(src).update(done=[{"kind": "eased", "act": "mend_fence"}]),
         "mend_book"),
        ("a question of a topic there is not",
         lambda src: task(src)["action"][-1].update(item="gossip"), "gossip"),
    ],
)  # fmt: skip
def test_the_card_of_the_matter_is_held_to_its_terms(what, mutate, needle):
    errors = check(mutate)
    assert any(needle in error for error in errors), (what, errors)
