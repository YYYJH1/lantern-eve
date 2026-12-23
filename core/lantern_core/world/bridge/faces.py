"""The people a story can lay the deed on, and what they answer to the manager (the table ``faces``
of the script). What is special about a person is all in the table.

A person with a ``deed`` gives an ``account`` of the night when asked about it (about themselves,
the things of ``about``, a prop that blames them or says where they were): the same words in every
story, kept as their claim the way an answer is, true or a lie as the story has it. Asked again
they say ``account_again``, and asked about their ``thing`` the line of it.

Told a note as it is (``faithful``), the items in hand that support it and that the table names
are put to them for good. They own up once a set of ``own_when`` that holds one of those items is
covered (``account`` in a set: the manager had asked them and had the account). If none is, they
answer with the first row of ``shown`` whose items have all been put to them and hold one of this
telling, or whose ``note`` is told. A note that blames them or their family, with nothing in hand
behind it, gets ``no_proof`` and costs the trust that blame costs, and one that the item of
``cleared`` supports gets ``cleared``. Any other note about themselves gets the line of their
thing, or, of where they were or if they have no thing, the account (not on record for that).
A note about themselves told in any other way (as the manager's own sighting, without its source,
made heavier or made up) puts nothing to them, and is answered as one with nothing in hand behind
it: in the same words and at the same cost in every story, so that no bluff finds out which story
it is. None of these is taken in as news: the person writes nothing down.

Owning up gives the manager the item of ``yields``, which no other way gives, and writes down what
they say (``yields.note``) as seen first-hand. After that they say ``after`` to whatever is asked
or told about the deed.

In a talk with them the frame has the words of their account as the notebook has them
(``player.talk.account``, ``account_text``), once they have given it, and once they have owned up
the words of that instead.

A person with no ``deed`` owns up when told a note of ``own_when_note``: they say ``own``, the
notebook gets the prop ``adds`` from them if it does not have it, and they keep nothing back from
the manager after that.

The table ``faces``, by person, every sentence a pair ``{zh, en}``. For a person with a deed::

    deed            the prop of the damage they did
    night           the prop of where they were, which their account claims
    about           topics that mean the night when they are asked about
    account, account_again      what they say of the night, the first time and after
    thing           what they say of what could give them away, asked or told of the ``topics``
                    listed in it (a person may have none)
    no_proof        to blame with nothing in hand behind it
    shown           rows ``{items | note, zh, en}``: what they answer to what is put to them
    own_when        sets ``{items, zh, en}``, tried in order: covered, one has them own up, and
                    say its sentence and then ``own`` and ``join``
    after           once they have owned up
    cleared         ``{item, zh, en}``: the item that speaks for them
    stand           what they say at a statement that blames them, made where they are
    yields          ``item`` (which owning up gives), ``prop`` and ``note`` (what is written down)
    invited         whether they are called to the hall once they have owned up
    appears         ``{place, act, from, to}``: where they spend those hours, once they have
                    owned up and until the truth is told

For a person with no deed: ``own_when_note`` (the props of the notes that have them own up),
``own`` (what they say) and ``adds`` (the prop the notebook gets from them).

State (``state["world"]["player"]``), each key only once there is something to keep::

    "put": {person: [item id]}      the items of evidence put to a person, in the order they were
    "faces": {person: {"account"?: claim id,     their account of the night, once asked
                       "cleared"?: tick,         when they were told of what speaks for them
                       "owned"?: tick}}          when they owned up

Lines are of the kind ``face``: ``npc`` is the person and ``arg`` one of ``account``,
``account_again``, ``thing``, ``no_proof``, ``after``, ``cleared``, ``shown.N`` (row N of
``shown``), ``own.N`` (the sentence of set N of ``own_when``, then ``own`` and ``join``) and
``own`` (a person with no deed). ``words`` makes the two texts. None of them is ever sent to a
model (``replies``).

Events: ``owned`` (``npc``, ``item``, ``entry``), when a person with a deed owns up.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from lantern_core.cognition.beliefs import SELF_SEEN, UNKNOWN, Belief, Claim
from lantern_core.cognition.props import AT_PRED, Prop, lineage
from lantern_core.world.bridge import clock, goals_ending, notebook, notes, phrases, repute
from lantern_core.world.bridge.data import SCRIPT
from lantern_core.world.bridge.lore import BLAME_PREDS, lore

if TYPE_CHECKING:
    from lantern_core.world.bridge.sim import Sim

TABLE: dict[str, Any] = SCRIPT.get("faces") or {}
LINE = "face"  # the kind of the lines
ACCOUNT = "account"  # in a set of ``own_when``: the person has given their account
OWNED_PRED = "owned_up"  # the predicate of what a person who owns up says of themselves
CLEARED_TRUST = 4  # trust won with a person who is told of what speaks for them
FACED, CLEARED, OWNED = "faced", "cleared", "owned"  # outcomes of a telling


@dataclass(frozen=True, slots=True)
class Answer:
    """What a person of the table answers to a question, and the fields of its ``asked`` event."""

    code: str  # of the line
    kind: str  # "claim" or "evasive"
    path: str = ""
    prop: str | None = None
    source: str | None = None
    entry: dict[str, Any] | None = None  # of the notebook
    new: bool = False


@dataclass(frozen=True, slots=True)
class Told:
    """What a person of the table answers to a telling. ``unproven``: it blames them or their
    family and nothing in hand is behind it, so it costs the trust that blame costs."""

    outcome: str
    code: str
    unproven: bool = False


# ---------------------------------------------------------------------------- the table and state


def _full(person: str) -> dict[str, Any] | None:
    """The entry of a person with a deed, or None."""
    entry = TABLE.get(person)
    return entry if entry is not None and entry.get("deed") else None


def _state(section: dict[str, Any], person: str) -> dict[str, Any]:
    return section.get("faces", {}).get(person, {})


def _keep(section: dict[str, Any], person: str) -> dict[str, Any]:
    return section.setdefault("faces", {}).setdefault(person, {})


def owned(section: dict[str, Any], person: str) -> bool:
    return "owned" in _state(section, person)


def unput(section: dict[str, Any], person: str) -> list[str]:
    """The items in hand that a row of ``shown`` of ``person`` names and that have not been put to
    them; none for a person who has owned up."""
    entry = _full(person)
    if entry is None or owned(section, person):
        return []
    put = section.get("put", {}).get(person, ())
    named = {item for row in entry["shown"] for item in row["items"]}
    return [item for item in section["evidence"] if item in named and item not in put]


def to_face(section: dict[str, Any]) -> str | None:
    """The person the manager has the most to put to (the first of the table among equals), or
    None if there is nothing to put to anybody."""
    counted = [(len(unput(section, person)), -n, person) for n, person in enumerate(TABLE)]
    most, _, person = max(counted)
    return person if most else None


def account_of(section: dict[str, Any], person: str) -> str | None:
    """The id of the claim that is the person's account of the night, once they have given it."""
    return _state(section, person).get(ACCOUNT)


