"""What a sentence the manager typed in a talk means: which act of the game, and about what.

In a talk the player may type a sentence before choosing an act (the action ``say``, offered to
``player`` as ``ACTIONS``). The core puts what can be done in this talk now before a cheap model as
lists of ids (``menu``), the model answers with one act and one id, and the core checks the answer
against the lists as they stand when the answer lands (``meaning``). An id may come with its
square brackets or with what stands after it, and a word for the act that is none of the game's is
read by the list its id is in, when that is the requests or the pledges. Nothing is done with the
answer: the event ``meant`` says what the sentence was heard as, the page shows that to the player,
and when the player says yes it sends the ordinary action. A game in which nobody types has the
state, the frames and the events that it has without this module.

The request goes to the cheap tier in the category ``intent``, with two messages (``messages``), and
it is good only while the talk it was asked in is open. A row of the kind ``intent`` is kept for it
in the section ``speech`` while it is in flight (``replies``), and its result comes here through
``speech.on_result`` (``landed``). This module is not a subsystem.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from lantern_core.cognition import contract
from lantern_core.inputs import InputError
from lantern_core.world.bridge import (
    categories,
    clock,
    context,
    converse,
    notebook,
    offers,
    prompts,
    replies,
    speech,
    tiers,
    voices,
)
from lantern_core.world.bridge.speech_data import SPEECH

if TYPE_CHECKING:
    from lantern_core.world.bridge.sim import Sim
    from lantern_core.world.bridge.world import BridgeWorld

KIND = replies.INTENT  # the kind of the row in the section ``speech``
VERB = "say"
MAX_TOKENS = 80
SURE = 50  # a confidence below this is not an understanding
ACTS = ("ask", "ask_source", "tell", "entrust", "promise", "gift", "leave", "none")
BARE = ("gift", "leave")  # the acts that need no id
WAYS = ("faithful", "as_seen")  # the ways of telling that the town puts forward (``offers.tell``)
EMPTY, NOTHING_ASKED, NOTHING_SAID = "(none)", "(nothing)", "(nothing yet)"  # in the messages
ACT, UNCLEAR, UNHEARD = "act", "unclear", "unheard"  # the results of the event ``meant``
AROUND = re.compile(r"^[\s\[\]]+|[\s\[\]]+$")  # blanks and square brackets at the ends of an id


# ----------------------------------------------------------------------------- what can be done


@dataclass(frozen=True, slots=True)
class Menu:
    """What can be done in a talk now, as the frame has it: the topics that are not entries of the
    notebook and those that are, the ids of the entries whose source can be asked, and the offers of
    ``tell``, ``entrust`` and ``promise``. A caller must not change what it gets."""

    topics: tuple[dict[str, Any], ...]
    notes: tuple[dict[str, Any], ...]
    sources: tuple[str, ...]
    tell: tuple[dict[str, Any], ...]
    requests: tuple[dict[str, Any], ...]
    pledges: tuple[dict[str, Any], ...]


def menu(world: BridgeWorld, world_state: dict[str, Any], tick: int) -> Menu:
    """What can be done in the open talk at ``tick``. It is made by the functions that make the
    frame, so that it never offers what the page does not, and the other way round."""
    from lantern_core.world.bridge import player  # not at the top: player reads this module

    section = world_state["player"]
    person = section["talk"]["npc"]
    wired = notebook.wire(world, world_state)
    tastes = player.tastes_to_ask(world, world_state, wired)
    topics = offers.topics(world, wired, tastes, person)
    return Menu(
        topics=tuple(row for row in topics if row["kind"] != "entry"),
        notes=tuple(row for row in topics if row["kind"] == "entry"),
        sources=tuple(entry["id"] for entry in section["notebook"] if entry["trail"]),
        tell=tuple(offers.tell(world_state)),
        requests=tuple(offers.entrust(world, world_state, person)),
        pledges=tuple(offers.promise(world, world_state, person, clock.at(tick).day)),
    )


# ----------------------------------------------------------------------------- the messages


def _line(row: Mapping[str, Any]) -> str:
    """One choice as a line of a list: its id in square brackets and what it is called."""
    return f"[{row['id']}] {row['label']['zh']} / {row['label']['en']}"


def _list(lines: list[str]) -> str:
    return "\n".join(lines) if lines else EMPTY


def _other_names(row: Mapping[str, Any], calls: Mapping[str, Mapping[str, str]]) -> list[str]:
    """The other names of the topic ``row``: those of the speech tables, then those the person of
    the talk uses (``calls``), each in Chinese and then in English, without the words of the label
    and without repeats."""
    known, own = SPEECH["aliases"].get(row["id"], {}), calls.get(row["id"], {})
    names = [*known.get("zh", ()), *known.get("en", ())]
    names += [own[lang] for lang in ("zh", "en") if lang in own]
    found: list[str] = []
    for name in names:
        if name not in (row["label"]["zh"], row["label"]["en"]) and name not in found:
            found.append(name)
    return found


def _topic_line(row: Mapping[str, Any], calls: Mapping[str, Mapping[str, str]]) -> str:
    others = _other_names(row, calls)
    return _line(row) + (f" ({', '.join(others)})" if others else "")


def messages(
    world: BridgeWorld, world_state: dict[str, Any], tick: int, words: str
) -> list[dict[str, str]]:
    """The two messages that ask what ``words`` mean in the open talk at ``tick``: the choices as
    lists of ids (``menu``), the return the person asks for now (``context.wants``), the line on
    show and the sentence, as quoted data.

    The line on show is given as the manager read it, in the person's own voice
    (``converse.words``), because it is what the sentence answers. The other prompts use the plain
    words of the town.
    """
    section = world_state["player"]
    person = section["talk"]["npc"]
    today = clock.at(tick).day
    found = menu(world, world_state, tick)
    wanted = context.wants(world, world_state, person, today, list(found.requests))
    line = section["line"]
    last = NOTHING_SAID
    if line and line[0] == person:
        last = prompts.quote(converse.words(world_state, line, today=today)["zh"])
    calls = voices.calls(person)
    return prompts.intent_messages(
        {
            "name": prompts.both(world.cast.data["people"][world.cast.index[person]]),
            "topics": _list([_topic_line(row, calls) for row in found.topics]),
            "notes": _list([_line(row) for row in found.notes]),
            "requests": _list([_line(row) for row in found.requests]),
            "pledges": _list([_line(row) for row in found.pledges]),
            "wanted": NOTHING_ASKED if wanted is None else _line(wanted["offer"]),
            "last": last,
            "words": prompts.quote(words),
        }
    )


# ----------------------------------------------------------------------------- the answer


def _listed(ident: str, ids: Sequence[str]) -> str | None:
    """The id of ``ids`` that ``ident`` gives, or None: the text without blanks and square brackets
    at its ends if that is one, else the longest of them that the text begins with and goes on from
    with ``]``, ``:`` or a blank."""
    text = AROUND.sub("", ident)
    if text in ids:
        return text
    found = []
    for one in ids:
        after = text[len(one) : len(one) + 1]
        if text.startswith(one) and (after in ("]", ":") or after.isspace()):
            found.append(one)
    return max(found, key=len, default=None)


def _choice(found: Menu, act: str, ident: str, way: str) -> str | None:
    """The id that ``act`` on ``ident`` stands for among the choices of ``found``, or None if it
    is not in the list of the act. An id that is copied with its brackets or with what stands after
    it is still that id (``_listed``). That of ``tell`` is the id of its offer,
    ``{entry}:{way}``."""
    if act == "tell":
        offered = [offer["id"] for offer in found.tell]
        entries = [one.removesuffix(":faithful") for one in offered if one.endswith(":faithful")]
        entry = _listed(ident, entries)
        if entry is None:
            return None
        # what the manager saw themselves can only be told as it is
        return f"{entry}:{way}" if f"{entry}:{way}" in offered else f"{entry}:faithful"
    if act == "ask":
        ids = [row["id"] for row in (*found.topics, *found.notes)]
    elif act == "ask_source":
        ids = list(found.sources)
    else:
        ids = [row["id"] for row in (found.requests if act == "entrust" else found.pledges)]
    return _listed(ident, ids)


def _act_of(found: Menu, ident: Any) -> str | None:
    """The act that the list of ``ident`` stands for, when the answer's own word for the act is no
    act of the game: ``entrust`` for a request, ``promise`` for a pledge, and None for anything else
    or an id that is in both lists."""
    if not isinstance(ident, str):
        return None
    acts = [act for act in ("entrust", "promise") if _choice(found, act, ident, "") is not None]
    return acts[0] if len(acts) == 1 else None


def meaning(text: str, found: Menu) -> tuple[str | None, str | None, str]:
    """What the reply of a model says a sentence means, checked against the choices of ``found``,
    as ``(act, id, cause)``. With an act the cause is "", and the id is None for ``gift`` and
    ``leave``, which need none. Without an act both are None and the cause says why:

    ``reply``    no object in the text, an act that is not one, a ``confidence`` that is not a whole
                 number from 0 to 100, or a way of telling that is not one;
    ``none``     the sentence is no act of the game;
    ``unsure``   a confidence below ``SURE``;
    ``id``       an id that is not in the list of the act.

    A word for the act that is no act of the game is read as ``entrust`` or ``promise`` when the id
    is in the list of that one alone (``_act_of``).
    """
    reply = contract.first_object(text)
    act = None if reply is None else reply.get("act")
    if reply is None or not isinstance(act, str):
        return None, None, "reply"
    if act not in ACTS:
        act = _act_of(found, reply.get("id"))
        if act is None:
            return None, None, "reply"
    if act == "none":
        return None, None, "none"
    sure = reply.get("confidence")
    if type(sure) is not int or not 0 <= sure <= 100:
        return None, None, "reply"
    if sure < SURE:
        return None, None, "unsure"
    if act in BARE:
        return act, None, ""
    way = "faithful"
    if act == "tell" and reply.get("way") not in (None, ""):
        way = reply["way"]
        if way not in WAYS:
            return None, None, "reply"
    ident = reply.get("id")
    chosen = _choice(found, act, ident, way) if isinstance(ident, str) else None
    if chosen is None:
        return None, None, "id"
    return act, chosen, ""


def _meant(
    sim: Sim,
    row: Mapping[str, Any],
    result: str,
    act: str | None,
    ident: str | None,
    cause: str,
) -> None:
    sim.emit(
        "meant",
        npc=row["npc"],
        say=row["say"],
        result=result,
        act=act,
        id=ident,
        cause=cause,
    )


def landed(sim: Sim, row: Mapping[str, Any], status: str, text: str) -> None:
    """Take in the result of the request of ``row`` and say what the sentence was heard as (the
    event ``meant``): read against the choices of this moment, or, for a result that is not ``ok``,
    as not heard, with the cause (``speech.cause_of``). Nothing else is done."""
    if status != "ok":
        return _meant(sim, row, UNHEARD, None, None, speech.cause_of(status, text))
    act, ident, cause = meaning(text, menu(sim.world, sim.state, sim.ctx.tick))
    _meant(sim, row, UNCLEAR if act is None else ACT, act, ident, cause)


def lost(sim: Sim, row: Mapping[str, Any]) -> None:
    """The request of ``row`` is gone with its talk still open and nothing landed: the sentence was
    not heard."""
    _meant(sim, row, UNHEARD, None, None, "error")


# ----------------------------------------------------------------------------- the action


def validate(world: BridgeWorld, body: dict[str, Any]) -> dict[str, Any]:
    """``{"words": text}``: what the manager typed, as one line of plain text (it may be empty; see
    ``converse.words_field``)."""
    where = "player action say"
    if "words" not in body:
        raise InputError(f"{where}: words must be a text")
    out = converse.plain(body, VERB)
    out["words"] = converse.words_field(body, where)
    return out


def apply(sim: Sim, body: dict[str, Any]) -> None:
    """Ask a model which act the sentence means. It takes no game time and changes nothing else.
    Rejected: ``not_talking``, ``no_words``, and ``waiting`` while a request of the talk is in
    flight."""
    if not sim.state["player"]["talk"]:
        return converse.ack(sim, body, "not_talking")
    if not body["words"]:
        return converse.ack(sim, body, "no_words")
    if replies.waiting(sim.state):
        return converse.ack(sim, body, "waiting")
    converse.ack(sim, body)
    asked = messages(sim.world, sim.state, sim.ctx.tick, body["words"])
    replies.issue(
        sim,
        KIND,
        VERB,
        tiers.CHEAP,
        asked,
        MAX_TOKENS,
        category=categories.INTENT,
        say=body["action_id"],
    )


ACTIONS = {"say": (validate, apply)}
