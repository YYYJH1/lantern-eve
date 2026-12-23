"""A yes that waits: somebody who said yes to helping at the bridge and is not a helper yet.

A request to ``join`` that is agreed to brings the person in at once where the score is
``entrust.JOIN_MARGIN`` over the price, and with any score once the crew is ready. With less
they take one off the number of acquaintances they wait for (``goals.lower_threshold``) and may
still want to see some there first (``goals_call.waiting_for``). Before the manager has called for
helpers nobody comes on such a yes, however few they wait for. The line over their head says which
of the two it is: ``will_wait``, with the number they still want to see there, or ``will_call``,
from somebody who waits for the call alone. Each person who can help has words of their own for
both (``helping`` in ``content/lines``, ``voices.helping``). They are lines of the rules, and no
model is asked about them.

The event ``entrusted`` of a ``join`` or a ``persuade`` that is agreed to says what has become of
the person who would help (``outcome``), and a ``join`` also whom they know that the manager could
ask (``friends``). The number the manager was told of somebody who said yes and is not in is kept
(``keep``), and the board of the frame lists them by it (``listed``), so that nothing the manager
was not told shows there: how far a person trusts the manager, which moves what they wait for, is
not told.

State (``state["world"]["player"]``, only once there is something to keep): ``willing``, ``{person:
[waits, known]}``, the number they wait for as the manager was told it, and how many of their
acquaintances were helpers then.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from lantern_core.world.bridge import goals_call, numerals, voices

if TYPE_CHECKING:
    from lantern_core.world.bridge.world import BridgeWorld

LINE = "willing"  # the kind of a line on show: ``arg`` is its code, ``lead`` its number or ""
WAIT, CALL = "will_wait", "will_call"
CODES = (WAIT, CALL)
# what stands for ``{faces}`` in the English, by the number of people the person wants to see
FACES = (
    "one more familiar face",
    "two more familiar faces",
    "three more familiar faces",
    "four more familiar faces",
    "five more familiar faces",
    "six more familiar faces",
)
FRIENDS = 3  # the most that ``friends`` names


def words(npc: str, code: str, lead: str, until: int) -> dict[str, str]:
    """The two texts of a line of a yes that waits as ``npc`` says it: ``lead`` is the number of
    acquaintances they want to see there, or "" for ``will_call``, which writes none."""
    said = voices.helping(npc, code, until)
    if not lead:
        return said
    count = int(lead)
    return {
        "zh": said["zh"].replace("{n}", numerals.zh_count(count)),
        "en": said["en"].replace("{faces}", FACES[count - 1]),
    }


def outcome(
    world: BridgeWorld, world_state: dict[str, Any], person: str, sure: bool, pending: bool
) -> dict[str, Any]:
    """What has become of ``person``, who was asked to help and said yes: ``joined``, ``called``
    (whether the manager has called for helpers) and ``waits``, how many acquaintances they still
    want to see there, 0 for somebody who is a helper. ``sure`` is a yes that brings them in
    whoever else is there, and ``pending`` one that is not acted on yet (``entrust.watch``), for
    which ``waits`` is what it will leave."""
    call = world_state["goals"]["call"]
    joined = goals_call.has_joined(call, person)
    if joined or (pending and sure):
        waits = 0
    elif pending:
        waits = goals_call.waiting_once_asked(world, world_state, person)
    else:
        waits = goals_call.waiting_for(world, world_state, person)
    return {"joined": joined, "called": call["open"] >= 0, "waits": waits}


def line(said: dict[str, Any], sure: bool) -> tuple[str, str] | None:
    """The code and the number of the line of a yes to ``join`` that leaves the person waiting, or
    None where they come: ``said`` is what ``outcome`` gives, and ``sure`` as it takes it."""
    if said["joined"] or sure:
        return None
    if said["waits"]:
        return WAIT, str(said["waits"])
    return None if said["called"] else (CALL, "")


def _turned_down(world_state: dict[str, Any], person: str, day: int) -> bool:
    """Whether ``person`` said no today to helping (``said_no``, under ``entrust.key_of``)."""
    row = world_state["player"].get("said_no", {}).get(f"{person}|join|")
    return row is not None and row[0] == day


def friends(world: BridgeWorld, world_state: dict[str, Any], person: str, day: int) -> list[str]:
    """Up to ``FRIENDS`` people whom ``person`` knows, who can help, are not helpers and have not
    turned the manager down today: those who wait for the fewest others first, then in the order
    of the cast."""
    call = world_state["goals"]["call"]
    found = [
        other
        for other in goals_call.lay(world).knows[person]  # in the order of the cast
        if not goals_call.has_joined(call, other) and not _turned_down(world_state, other, day)
    ]
    found.sort(key=lambda other: goals_call.waiting_for(world, world_state, other))
    return found[:FRIENDS]


def keep(world: BridgeWorld, world_state: dict[str, Any], person: str, waits: int) -> None:
    """Write down what the manager has just been told of ``person``: that they want to see
    ``waits`` acquaintances there, when so many of theirs were helpers already."""
    known = goals_call.known_to_have_joined(world, world_state["goals"]["call"], person)
    world_state["player"].setdefault("willing", {})[person] = [waits, known]


def forget(section: dict[str, Any], person: str) -> None:
    """``person`` took their yes back: nothing is kept of it."""
    rows = section.get("willing")
    if rows is not None and rows.pop(person, None) is not None and not rows:
        del section["willing"]


def listed(world: BridgeWorld, world_state: dict[str, Any]) -> list[dict[str, Any]]:
    """Who said yes to the manager, asked in person by ``join``, and is not a helper, in the order
    of the cast, each ``{"npc", "waits"}``: the number the manager was told, less the acquaintances
    of theirs who have joined since. Nobody once the crew is ready (``goals_call.crew_ready``),
    since the call takes nobody more."""
    call = world_state["goals"]["call"]
    told = world_state["player"].get("willing", {})
    if not told or goals_call.crew_ready(world, call):
        return []
    found = []
    for person in goals_call.lay(world).helpers:  # the order of the cast
        if person not in told or goals_call.has_joined(call, person):
            continue
        waits, known = told[person]
        since = goals_call.known_to_have_joined(world, call, person) - known
        found.append({"npc": person, "waits": max(0, waits - since)})
    return found
