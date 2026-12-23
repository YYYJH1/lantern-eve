"""What came between the two families, and what people say of each other.

The tables ``account`` and ``about`` of the script hold every name, hour, number and word; this
module reads them and knows nobody by name.

**The matter** (``account``) is a thing that is true in every story and says nothing of the night of
the railing: the manager finds it out and can put it right. Its notes are told first-hand by the
person who tells them, and stay between the manager and the people of the table: nobody passes them
on, they are nobody's belief and no evidence. Of ``who``:

``granny``      asked about the topic of the matter (``topic``) or about one of ``granny_about``:
                ``granny_early`` before day ``granny_from``, then ``granny`` and the note
                ``told_by_granny``, and ``granny_again`` once the manager holds it.
``elder``       asked about that note or told it, or asked about the topic while the manager holds
                it: ``elder_book`` and the note ``clan_book``.
``accountant``  asked about or told a note, or asked about the topic while the manager holds one:
                ``accountant`` and the note ``town_accounts`` once the calendar has opened
                ``accounts_with``, and until then the line of ``witnesses`` that says when to come.
``elder``       asked about ``town_accounts`` or told it, or asked about the topic while the
                manager holds it: agrees to put the book right, and says so by the clock
                (``elder_yes``, ``elder_yes_now``, ``elder_yes_tomorrow``, ``elder_yes_late``),
                whether or not the manager has the note of the clan book.
``shopkeeper``  told ``clan_book`` or ``town_accounts``: ``shopkeeper``, with ``shopkeeper_trust``
                of trust, once; told ``told_by_granny``: ``shopkeeper_heard``.

Anyone of ``about.quarrel`` who is asked about the matter, or told a note of it, says the line it
names (``about.lines[person][subject]``). Once the book is put right, a person of ``after`` says
that line to all of it (the one of ``after_late``, where the elder did it without the scene).

**The scene.** Once the elder has agreed, at the first tick from ``scene.from`` to ``scene.to``
(minutes of the day) of any day at which the elder, ``granny`` and ``shopkeeper`` are at
``scene.place`` and none of them is in a talk with the manager, the elder puts the book right
(``watch``). Where the elder agrees too late on the last day, or the last day goes by, it is done
without the scene, at once. It raises trust, lowers the grudge of the two heads (``peace``), settles
the goals that hold by it in the same tick, and emits ``book_mended``: ``venue``, ``lines``
(``[{"npc", "zh", "en"}]`` of the elder, ``granny`` and ``shopkeeper``), ``seen`` (the manager was
at the place) and ``named`` (how many of the cast were there); without the scene there is no venue,
no line and nobody. A manager who was there writes it down as seen (``scene.prop``). One who was
not is told (``scene.missed``) by the first of the elder, ``granny``, ``shopkeeper`` or ``hub`` the
manager talks with, or by the paper of the next morning.

**What people say of each other** (``about``). Asked about a person (a family is asked as its head,
``families``), someone with a claim to make that the manager has not had from them makes it, and
someone who keeps something back keeps it back as ever. Otherwise ``lines[asked][subject]`` is said
in place of the same claim over again, of not knowing and of sending the manager to a hub; a pointer
to someone they heard it from still comes first, once a day for a topic. It is a line and no claim:
no note is written and nobody holds it. A pair of ``first`` says its line before anything else,
once, and from then on is answered as if it had none: the line comes at the first question whatever
the story, so it tells none of the stories apart. Once the book is put right, a pair of ``stale``
says ``after[asked][subject]``, or else the person's line of ``account.after``.

State, in the section ``player``; a key is there only once there is something to keep::

    "matter": {"agreed": {"tick", "from": day}, "thanked": true, "missed": true}
    "sent": {"day", "hub": [topic], "heard": [[person, topic]]}  of today: the topics the manager
                                         need not be sent to a hub about again, and the pointers to
                                         someone that a person heard it from
    "lined": [[person, subject]]         the pairs of ``first`` whose line has been said
    "public": {"book": {"tick", "venue", "there": [id], "scene"}}  once the book is put right
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from lantern_core.cognition.beliefs import SELF_SEEN, UNKNOWN, Belief, Claim
from lantern_core.world.bridge import clock, evidence, notebook, pointers, witnesses
from lantern_core.world.bridge.data import SCRIPT
from lantern_core.world.bridge.lore import lore

if TYPE_CHECKING:
    from lantern_core.world.bridge.answers import Reply
    from lantern_core.world.bridge.sim import Sim

TABLE: dict[str, Any] = SCRIPT.get("account") or {}
ABOUT: dict[str, Any] = SCRIPT.get("about") or {}
LINE = "account"  # the kind of a line on show (``converse.words``)
NOTES = ("told_by_granny", "clan_book", "town_accounts")
BOOK = "book"  # the key of ``public`` once the book is put right
SILENCE = {"zh": "……", "en": "..."}  # the words of a line that the table no longer has
MORNING_HOUR = 8  # from this hour of the next day the rest of the town knows


@dataclass(frozen=True, slots=True)
class Said:
    """What a person says in the matter or of somebody: the line on show, as ``(kind, arg, lead)``
    (``converse.words``), the ``answer`` of the event ``asked`` (``claim`` where the manager writes
    it down, else ``about``), and the note it is, if it is one."""

    line: tuple[str, str, str]
    answer: str = "about"
    prop: str | None = None
    entry: dict[str, Any] | None = None
    new: bool = False


def _line(code: str) -> Said:
    return Said((LINE, code, ""))


# ---------------------------------------------------------------------------- the words


def _words(row: dict[str, Any] | None) -> dict[str, str]:
    return dict(SILENCE) if row is None else {"zh": row["zh"], "en": row["en"]}


def words(person: str, code: str) -> dict[str, str]:
    """The two texts of a line of the kind ``LINE`` that ``person`` says: ``step.<name>``,
    ``about.<subject>``, ``about_after.<subject>``, ``after`` or ``after_late``."""
    part, _, name = code.partition(".")
    if part == "step":
        return _words(TABLE.get("steps", {}).get(name))
    if part in ("about", "about_after"):
        table = "lines" if part == "about" else "after"
        return _words(ABOUT.get(table, {}).get(person, {}).get(name))
    late = TABLE.get("after_late", {}).get(person) if code == "after_late" else None
    return _words(late or TABLE.get("after", {}).get(person))


def note_words(prop_id: str) -> dict[str, str] | None:
    """The words of a note of the matter as the notebook has it, or None for any other prop."""
    if not TABLE:
        return None
    for key in NOTES:
        if TABLE["notes"][key]["prop"] == prop_id:
            return _words(TABLE["notes"][key])
    scene = TABLE["scene"]
    return _words(scene["missed"]) if scene["prop"] == prop_id else None


def is_note(prop_id: str) -> bool:
    """Whether the prop is a note of the matter."""
    return note_words(prop_id) is not None


def table_lines(world_state: dict[str, Any]) -> list[dict[str, str]]:
    """What the heads say as they sit down to the meal: ``table.mended`` once the book has been put
    right, else ``table.plain``, in the order of the script."""
    if not TABLE:
        return []
    rows = TABLE["table"]["mended" if done(world_state) else "plain"]
    return [{"npc": row["npc"], **_words(row)} for row in rows]


def news_text() -> dict[str, str]:
    """The item of the paper that says the book was put right."""
    return _words(TABLE["scene"]["paper"])


def board_text() -> dict[str, str]:
    """The words of the deed on the board of the peace."""
    return _words(TABLE.get("board"))


# ---------------------------------------------------------------------------- the topic


def topic_id() -> str | None:
    """The topic of the manager's questions that stands for the matter."""
    return TABLE["topic"]["id"] if TABLE else None


