"""What was seen, as it is passed on: in the words of the one who saw it.

A prop says what happened, and it can say more than anybody saw. The child saw a boat strike the
railing and could not tell whose it was, and the prop of it names the boatman. Whoever hears of it
is told what was seen. So the notebook, a neighbour who passes it on, the cards, the paper and the
prompts of a model say it in the words of the one who saw it (``SEEN``, and ``FOUND`` for what the
manager found by looking), and nobody learns from them a name that was never given.

``seen_by`` walks back from what a person holds, telling by telling, through the town and through
the manager's notebook, to the one who saw it. ``account`` gives what to put into words: the
account, as long as the tellings on the way left it the same thing. A telling that drops the hour
or the motive leaves the account as it is, and one that gives it another motive ("on purpose") has
that motive said after it. What somebody worked out or made up, or made into another story (who was
at the bridge becomes who broke the railing), is theirs, and is said in the words of the prop. So
is what a person knows of their own doing, and what the manager told the town in public.

What the street says has nobody to walk back to. Where its prop names a person that none who saw it
could name, it is said in the words of one of them (``UNNAMED``).
"""

from __future__ import annotations

import dataclasses
from collections.abc import Mapping
from typing import Any

from lantern_core.cognition import paths
from lantern_core.cognition.beliefs import Belief, Claim
from lantern_core.cognition.props import Prop, lineage
from lantern_core.world.bridge import notes
from lantern_core.world.bridge.lore import lore

PLAYER = "player"
Words = tuple[str, str]  # a clause in Chinese and in English, without its full stop

# (who saw it, prop): their account, for ``Lines.statement``. The slot {who} is the person the prop
# names, as the one who speaks calls them.
SEEN: dict[tuple[str, str], Words] = {
    ("gengfu", "pr_he_under_bridge"): (
        "桥下有个人影在撑船",
        "a figure was using a pole to steer a boat beneath the bridge",
    ),
    ("gengfu", "pr_flood_damaged"): (
        "河水漫上桥面时，桥边不见人影",
        "when the water swept over the bridge, nobody was in sight",
    ),
    ("gengfu", "pr_dalang_at_bridge"): (
        "{who}那晚脚步不稳，摇摇晃晃地上了桥",
        "{who} staggered onto the bridge that night",
    ),
    ("miaozhu", "pr_he_home"): (
        "出事那晚，{who}家的灯一直亮到半夜",
        "a light burned in {who}'s house until midnight that night",
    ),
    ("xiao_man", "pr_boat_damaged"): (
        "那晚有条船撞上了桥栏",
        "a boat struck the railing that night",
    ),
    ("xiao_man", "pr_he_under_bridge"): (
        "那晚桥下有条船，有人在撑，看不清是谁",
        "there was a boat under the bridge that night, with somebody poling it. "
        "It was too dark to see who",
    ),
}
# prop: what the manager found. The proof table names everything a clue bears on, and a field note
# records the detail that bears on it.
FOUND: dict[str, Words] = {
    "pr_dalang_at_bridge": (
        "断栏旁留着一枚鞋印",
        "there is a shoeprint beside the broken railing",
    ),
    "pr_dalang_damaged": ("鞋印附近还能闻到酒气", "there is a smell of wine near the shoeprint"),
    "pr_flood_damaged": (
        "桥墩上卡着一截断木",
        "a piece of broken wood is wedged against the bridge pier",
    ),
    "pr_flooded": (
        "桥墩上的水痕高出眼下的水面",
        "a water mark on the pier lies above the present water level",
    ),
    "pr_he_repaired": (
        "账簿记载，{who}在断栏次日清晨修过船",
        "the ledger dates {who}'s repair bill to the morning after the railing broke",
    ),
}
# props that name a person whom nobody who saw it could name: whose words the street has
UNNAMED = {"pr_boat_damaged": "xiao_man", "pr_he_under_bridge": "gengfu"}

ROOTS = frozenset({prop for _, prop in SEEN} | set(FOUND))


def _claim(world_state: Mapping[str, Any], claim_id: str | None) -> Claim | None:
    """A claim one neighbour made to another (``c1``) or an answer to the manager (``p1``)."""
    if claim_id is None:
        return None
    for claims in (world_state["social"]["claims"], world_state["player"]["claims"]):
        if claim_id in claims:
            return notes.decode_claim(claim_id, claims[claim_id])
    return None


def _written(world_state: Mapping[str, Any], line: list[str]) -> dict[str, Any] | None:
    """The entry of the notebook for the first prop of ``line`` that has one."""
    entries = {entry["prop"]: entry for entry in world_state["player"]["notebook"]}
    return next((entries[prop_id] for prop_id in line if prop_id in entries), None)


def seen_by(world_state: Mapping[str, Any], holder: str, prop: Prop) -> tuple[str, str] | None:
    """Who saw what ``holder``, a person of the cast or the manager, holds of ``prop``, and which
    prop it was to them. None where it goes back to nobody who saw it."""
    if prop.id not in ROOTS and prop.parent is None:
        return None
    social = world_state["social"]
    props = notes.PropView(notes.made_props(social), {prop.id: prop}, lore().book.props)
    prop_id = prop.id
    root = lineage(prop_id, props)[-1]
    if root not in ROOTS:
        return None
    been: set[tuple[str, str]] = set()
    while (holder, prop_id) not in been:
        been.add((holder, prop_id))
        belief: Belief
        if holder == PLAYER:
            entry = _written(world_state, list(lineage(prop_id, props)))
            if entry is None:
                return None
            if "seen_by" in entry:
                who, what = entry["seen_by"]
                return who, what
            prop_id = entry["prop"]
            belief = notes.decode_belief(PLAYER, prop_id, entry["note"])
        else:
            note = social["beliefs"][holder].get(prop_id)
            if note is None:
                return None
            belief = notes.decode_belief(holder, prop_id, note)
        if belief.source == "saw":
            return holder, prop_id
        if belief.source == "street":
            return (UNNAMED[root], root) if root in UNNAMED else None
        claim = _claim(world_state, belief.claim)
        if claim is None:
            return None
        backing = paths.backing_prop(claim, props)
        if backing is None and claim.speaker == PLAYER:  # said as seen by the manager, who was told
            backing = claim.prop
        if backing is None:
            return None
        holder, prop_id = claim.speaker, backing
    return None


def worded(prop: Prop, seen: tuple[str, str] | None) -> tuple[Prop, Words | None]:
    """What to put into words for ``prop``, which goes back to ``seen`` (``seen_by``): the prop, and
    the account that stands for its statement, or None where the prop is said as it is. The prop
    comes without its motive where whoever saw it gave none."""
    if seen is None:
        return prop, None
    who, root_id = seen
    words = FOUND.get(root_id) if who == PLAYER else SEEN.get((who, root_id))
    root = lore().book.props.get(root_id)
    if words is None or root is None:
        return prop, None
    if (prop.pred, prop.args, prop.neg) != (root.pred, root.args, root.neg):
        return prop, None
    if prop.motive == root.motive:
        prop = dataclasses.replace(prop, motive=None)
    return prop, words


def account(world_state: Mapping[str, Any], holder: str, prop: Prop) -> tuple[Prop, Words | None]:
    """``prop`` as ``holder`` holds it, to be put into words (``worded``)."""
    return worded(prop, seen_by(world_state, holder, prop))
