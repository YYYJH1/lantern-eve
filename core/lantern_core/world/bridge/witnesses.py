"""What a person who saw something says (the table ``witnesses`` of the script).

``say``    by item, what they say as they hand it over (``entrust.testify``). An item that is not
           here keeps the person's ``testified`` line; two items are said one after the other, in
           the order of the script.
``none``   by item, what they say when the story has no such thing and they are asked at a time
           when it would be open. The request is turned down as ``nothing_to_say``. A person who
           has told all they have says it once (``section["none_said"]``), and after that says that
           they have said it already.
``later``  by person, what they say when what they have opens at another hour or on another day,
           for a request turned down as ``closed`` and for a ``look`` at a thing they keep.
           ``{when}`` is the next hour at which the clock opens something of theirs that the manager
           does not hold, whether or not this story has it. A person with two lines says ``hours``
           on a day it opens or has been open, and ``days`` before such a day.
``seen``   by person and prop, what they say when asked and not testifying, of a thing they saw
           themselves: what they saw and no more (``voices.claim_words``).

A line of these words is kept as a code, as any line is (``converse``): of the kind ``witness``
with the ids of the items in ``arg``; of the kind ``none`` with the item in ``arg``; and of the
kind ``later`` with ``days``, ``hours`` or nothing in ``arg``, and in ``lead`` the day it was said
on and the day and the hour it names (``"2.3.8"``). ``words`` makes the two texts. No model is
asked about any of them (``replies``).
"""

from __future__ import annotations

from typing import Any

from lantern_core.world.bridge import clock, evidence, phrases
from lantern_core.world.bridge.data import SCRIPT

TABLE: dict[str, Any] = SCRIPT.get("witnesses") or {}
WITNESS, NONE, LATER = "witness", "none", "later"  # the kinds of the lines
LINES = (WITNESS, NONE, LATER)
DAYS, HOURS = "days", "hours"

SEEN = {(row["who"], row["prop"]): (row["zh"], row["en"]) for row in TABLE.get("seen", [])}


def told_items(person: str) -> list[dict[str, Any]]:
    """The items of evidence the script lets ``person`` be asked to tell."""
    return [item for item in SCRIPT["evidence"] if item.get("acquire", {}).get("from") == person]


def told_props(section: dict[str, Any], person: str) -> frozenset[str]:
    """The props ``person`` has told the manager themselves: what the items of theirs that are in
    hand support. They tell no lie that denies one of them (``answers``)."""
    held = section["evidence"]
    return frozenset(
        prop for item in told_items(person) if item["id"] in held for prop in item["supports"]
    )


def seen_words(speaker: str, prop_id: str) -> dict[str, str] | None:
    """What ``speaker`` says of ``prop_id`` as a thing they saw themselves, or None."""
    found = SEEN.get((speaker, prop_id))
    return None if found is None else {"zh": found[0], "en": found[1]}


# ---------------------------------------------------------------------------- when to come back


def _opening(
    section: dict[str, Any], items: list[dict[str, Any]], now: clock.Now
) -> tuple[int, int, bool] | None:
    """The day and the hour at which the clock next opens one of ``items`` that the manager does
    not hold, and whether one of them has been open earlier today; None if none opens again."""
    unheld = [item for item in items if item["id"] not in section["evidence"]]
    found = [minute for item in unheld if (minute := evidence.opens_next(item, now)) is not None]
    if not found:
        return None
    day, minute = divmod(min(found), evidence.DAY_MINUTES)
    return day + 1, -(-minute // 60), any(evidence.opened_today(item, now) for item in unheld)


def when_words(
    section: dict[str, Any], items: list[dict[str, Any]], now: clock.Now
) -> dict[str, str] | None:
    """``{when}`` for ``items``, as it is said now, or None if none of them opens again."""
    from lantern_core.world.bridge import commitments  # not at the top: it reads the voices

    opening = _opening(section, items, now)
    return None if opening is None else commitments.spoken_after(now.day, opening[0], opening[1])


def later_line(
    section: dict[str, Any], person: str, items: list[dict[str, Any]], now: clock.Now
) -> tuple[str, str] | None:
    """``(arg, lead)`` of the line with which ``person`` says when to come back for ``items``, or
    None if they have no such line or none of the items opens again."""
    lines = TABLE.get("later", {}).get(person)
    opening = None if lines is None else _opening(section, items, now)
    if opening is None:
        return None
    day, hour, earlier = opening
    which = (HOURS if day == now.day or earlier else DAYS) if DAYS in lines else ""
    return which, f"{now.day}.{day}.{hour}"


# ---------------------------------------------------------------------------- turned down


def nothing_about(
    world: Any, section: dict[str, Any], person: str, variant: str, now: clock.Now
) -> str | None:
    """The item of ``person`` that has words for a story without it, which this story is, and that
    a request would reach now, or None."""
    for item in told_items(person):
        if (
            item["id"] in TABLE.get("none", {})
            and item["id"] not in section["evidence"]
            and variant not in item["real_in"]
            and evidence.gate(world, section, item, now) is None
        ):
            return item["id"]
    return None


def turned_away(
    world: Any,
    section: dict[str, Any],
    person: str,
    variant: str,
    now: clock.Now,
    reason: str,
) -> tuple[str, tuple[str, str, str] | None]:
    """A request to testify is turned down for ``reason``. Returns the reason it is answered with,
    and the line of this table that says it, as ``(kind, arg, lead)``, or None where the person
    says what anyone says."""
    if reason == "closed":
        line = later_line(section, person, told_items(person), now)
        return reason, None if line is None else (LATER, *line)
    if reason in ("nothing_to_say", "said_already"):
        item = nothing_about(world, section, person, variant, now)
        if item is None:
            return reason, None
        if reason == "said_already":  # all they have is told: the rest is said once
            if item in section.get("none_said", ()):
                return reason, None
            section.setdefault("none_said", []).append(item)
        return "nothing_to_say", (NONE, item, "")
    return reason, None


# ---------------------------------------------------------------------------- the words


def words(person: str, kind: str, arg: str, lead: str, until: int) -> dict[str, str]:
    """The two texts of a line of the kinds ``LINES`` that ``person`` says until ``until``."""
    if kind == NONE:
        return dict(TABLE["none"][arg])
    if kind == LATER:
        from lantern_core.world.bridge import commitments  # not at the top: it reads the voices

        lines = TABLE["later"][person]
        said = lines[arg] if arg else lines
        today, day, hour = (int(part) for part in lead.split("."))
        when = commitments.spoken_after(today, day, hour)
        return {lang: said[lang].replace("{when}", when[lang]) for lang in ("zh", "en")}
    from lantern_core.world.bridge import voices  # not at the top: it reads this module

    parts: list[dict[str, str]] = []
    for item in arg.split(","):
        said = TABLE.get("say", {}).get(item) or voices.phrase(person, "testified", until)
        if said not in parts:
            parts.append(said)
    out = dict(parts[0])
    for said in parts[1:]:
        out = phrases.joined(out, said)
    return out