def topic_label() -> dict[str, str]:
    return _words(TABLE.get("topic"))


def topic_for(person: str) -> dict[str, Any] | None:
    """The topic as a talk with ``person`` offers it, or None for a person who has nothing to say
    about it."""
    if not TABLE or person not in (*ABOUT.get("quarrel", {}), *_holders()):
        return None
    return {"id": topic_id(), "kind": "matter", "label": topic_label()}


def _holders() -> tuple[str, ...]:
    who = TABLE["who"]
    return (who["granny"], who["elder"], who["accountant"], who["shopkeeper"])


def _scene_people() -> list[str]:
    """The people of the scene, in the order of their lines."""
    who = TABLE["who"]
    return [who["elder"], who["granny"], who["shopkeeper"]]


# ---------------------------------------------------------------------------- what has happened


def done(world_state: dict[str, Any]) -> bool:
    """Whether the book has been put right."""
    return BOOK in world_state["player"]["public"]


def agreed(world_state: dict[str, Any]) -> dict[str, Any] | None:
    """``{"tick", "from"}`` once the elder has agreed to put the book right, else None."""
    return world_state["player"].get("matter", {}).get("agreed")


def state_is(world_state: dict[str, Any], what: str, day: int) -> bool:
    """The term ``book`` of the tasks: ``agreed``, the elder has agreed and the book is not put
    right yet; ``today``, and the scene can be on ``day``."""
    found = agreed(world_state)
    if found is None or done(world_state):
        return False
    return what == "agreed" or found["from"] <= day


