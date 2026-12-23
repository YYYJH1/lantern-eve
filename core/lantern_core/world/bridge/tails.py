"""The sentence a person adds to the answer they have given to a request or a promise.

When the manager says something of their own with a request or a promise (the field ``words``), the
rules answer at once with a written line: a yes, a no or a condition. A model is asked for one
sentence more, which takes up what the manager said (``ask``). A sentence that passes its check
(``cognition.contract.tail``) goes after the written line (``landed``). The answer comes first and
stays as it is, whatever the model writes. When the sentence does not pass twice, or there is
nothing to add, nothing is added. Nothing is written down from it: no claim, no entry of the
notebook and nothing that anybody holds. No sentence is asked for after a testimony
(``replies.after``): what a person saw is evidence, and a model adds nothing to it.

The request is one of ``replies`` (the tier of the talk, the category ``reply``, ``TAIL_TOKENS`` of
output, good while the talk is open), and its row in the section ``speech`` is::

    {"kind": "tail", "npc": id, "start": tick the talk began, "verb": str, "sync": bool,
     "action": action id,   the action that carried the manager's words
     "after": line,         the written line on show, ``[npc, until, kind, arg, lead]``
     "names": [id]}         whom the sentence may name besides the speaker and the manager
"""

from __future__ import annotations

import functools
from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

from lantern_core.cognition import contract
from lantern_core.world.bridge import converse, notebook, phrases, prompts, replies, speech
from lantern_core.world.bridge.lore import lore
from lantern_core.world.bridge.prompt_data import PROMPTS

if TYPE_CHECKING:
    from lantern_core.world.bridge.sim import Sim

TAIL_TOKENS = 160
# What a second try is told. A sentence that was refused is seldom mended by a word.
AGAIN = (
    "Answer again with one JSON object that follows the same contract, and nothing else. Write "
    "another sentence, one that does without these words and names. If there is none, give two "
    "empty strings."
)


def _someone(ident: str) -> bool:
    """Whether ``ident`` is a person or a family, and not a place or a thing."""
    lo = lore()
    if ident in lo.index:  # a person of the cast, with a card in the script or without
        return True
    entity = lo.book.registry.get(ident)
    return entity is not None and entity.type in ("person", "family")


def names(sim: Sim, person: str, words: str, topic: Mapping[str, str]) -> list[str]:
    """The ids of those whom the sentence of ``person`` may name besides themselves and the manager:
    the people and the families that the manager's ``words`` or the text of the request or the
    promise (``topic``) name. A place or a thing is not among them. What a person says of the
    bamboo or the bridge is taken for a fact about it."""
    speaker = speech.speaker_for(sim.state, person, (notebook.PLAYER_ID,), sim.ctx.tick)
    script = speech.script()
    found: set[str] = set()
    for text in (words, topic["zh"], topic["en"]):
        found |= contract.mentioned(text, speaker, script)
    return [ident for ident in sorted(found - {person, notebook.PLAYER_ID}) if _someone(ident)]


def ask(sim: Sim, talk: dict[str, Any], turn: prompts.Turn, action: str) -> None:
    """Ask for the sentence that the person of the talk adds to the answer on show to ``turn``.
    ``action`` is the id of the action, which carried the manager's words. The tier of the talk is
    not the rules' (``replies.start``)."""
    person = talk["npc"]
    line = sim.state["player"]["line"]
    answer = converse.words(sim.state, line, today=sim.now.day)
    named = names(sim, person, turn.words, turn.topic)
    messages = prompts.tail_messages(
        sim.world, sim.state, sim.ctx.tick, person, turn, answer, named
    )
    replies.issue(
        sim,
        replies.TAIL,
        turn.verb,
        talk["tier"],
        messages,
        TAIL_TOKENS,
        action=action,
        after=list(line),
        names=named,
    )


def landed(sim: Sim, row: dict[str, Any], request: dict[str, Any], status: str, text: str) -> None:
    """Take in the result of the request of ``row``. A sentence that passes goes after the written
    line, which is then on show until the talk ends. When the manager has gone on, so that the line
    on show is another, nothing is judged or repaired."""
    pending = speech.section(sim.state)["pending"]
    interaction = request["interaction_id"]
    section = sim.state["player"]
    if status == "cancelled":
        del pending[interaction]
        return
    if section["line"] != row["after"]:
        del pending[interaction]
        speech.answered(sim, row, "kept")
        return
    answer = converse.words(sim.state, section["line"], today=sim.now.day)
    done = speech.land(
        sim,
        request,
        status,
        text,
        speaker=row["npc"],
        listeners=[notebook.PLAYER_ID],
        check=functools.partial(
            contract.tail, given=answer, named=row["names"], others=PROMPTS["tail_examples"]
        ),
        again=AGAIN,
    )
    if done.kind == "repair":
        return  # the repair is the same interaction, and its result lands in this row
    del pending[interaction]
    added = None
    if done.kind == "line":
        added = done.line
        assert added is not None
        joined = phrases.joined(answer, added)
        converse.say(
            section, row["npc"], section["talk"]["until"], "said", joined["zh"], joined["en"]
        )
    speech.answered(sim, row, done.kind, by=done.by, cause=done.cause, tail=added)