def account_text(world_state: dict[str, Any], person: str) -> dict[str, str] | None:
    """The words of the notebook for what ``person`` said of the night, once they have said it:
    what they owned up to, if they have."""
    section = world_state["player"]
    full = _full(person)
    if full is not None and owned(section, person):
        return _two(full["yields"]["note"])
    claim_id = account_of(section, person)
    if claim_id is None:
        return None
    claim = notebook.answer(section, claim_id)
    entry = notebook.by_prop(section, claim.prop)
    if entry is not None and notebook.belief_of(entry).teller != person:
        entry = None  # written down from somebody else: say the thing, not their words for it
    return notebook.record_text(notebook.view(world_state["social"])[claim.prop], entry)


def said_by(section: dict[str, Any], person: str) -> frozenset[str]:
    """The props a person has told the manager by owning up: they deny none of them."""
    entry = _full(person)
    if entry is None or not owned(section, person):
        return frozenset()
    item = next(i for i in SCRIPT["evidence"] if i["id"] == entry["yields"]["item"])
    return frozenset([*item["supports"], entry["yields"]["prop"]])


def holds_nothing_back(section: dict[str, Any], person: str) -> bool:
    """Whether a person with no deed has owned up, and keeps nothing back from the manager."""
    return person in TABLE and _full(person) is None and owned(section, person)