def knows(world_state: dict[str, Any], person: str, tick: int) -> bool:
    """Whether ``person`` knows at ``tick`` that the book has been put right: those who were there
    at once, the others from the next morning."""
    book = world_state["player"]["public"].get(BOOK)
    if book is None:
        return False
    if person in book["there"]:
        return True
    return tick >= clock.at(book["tick"]).day * clock.CYCLE_TICKS + clock.hour_start(MORNING_HOUR)


def after_code(world_state: dict[str, Any], person: str) -> str:
    """The line of ``person`` once the book has been put right."""
    late = not world_state["player"]["public"][BOOK]["scene"]
    return "after_late" if late and person in TABLE.get("after_late", {}) else "after"


# ---------------------------------------------------------------------------- the notes


def _write(sim: Sim, teller: str, prop_id: str, claimed: str) -> tuple[dict[str, Any], bool]:
    """Write down a note as ``teller`` tells it, naming ``claimed`` as the source: an answer, and
    an entry heard from them. Returns the entry and whether it is new."""
    section, tick = sim.state["player"], sim.ctx.tick
    claim = Claim("_", teller, (notebook.PLAYER_ID,), prop_id, "assert", claimed, tick, "belief")
    claim_id = notebook.find_answer(section, claim) or notebook.add_answer(section, claim)
    belief = Belief(
        notebook.PLAYER_ID, prop_id, "assert", notebook.heard_confidence(1, "assert"), "heard",
        teller, claimed, 1, tick, claim_id,
    )  # fmt: skip
    return notebook.add_heard(section, belief)


def _note(sim: Sim, role: str, key: str, step: str) -> Said:
    """The person of ``role`` says ``steps.<step>``, and the manager has the note ``key`` from
    them."""
    prop_id = TABLE["notes"][key]["prop"]
    entry, new = _write(sim, TABLE["who"][role], prop_id, SELF_SEEN)
    return Said((LINE, f"step.{step}", ""), "claim", prop_id, entry, new)


def _key_of(topic: str) -> str | None:
    """Which of ``NOTES`` the topic is, or None."""
    return next((key for key in NOTES if TABLE["notes"][key]["prop"] == topic), None)


def _holds(section: dict[str, Any], key: str) -> bool:
    return notebook.by_prop(section, TABLE["notes"][key]["prop"]) is not None


# ---------------------------------------------------------------------------- the steps


def _granny(sim: Sim) -> Said:
    if _holds(sim.state["player"], "told_by_granny"):
        return _line("step.granny_again")
    if sim.now.day < TABLE["granny_from"]:
        return _line("step.granny_early")
    return _note(sim, "granny", "told_by_granny", "granny")


def _elder(sim: Sim, key: str | None, matter: bool) -> Said | None:
    """``key`` is the note that was asked about or told, and ``matter`` whether the question was of
    the topic itself."""
    section = sim.state["player"]
    if key == "town_accounts" or (matter and _holds(section, "town_accounts")):
        return _agree(sim)
    if agreed(sim.state) is not None:
        return _agree(sim)
    if key is not None or (matter and _holds(section, "told_by_granny")):
        return _note(sim, "elder", "clan_book", "elder_book")
    return _quarrel(TABLE["who"]["elder"])


def _accountant(sim: Sim, key: str | None, matter: bool) -> Said | None:
    section = sim.state["player"]
    if _holds(section, "town_accounts"):
        return _note(sim, "accountant", "town_accounts", "accountant")
    if key is None and not (matter and any(_holds(section, k) for k in NOTES)):
        return None
    item = next(row for row in SCRIPT["evidence"] if row["id"] == TABLE["accounts_with"])
    if not evidence.not_yet(item, sim.now):
        return _note(sim, "accountant", "town_accounts", "accountant")
    later = witnesses.later_line({"evidence": []}, TABLE["who"]["accountant"], [item], sim.now)
    return None if later is None else Said((witnesses.LATER, *later))


