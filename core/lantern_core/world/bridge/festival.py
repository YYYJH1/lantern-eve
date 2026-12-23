"""The festival of the last night: what the manager gave out for it, and the ending's facts that a
page needs to stage it.

The ending says how the night went by a label (a full night, just enough, scattered). The
parade that the page shows is made from what the game really came to: the way across, the peace and
what the manager promised. The label sets only the mood. ``night`` and ``build`` make the block
``festival`` of the ending, in the night's first tick, and the ending keeps it with the rest
(``goals._finish``). It is in the event, in the frame of the call that made the ending and in every
frame after it (``goals_ending.wire``), in the whole form and in the compact one, so a page that
loads a game that is over, or is taken to the end of a recording, has it.

    {"route": "bridge" | "lane" | "none",
     "together": bool,
     "lighter": [person],
     "given": bool,
     "beside": [person],
     "leader": person or "",
     "gong": person or "",
     "speaker": person or "",
     "words": {"zh", "en"} or null,
     "stalls": [{"npc": person, "row": "front" | "back"}],
     "programme": [{"npc": person, "slot": int}],
     "slighted": "fam_li" | "fam_zhou" | "",
     "bearers": {place: int},
     "named": [{"npc": person, "place": place, "spot"?: "west" | "east"}]}

``route`` is the way the parade goes: over the mended bridge, along the lane behind the temple (the
detour is done), or nowhere (there is no way across). ``together`` is whether the families made
peace (the flag ``reconciled``), which is a fact of its own and not of the label: a night that is
only just enough can have the two families side by side, and a full night cannot be said of a
game in which they are not.

**What was given.** A promise of a role (``pledges.ROLES``), a stall or a place in the programme
counts if it is open or kept on the last evening, and a broken one does not. A wage counts for
nothing here. ``lighter`` is who lights the main lantern: whoever was promised the honour of it,
alone, and ``given`` says that it is by a promise. With no such promise it is the heads of both
families if the peace was made, else the clan elder. ``beside`` is the two heads, without the one
who lights it, where the honour was given and the families made peace. ``leader`` is whoever was
promised the head of the parade, else the watchman, and ``gong`` is the watchman where somebody
else leads. ``speaker`` is whoever was promised the blessings, with their line of them (``words``).
``stalls`` has the stalls of the market that were promised, the front row first and then in the
order of the promises, and a person may have two; ``programme`` is by the number in it.

``slighted`` is the family that was given nothing while the other was given the main lantern: the
families have not made peace, the lantern is lit by a promise by one of the two, and nobody of the
other has a role, a stall or a place in the programme. That family stays at home.

With no way across (``route`` ``none``) the night is called off: there is no lighter, nobody
stands by, leads, speaks or has a stall or a place, and nobody is slighted.

**The night keeps.** Where there is a way, the promises of a role, a stall or a place that are
still open are kept by the night (``pledges.settle``), before the ending is written.

**The ending page.** Everybody who had something to do that night has a line of ``given`` in place
of the one their list would choose (``done_by``, ``given_words``): for the first they hold of
light, lead, speak, front, slot and back (``JOBS``). ``named`` is where each of the twenty stands:
the place their routine has them bound for at the tick of the ending, unless the line about them on
the ending page says where they were (the key ``at`` of the entry: a place of the town, or ``west``
or ``east``, the two ends of the bridge, where ``spot`` then says which).

**The crowd.** ``bearers`` is the crowd for the picture, by the district it lives in. The townsfolk
without names who are keen for the festival (``crowd.KEEN_LINE``, the ``keen`` of the ``hud``) are
counted by their home district and scaled by the largest remainder to the people expected
(``turnout``) up to ``MAX_BEARERS``, so that the numbers add up to the smaller of the two. The real
turnout stays in the ending's ``turnout``; this is a sample that a page draws. If nobody is keen
the people who come are those of the households that promised, one share for each.

**Before the night** ``tonight`` says, for the frames of the last day, what is settled and what
is not (the key ``player.tonight``, ``goals.frame``).

**The table** ``night`` of the script holds the words: ``blessings`` ``{person: {zh, en}}``, what
each person says on the stage; ``given`` ``{"any": {job: words}, job: {person: words}}``, the
lines of the ending page, where a line of ``any`` writes ``{name}`` (and, for ``slot``, ``{n}``) and
a line ``<person>_cleared`` is the one said once the rumour about them is cleared; ``watchman``,
the person who leads where nobody was promised the head of the parade; and ``roles``, the names of
the three roles for the card of the last day. This module reads them; of the people it knows by
name only the two heads and the elder (``goals_call``).

Nothing here draws from the RNG, and it reads no belief of anybody.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from lantern_core.cognition.lines import capitalise
from lantern_core.world.bridge import crowd, districts, goals_call, goals_work, numerals, pledges
from lantern_core.world.bridge.data import CAST, SCRIPT
from lantern_core.world.bridge.lore import lore

if TYPE_CHECKING:
    from lantern_core.world.bridge.world import BridgeWorld

TABLE: dict[str, Any] = SCRIPT.get("night") or {}
MAX_BEARERS = 120  # the most people the picture draws, whatever the turnout
ROUTES = {"mended": "bridge", "detour": "lane", "none": "none"}  # by ``goals_work.passage``
NONE = "none"
SPOTS = ("west", "east")  # the two ends of the bridge, as ``at`` of an entry names them
# what a person can do on the night, in the order in which one line about them is chosen
JOBS = ("light", "lead", "speak", "front", "slot", "back")
ROLE_JOBS = {"t_honor_light": "light", "lead_lanterns": "lead", "stage_words": "speak"}
CLEARED = "_cleared"  # a line of ``given`` for a person once the rumour about them is cleared


def scale(weights: dict[str, int], total: int, order: tuple[str, ...]) -> dict[str, int]:
    """``total`` shared out in proportion to ``weights`` by the largest remainder, in whole
    numbers that add up to ``total``. A tie goes to the place that comes first in ``order``. The
    places with nothing are left out. Nothing is shared out if there are no weights."""
    whole = sum(weights.values())
    if whole <= 0 or total <= 0:
        return {}
    rank = {place: i for i, place in enumerate(order)}
    shares = {place: weight * total // whole for place, weight in weights.items()}
    left = total - sum(shares.values())
    by_rest = sorted(weights, key=lambda place: (-(weights[place] * total % whole), rank[place]))
    for place in by_rest[:left]:
        shares[place] += 1
    return {place: shares[place] for place in sorted(shares, key=rank.__getitem__) if shares[place]}


def bearers(world: BridgeWorld, world_state: dict[str, Any], turnout: int) -> dict[str, int]:
    """The crowd of the picture by home district (see the module)."""
    lay = districts.layout(world.town, world.cast)
    section = world_state["crowd"]
    weights: dict[str, int] = {}
    for k, enthusiasm in enumerate(section["enthusiasm"]):
        if enthusiasm >= crowd.KEEN_LINE:
            place = lay.places[section["home"][k]]
            weights[place] = weights.get(place, 0) + 1
    if not weights:
        households = goals_call.lay(world).household
        for home in world_state["goals"]["call"]["households"]:
            weights[households[home].place] = 1
    return scale(weights, min(MAX_BEARERS, turnout), lay.places)


# ---------------------------------------------------------------------------- what was given


def held(section: dict[str, Any]) -> list[dict[str, Any]]:
    """The promises that count for the night, in the order they were made: those of a role, a stall
    or a place in the programme that are open or kept. ``section`` is that of the player."""
    return [
        p
        for p in section["pledges"]
        if p["state"] in (pledges.OPEN, pledges.KEPT) and p["what"] in pledges.NIGHT_KINDS
    ]


def _job(pledge: dict[str, Any]) -> str:
    if pledge["what"] == "role":
        return ROLE_JOBS[pledge["item"]]
    if pledge["what"] == "stall":
        return "front" if pledge["item"] == "front" else "back"
    return "slot"


def holders(section: dict[str, Any]) -> dict[str, list[str]]:
    """For each of ``JOBS`` the people who hold it, in the order of their promises, each once."""
    found: dict[str, list[str]] = {job: [] for job in JOBS}
    for pledge in held(section):
        who = found[_job(pledge)]
        if pledge["to"] not in who:
            who.append(pledge["to"])
    return found


def role_holder(section: dict[str, Any], role: str) -> str | None:
    """Who has the role ``role``, or None: a role is given to one person at most."""
    return next((p["to"] for p in held(section) if p["what"] == "role" and p["item"] == role), None)


def busy(section: dict[str, Any], person: str) -> bool:
    """Whether ``person`` has a role, a stall or a place in the programme."""
    return any(p["to"] == person for p in held(section))


def wish_granted(section: dict[str, Any], person: str) -> bool:
    """Whether ``person`` has what they ask for in the cast (``ask``): that role, a stall of that
    row, or any place in the programme."""
    ask = CAST["people"][lore().index[person]].get("ask") or {}
    what, item = ask.get("what"), ask.get("item", "")
    return any(
        p["to"] == person and p["what"] == what and (what == "slot" or p["item"] == item)
        for p in held(section)
    )


def stalls(section: dict[str, Any]) -> list[dict[str, str]]:
    """The stalls that were given: the front row first, then in the order of the promises."""
    rows = [{"npc": p["to"], "row": p["item"]} for p in held(section) if p["what"] == "stall"]
    return sorted(rows, key=lambda row: row["row"] != "front")


def programme(section: dict[str, Any]) -> list[dict[str, Any]]:
    """The places in the programme that were given, by their number."""
    rows = [{"npc": p["to"], "slot": int(p["item"])} for p in held(section) if p["what"] == "slot"]
    return sorted(rows, key=lambda row: row["slot"])


def slighted(section: dict[str, Any], together: bool) -> str:
    """The family that was given nothing while the other was given the main lantern, else ``""``
    (see the module). It looks at the promises and the peace only: the way across is for the
    caller."""
    lighter = role_holder(section, "t_honor_light")
    if together or lighter is None:
        return ""
    families = [lore().family[head] for head in goals_call.HEADS]
    family = lore().family[lighter]
    if family not in families:
        return ""
    other = next(f for f in families if f != family)
    if any(lore().family[p["to"]] == other for p in held(section)):
        return ""
    return str(other)


def done_by(section: dict[str, Any]) -> list[tuple[str, str]]:
    """Who has something to do on the night, ``(person, job)``: each person once with the first of
    their jobs, in the order of ``JOBS`` and then of the promises."""
    found, seen = holders(section), set()
    out = []
    for job in JOBS:
        for person in found[job]:
            if person not in seen:
                seen.add(person)
                out.append((person, job))
    return out


def has_cleared_line(person: str, job: str) -> bool:
    """Whether the line for ``job`` of ``person`` changes once the rumour about them is cleared."""
    return person + CLEARED in TABLE["given"].get(job, {})


def given_words(person: str, job: str, slot: int = 0, cleared: bool = False) -> dict[str, str]:
    """The line of the ending page for what ``person`` did, ``job``: their own line (the one for
    once the rumour is cleared, with ``cleared``, if there is one), else the line of ``any`` with
    the name of the person, and the number ``slot`` of their place in the programme."""
    lines = TABLE["given"]
    own = lines.get(job, {})
    if cleared and person + CLEARED in own:
        return dict(own[person + CLEARED])
    if person in own:
        return dict(own[person])
    name, line = lore().names[person], lines["any"][job]
    return {
        "zh": line["zh"].format(name=name["zh"], n=numerals.zh_ordinal(slot) if slot else ""),
        "en": capitalise(line["en"].format(name=name["en"], n=slot if slot else "")),
    }


# ---------------------------------------------------------------------------- the block


def night(world_state: dict[str, Any], passage: str, together: bool) -> dict[str, Any]:
    """The block without ``bearers`` and ``named``: what the way across (``passage``), the peace
    and the promises decide."""
    route = ROUTES[passage]
    out: dict[str, Any] = {
        "route": route,
        "together": together,
        "lighter": [],
        "given": False,
        "beside": [],
        "leader": "",
        "gong": "",
        "speaker": "",
        "words": None,
        "stalls": [],
        "programme": [],
        "slighted": "",
    }
    if route == NONE:
        return out
    section = world_state["player"]
    lighter = role_holder(section, "t_honor_light")
    lead = role_holder(section, "lead_lanterns")
    speaker = role_holder(section, "stage_words")
    watchman, heads = TABLE["watchman"], list(goals_call.HEADS)
    out["lighter"] = [lighter] if lighter else heads if together else [goals_call.ELDER]
    out["given"] = lighter is not None
    out["beside"] = [head for head in heads if head != lighter] if lighter and together else []
    out["leader"] = lead or watchman
    out["gong"] = watchman if lead and lead != watchman else ""
    out["speaker"] = speaker or ""
    out["words"] = dict(TABLE["blessings"][speaker]) if speaker else None
    out["stalls"] = stalls(section)
    out["programme"] = programme(section)
    out["slighted"] = slighted(section, together)
    return out


def named(world_state: dict[str, Any], rows: list[list[str]]) -> list[dict[str, str]]:
    """Where each of the twenty stands: the place their routine has them bound for, or where the
    line about them among the ending's ``rows`` (``[[person, entry]]``) says they were."""
    from lantern_core.world.bridge import roles  # not at the top: roles reads this module

    at = {}
    for person, entry_id in rows:
        entry = roles.entry_of(person, roles.EPILOGUE, entry_id)
        if entry is not None and "at" in entry:
            at[person] = entry["at"]
    out = []
    for npc in world_state["npcs"]["list"]:
        place = at.get(npc["id"])
        if place in SPOTS:
            out.append({"npc": npc["id"], "place": goals_work.BRIDGE, "spot": place})
        else:
            out.append({"npc": npc["id"], "place": place or npc["place"]})
    return out