def admission(person: str, prop_id: str) -> tuple[str, str] | None:
    """The words of the note the manager writes when ``person`` owns up, if ``prop_id`` is its
    prop."""
    entry = _full(person)
    if entry is None or entry["yields"]["prop"] != prop_id:
        return None
    note = entry["yields"]["note"]
    return note["zh"], note["en"]


def stands_for(item_id: str, prop_id: str) -> bool:
    """Whether ``item_id`` is the item of an owning up and ``prop_id`` the prop of its note."""
    return any(
        (yields := entry.get("yields")) is not None
        and (yields["item"], yields["prop"]) == (item_id, prop_id)
        for entry in TABLE.values()
    )


def words(person: str, code: str) -> dict[str, str]:
    """The two texts of a line of the kind ``face``."""
    entry = TABLE[person]
    name, _, number = code.partition(".")
    if name == "shown":
        return _two(entry["shown"][int(number)])
    if name == "own" and number:
        said = phrases.joined(_two(entry["own_when"][int(number)]), _two(entry["own"]))
        return phrases.joined(said, _two(entry["join"]))
    return _two(entry[name])


def _two(text: dict[str, Any]) -> dict[str, str]:
    return {"zh": text["zh"], "en": text["en"]}


# ---------------------------------------------------------------------------- what is about them


def _thing_topics(entry: dict[str, Any]) -> list[str]:
    return entry["thing"]["topics"] if entry.get("thing") else []


def _of_the_night(person: str, entry: dict[str, Any], topic: str, prop: Prop | None) -> bool:
    """Whether a question of ``topic`` is about the night for ``person``: themselves, a thing or a
    prop of ``about``, or a prop that blames them or says where they were."""
    if topic == person or topic in entry["about"]:
        return True
    if prop is None or prop.arg("who") != person:
        return False
    blaming = not prop.neg and prop.pred in BLAME_PREDS
    return blaming or prop.pred == AT_PRED or prop.id == entry["yields"]["prop"]


def _about_the_deed(person: str, entry: dict[str, Any], topic: str, prop: Prop | None) -> bool:
    """Whether a question or a note of ``topic`` is about the night, their thing or who or what
    broke the thing that the story opens with."""
    if _of_the_night(person, entry, topic, prop) or topic in _thing_topics(entry):
        return True
    return prop is not None and goals_ending.about_the_conflict(prop)


# ---------------------------------------------------------------------------- where they are


def _standing_by(world_state: dict[str, Any], person: str) -> bool:
    """Whether ``person`` has owned up and the truth is not told yet."""
    from lantern_core.world.bridge import goals  # not at the top: goals reads what reads this

    section = world_state["player"]
    return owned(section, person) and not goals.flag_up(world_state, goals.TRUTH_TOLD)


def _evening(
    world_state: dict[str, Any], person: str, now: clock.Now
) -> tuple[str, str, int, int] | None:
    """The act and the place of the evening ``person`` keeps since they owned up, and the ticks of
    today at which it begins and ends; None if they keep none."""
    entry = _full(person)
    appears = None if entry is None else entry.get("appears")
    if not appears or not _standing_by(world_state, person):
        return None
    dawn = now.tick - now.cycle_tick
    begins, ends = (dawn + clock.hour_start(appears[key]) for key in ("from", "to"))
    return appears["act"], appears["place"], begins, ends