def _agree(sim: Sim) -> Said:
    """The elder agrees to put the book right and says when, by the clock."""
    world_state, section = sim.state, sim.state["player"]
    scene, today = TABLE["scene"], sim.now.day
    after_the_act = evidence.minute_of_day(sim.now) + sim.act_seconds // 60
    if sim.now.phase == clock.DAY and after_the_act < scene["to"]:
        now = evidence.minute_of_day(sim.now) >= scene["from"] and _together(world_state)
        code, day = ("elder_yes_now" if now else "elder_yes"), today
    elif today < sim.world.config["days"]:
        code, day = "elder_yes_tomorrow", today + 1
    else:
        code, day = "elder_yes_late", today
    matter = section.setdefault("matter", {})
    if "agreed" not in matter:
        matter["agreed"] = {"tick": sim.ctx.tick, "from": day}
    if code == "elder_yes_late":
        _put_right(sim, scene=False)
    return _line(f"step.{code}")


def _confide(sim: Sim) -> Said:
    """The shopkeeper says what was left unsaid, and trust grows by ``shopkeeper_trust``, once."""
    section = sim.state["player"]
    matter = section.setdefault("matter", {})
    if not matter.get("thanked"):
        from lantern_core.world.bridge import repute  # not at the top: cycle

        matter["thanked"] = True
        index = lore().index[TABLE["who"]["shopkeeper"]]
        repute.nudge(section, index, TABLE["shopkeeper_trust"])
    return _line("step.shopkeeper")


def _quarrel(person: str) -> Said | None:
    """The line that answers the matter for a person of ``about.quarrel``, or None."""
    subject = ABOUT.get("quarrel", {}).get(person)
    return None if subject is None else _line(f"about.{subject}")


def asked(sim: Sim, person: str, topic: str) -> Said | None:
    """What ``person`` answers to a question of ``topic`` in the matter, writing down what the
    answer tells, or None where the question is not of the matter or is answered as any other."""
    if not TABLE:
        return None
    who = TABLE["who"]
    key, matter = _key_of(topic), topic == topic_id()
    head = person == who["granny"] and topic in TABLE["granny_about"]
    if not (matter or head or key or topic == TABLE["scene"]["prop"]):
        return None
    if done(sim.state) and person in TABLE["after"]:
        return _line(after_code(sim.state, person))
    if person == who["granny"]:
        return _granny(sim)
    if person == who["elder"]:
        return _elder(sim, key, matter)
    if person == who["accountant"]:
        return _accountant(sim, key, matter)
    return _quarrel(person)


def told(sim: Sim, person: str, prop_id: str) -> Said | None:
    """What ``person`` says when the manager tells them a note of the matter, or None where they
    only take it in."""
    who, key = TABLE["who"], _key_of(prop_id)
    if done(sim.state):
        return _line(after_code(sim.state, person)) if person in TABLE["after"] else None
    if person == who["granny"]:
        return _line("step.granny_again") if key == "told_by_granny" else None
    if person == who["elder"]:
        return _elder(sim, key, False)
    if person == who["accountant"]:
        return _accountant(sim, key, False)
    if person == who["shopkeeper"]:
        return _line("step.shopkeeper_heard") if key == "told_by_granny" else _confide(sim)
    return _quarrel(person)


# ---------------------------------------------------------------------------- of each other


def subject_of(topic: str) -> str:
    """The person a question of ``topic`` is taken for: the head, for a family."""
    return ABOUT.get("families", {}).get(topic, topic)


def line_about(world_state: dict[str, Any], person: str, topic: str) -> str | None:
    """The code of the line that ``person`` has for a question of ``topic``, or None."""
    subject = subject_of(topic)
    if subject not in ABOUT.get("lines", {}).get(person, {}):
        return None
    if done(world_state) and subject in ABOUT.get("stale", {}).get(person, []):
        if subject in ABOUT.get("after", {}).get(person, {}):
            return f"about_after.{subject}"
        return after_code(world_state, person)
    return f"about.{subject}"


def town_subjects(person: str) -> list[str]:
    """The people of the town whom the script does not cast and that ``person`` has a line about:
    each is a topic in a talk with ``person``, and in no other."""
    registry = lore().book.registry
    return [s for s in ABOUT.get("lines", {}).get(person, {}) if registry.get(s) is None]


def about(sim: Sim, person: str, topic: str, said: Reply) -> Said | None:
    """The line of ``about`` that ``person`` says in place of ``said``, the answer they would give
    to a question of ``topic``, or None where that answer stands."""
    from lantern_core.world.bridge import answers  # not at the top: cycle

    code = line_about(sim.state, person, topic)
    if code is None:
        return None
    section, subject = sim.state["player"], subject_of(topic)
    if subject in ABOUT.get("first", {}).get(person, []):
        if [person, subject] in section.get("lined", []):
            return None
        section.setdefault("lined", []).append([person, subject])
        return _line(code)
    if said.kind == answers.EVASIVE or said.path in ("ignorance", "lie"):
        return None
    if said.claim is not None:
        claims = [claim for claim in (said.claim, said.rival) if claim is not None]
        had = all(notebook.find_answer(section, claim) is not None for claim in claims)
        return _line(code) if had else None
    pointer = pointers.direction(sim.state, person, topic)
    heard = pointer is not None and pointer.code == pointers.HEARD
    if heard and [person, topic] not in sent_today(section, sim.now.day, "heard"):
        send(section, sim.now.day, "heard", [person, topic])
        return None
    return _line(code)