def build(
    world: BridgeWorld,
    world_state: dict[str, Any],
    parts: dict[str, Any],
    turnout: int,
    rows: list[list[str]],
) -> dict[str, Any]:
    """The block ``festival`` of the ending: the ``parts`` that ``night`` made, the crowd of the
    people expected (``turnout``) and where the named people stand by the ending's ``rows``."""
    return {
        **parts,
        "bearers": bearers(world, world_state, turnout),
        "named": named(world_state, rows),
    }


# ---------------------------------------------------------------------------- before the night


def free_roles(section: dict[str, Any]) -> list[str]:
    """The roles that nobody has, in the order of ``pledges.ROLES``."""
    return list(pledges.left(section)["roles"])


def asker(section: dict[str, Any]) -> tuple[str, str] | None:
    """Who asked last for a role that is still free, in return for a request (``player.wanted``,
    see ``encounters``), and which role: ``(person, role)``, or None if nobody has."""
    free = set(free_roles(section))
    asked = [
        (row[0], lore().index[person], person, row[2])
        for person, row in section.get("wanted", {}).items()
        if row[1] == "role" and row[2] in free
    ]
    if not asked:
        return None
    _tick, _index, person, role = max(asked)
    return person, role


def tonight(world_state: dict[str, Any], passage: str, together: bool) -> dict[str, Any]:
    """What the frames of the last day say of the night, ``player.tonight``: the way, the peace,
    the family that would be slighted if the night came now, and for each job who has it, what is
    left of it and who has asked for it and has none of it, in the order they asked::

        {"way": "bridge" | "lane" | "none", "together": bool, "slighted": family or "",
         "light": {"npc": person or null, "asked": [person]}, "lead": the same, "speak": the same,
         "front": {"npcs": [person], "left": int, "asked": [person]}, "back": the same,
         "slots": {"npcs": [{"npc", "slot"}], "left": int, "asked": [person]}}
    """
    section, way = world_state["player"], ROUTES[passage]
    found, left = holders(section), pledges.left(section)
    wanted = section.get("wanted", {})

    def asked(what: str, item: str | None, have: list[str | None]) -> list[str]:
        rows = sorted(
            (row[0], lore().index[person], person)
            for person, row in wanted.items()
            if row[1] == what and item in (None, row[2]) and person not in have
        )
        return [person for _tick, _index, person in rows]

    def role(name: str) -> dict[str, Any]:
        holder = role_holder(section, name)
        return {"npc": holder, "asked": asked("role", name, [holder])}

    def stall(row: str) -> dict[str, Any]:
        return {
            "npcs": found[row],
            "left": left[f"stall_{row}"],
            "asked": asked("stall", row, found[row]),
        }

    return {
        "way": way,
        "together": together,
        "slighted": slighted(section, together) if way != NONE else "",
        "light": role("t_honor_light"),
        "lead": role("lead_lanterns"),
        "speak": role("stage_words"),
        "front": stall("front"),
        "back": stall("back"),
        "slots": {
            "npcs": programme(section),
            "left": len(left["slots"]),
            "asked": asked("slot", None, found["slot"]),
        },
    }