def expected(world_state: dict[str, Any], person: str, now: clock.Now) -> tuple[str, str] | None:
    """The act and the place where ``person`` is to be now instead of where their day has them."""
    found = _evening(world_state, person, now)
    if found is None or not found[2] <= now.tick < found[3]:
        return None
    return found[0], found[1]


def leaves_at(world_state: dict[str, Any], person: str, now: clock.Now, stop: int) -> int:
    """``stop``, the tick at which the routine takes ``person`` away from where they are, as the
    evening they keep changes it."""
    found = _evening(world_state, person, now)
    if found is None or now.tick >= found[3]:
        return stop
    return min(stop, found[2]) if now.tick < found[2] else found[3]


def called(world_state: dict[str, Any]) -> list[str]:
    """Who is called to the hall with the others for having owned up, until the truth is told."""
    return [
        person
        for person, entry in TABLE.items()
        if entry.get("invited") and _standing_by(world_state, person)
    ]


# ---------------------------------------------------------------------------- asked


def asked(sim: Sim, person: str, topic: str) -> Answer | None:
    """What a person of the table answers to a question of ``topic``, writing down their account
    if they give it, or None if they answer it as anyone does."""
    entry = _full(person)
    if entry is None:
        return None
    section = sim.state["player"]
    prop = notebook.view(sim.state["social"]).get(topic)
    if owned(section, person):
        if not _about_the_deed(person, entry, topic, prop):
            return None
        said = entry["yields"]["prop"]
        written = notebook.by_prop(section, said)
        return Answer("after", "claim", "belief", said, SELF_SEEN, written)
    if topic in _thing_topics(entry):
        return Answer("thing", "evasive")
    if not _of_the_night(person, entry, topic, prop):
        return None
    given = account_of(section, person)
    if given is not None:
        claim = notebook.answer(section, given)
        written = notebook.by_prop(section, claim.prop)
        return Answer(
            "account_again", "claim", claim.path, claim.prop, claim.claimed_source, written
        )
    claim = _account(sim, person, entry)
    claim_id, written, new = notebook.take_answer(sim.state, person, claim)
    _keep(section, person)[ACCOUNT] = claim_id
    sim.told.append((person, claim.prop))
    return Answer(ACCOUNT, "claim", claim.path, claim.prop, claim.claimed_source, written, new)


def _account(sim: Sim, person: str, entry: dict[str, Any]) -> Claim:
    """What ``person`` claims of where they were: what they saw for themselves, and else the lie
    the script gives them."""
    night, lo = entry["night"], lore()
    to, tick = (notebook.PLAYER_ID,), sim.ctx.tick
    held = notes.store(sim.state["social"], person).get(night)
    if held is None or held.source != "saw":
        for envelope in lo.book.lies:
            for template in envelope.templates if envelope.holder == person else ():
                if template.kind == "claim" and template.prop == night:
                    return Claim(
                        "_", person, to, night, "lie", template.claimed_source or UNKNOWN, tick,
                        "lie", template_id=template.id,
                    )  # fmt: skip
    return Claim("_", person, to, night, "assert", SELF_SEEN, tick, "belief")


# ---------------------------------------------------------------------------- told