def sent_today(section: dict[str, Any], day: int, kind: str) -> list[Any]:
    """What is kept of ``kind`` for ``day``: ``hub``, the topics that the manager was sent to a hub
    about or asked one about, and ``heard``, the ``[person, topic]`` of each pointer to someone
    that a person heard it from."""
    found = section.get("sent")
    return found.get(kind, []) if found and found["day"] == day else []


def send(section: dict[str, Any], day: int, kind: str, value: Any) -> None:
    """Keep ``value`` of ``kind`` for ``day``, forgetting what was kept of an earlier day."""
    found = section.get("sent")
    if not found or found["day"] != day:
        found = section["sent"] = {"day": day}
    kept = found.setdefault(kind, [])
    if value not in kept:
        kept.append(value)


# ---------------------------------------------------------------------------- the scene


def _together(world_state: dict[str, Any]) -> list[str]:
    """Those at the place of the scene, if the people of the scene are all there, else nobody."""
    from lantern_core.world.bridge import assembly  # not at the top: cycle

    here = assembly.audience(world_state, TABLE["scene"]["place"])
    return here if all(person in here for person in _scene_people()) else []


def watch(sim: Sim) -> None:
    """Each tick: the scene, once the elder has agreed to it."""
    if not TABLE or done(sim.state):
        return
    found = agreed(sim.state)
    if found is None:
        return
    now, scene = sim.now, TABLE["scene"]
    day_time = now.phase == clock.DAY
    minute = evidence.minute_of_day(now)
    if day_time and now.day >= found["from"] and scene["from"] <= minute <= scene["to"]:
        talk = sim.state["player"]["talk"]
        if _together(sim.state) and not (talk and talk["npc"] in _scene_people()):
            return _put_right(sim, scene=True)
    if now.day >= sim.world.config["days"] and (not day_time or minute > scene["to"]):
        _put_right(sim, scene=False)


def _put_right(sim: Sim, scene: bool) -> None:
    """The elder puts the book right, at the scene or, with ``scene`` False, without it."""
    from lantern_core.world.bridge import assembly, goals, peace, repute  # not at the top: cycle

    world_state, section, spec = sim.state, sim.state["player"], TABLE["scene"]
    place = spec["place"] if scene else None
    here = assembly.audience(world_state, spec["place"]) if scene else []
    seen = scene and evidence.within_reach(sim.world, section, spec["place"])
    section["public"][BOOK] = {
        "tick": sim.ctx.tick,
        "venue": place,
        "there": here if scene else _scene_people(),
        "scene": scene,
    }
    for person, amount in spec["trust"].items():
        repute.nudge(section, lore().index[person], amount)
    for head, amount in spec["grudge"].items():
        peace.lower_grudge(world_state, head, amount)
    if seen:
        notebook.add_seen(section, spec["prop"], sim.ctx.tick)
    elif scene:
        section.setdefault("matter", {})["missed"] = True
    goals.settle(sim)
    roles = ("elder", "granny", "shopkeeper")
    lines = [{"npc": TABLE["who"][role], **_words(spec[role])} for role in roles if scene]
    sim.emit("book_mended", venue=place, lines=lines, seen=seen, named=len(here))


def met(sim: Sim, person: str) -> None:
    """A talk opens: a manager who was not at the scene hears of it from one who can say."""
    missed = sim.state["player"].get("matter", {}).get("missed")
    if missed and person in (*_scene_people(), TABLE["who"]["hub"]):
        _tell_missed(sim, person)


def paper(sim: Sim) -> None:
    """The paper of the morning: a manager who was not at the scene reads of it."""
    if sim.state["player"].get("matter", {}).get("missed"):
        _tell_missed(sim, TABLE["who"]["writer"])


def _tell_missed(sim: Sim, teller: str) -> None:
    section = sim.state["player"]
    del section["matter"]["missed"]
    seen = teller in section["public"][BOOK]["there"]
    _write(sim, teller, TABLE["scene"]["prop"], SELF_SEEN if seen else UNKNOWN)