def told(sim: Sim, index: int, person: str, prop: Prop, how: str) -> Told | None:
    """What a person of the table answers when the manager tells them ``prop`` in the way ``how``,
    or None if they take it as anyone does. The items it puts to them are kept. Only a note told as
    it is has anything in hand behind it."""
    entry = TABLE.get(person)
    if entry is None:
        return None
    section = sim.state["player"]
    view = notes.PropView({prop.id: prop}, notebook.view(sim.state["social"]))
    story = set(lineage(prop.id, view))  # the prop, and what it was made from
    if _full(person) is None:
        if how != "faithful" or not story & set(entry["own_when_note"]):
            return None
        return Told(FACED if owned(section, person) else OWNED, "own")
    if owned(section, person):
        return Told(FACED, "after") if _about_the_deed(person, entry, prop.id, prop) else None
    in_hand = section["evidence"] if how == "faithful" else ()
    held = [item for item in SCRIPT["evidence"] if item["id"] in in_hand]
    cleared = entry["cleared"]["item"]
    if any(item["id"] == cleared and story & set(item["supports"]) for item in held):
        mine = _keep(section, person)
        if "cleared" not in mine:
            mine["cleared"] = sim.ctx.tick
            repute.nudge(section, index, CLEARED_TRUST, "cleared")
        return Told(CLEARED, "cleared")
    found = _put(section, person, entry, story, held)
    if found is not None:
        return found
    from lantern_core.world.bridge import speak  # not at the top: it reads this module

    if speak.blames(lore(), prop, person):
        backed = any(story & set(item["supports"]) for item in held)
        return Told(FACED, "no_proof", unproven=not backed)
    if prop.id in _thing_topics(entry):
        return Told(FACED, "thing")
    if prop.arg("who") != person:
        return None
    if prop.pred != AT_PRED and entry.get("thing"):
        return Told(FACED, "thing")
    again = account_of(section, person) is not None
    return Told(FACED, "account_again" if again else ACCOUNT)


def _put(
    section: dict[str, Any],
    person: str,
    entry: dict[str, Any],
    story: set[str],
    held: list[dict[str, Any]],
) -> Told | None:
    """Put to a person the items in hand that back what they are told, and what comes of it: they
    own up, or answer with a row of ``shown``, or neither (None)."""
    known = {item for row in entry["shown"] for item in row["items"]}
    known |= {item for one in entry["own_when"] for item in one["items"] if item != ACCOUNT}
    matched = {item["id"] for item in held if item["id"] in known and story & set(item["supports"])}
    if matched:
        put = section.setdefault("put", {}).setdefault(person, [])
        new = [item["id"] for item in held if item["id"] in matched and item["id"] not in put]
        put.extend(new)
        given = set(put) | ({ACCOUNT} if account_of(section, person) is not None else set())
        for n, one in enumerate(entry["own_when"]):
            if set(one["items"]) <= given and matched & set(one["items"]):
                return Told(OWNED, f"own.{n}")
    before = set(section.get("put", {}).get(person, ()))
    for n, row in enumerate(entry["shown"]):
        rows = set(row["items"])
        if (rows and rows <= before and rows & matched) or story & set(row["note"]):
            return Told(FACED, f"shown.{n}")
    return None


def own_up(sim: Sim, person: str) -> None:
    """``person`` owns up, as their answer to a telling: the manager has what they say, and from a
    person with a deed the item of ``yields``."""
    section, entry = sim.state["player"], TABLE[person]
    _keep(section, person)["owned"] = sim.ctx.tick
    if not entry.get("deed"):
        if notebook.by_prop(section, entry["adds"]) is None:
            _write(sim, person, entry["adds"])
        return
    yields = entry["yields"]
    section["evidence"].append(yields["item"])
    written = _write(sim, person, yields["prop"])
    sim.emit("owned", npc=person, item=yields["item"], entry=written["id"])


def _write(sim: Sim, person: str, prop_id: str) -> dict[str, Any]:
    """Write down what ``person`` tells the manager of themselves, as seen first-hand."""
    section, tick = sim.state["player"], sim.ctx.tick
    claim = Claim("_", person, (notebook.PLAYER_ID,), prop_id, "assert", SELF_SEEN, tick, "belief")
    belief = Belief(
        notebook.PLAYER_ID,
        prop_id,
        "assert",
        notebook.heard_confidence(1, "assert"),
        "heard",
        person,
        SELF_SEEN,
        1,
        tick,
        notebook.add_answer(section, claim),
    )
    entry, _ = notebook.add_heard(section, belief)
    sim.told.append((person, prop_id))
    return entry
