"""What the actions of the festival manager share: answering them and putting words over a head.

An action is answered with an ``action_ack`` event, ``applied`` or ``rejected`` with a short
reason. What a person says back is kept in the section ``player`` as ``line``, a code and not
words (see ``player``), and the frame makes the words (``words``). The actions that happen inside
a conversation also need to know whom the manager is talking to.

When the person in the conversation has said the line that answers an action (an answer, a
refusal, an agreement), the call also has the signal ``replied`` (``npc`` and ``text``, the words
in both languages), so that a page that is waiting for that line can stop waiting at once, even if
the line is the one they said before, and has the words even where the person, whose hour has come,
says another line in the same call.
A signal is not counted in the state (``Ctx.signal``). The line is made here (``reply``) or by
``player`` for an answer to a question, and the signal comes with it, before the event that says
what came of the action and before its ``action_ack``.

The actions that speak to a person may carry words of the manager's own, ``words``: a text of at
most ``MAX_WORDS`` characters, kept as plain text. It is data that a model reads (``prompts``),
and the rules never read it.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from lantern_core.inputs import InputError
from lantern_core.world.bridge import (
    account,
    faces,
    notebook,
    phrases,
    retold,
    voices,
    willing,
    witnesses,
)
from lantern_core.world.bridge.lore import lore
from lantern_core.world.bridge.prompts import MAX_WORDS, tidy

if TYPE_CHECKING:
    from lantern_core.cognition.beliefs import Claim
    from lantern_core.world.bridge.sim import Sim

MAX_ID_CHARS = 64


def id_field(value: Any, where: str, name: str) -> str:
    """``value`` if it is a string of 1 to ``MAX_ID_CHARS`` characters, else ``InputError``."""
    if not isinstance(value, str) or not 1 <= len(value) <= MAX_ID_CHARS:
        raise InputError(f"{where}: {name} must be a string of 1 to {MAX_ID_CHARS} characters")
    return value


def plain(body: dict[str, Any], kind: str) -> dict[str, Any]:
    """The start of a normalized body: the action id and the type."""
    return {"action_id": body["action_id"], "type": kind}


def ack(sim: Sim, body: dict[str, Any], reason: str | None = None) -> None:
    """Answer an action: ``applied`` when ``reason`` is None, else ``rejected`` for that reason."""
    result = "applied" if reason is None else "rejected"
    sim.emit("action_ack", action_id=body["action_id"], result=result, reason=reason)


def say(
    section: dict[str, Any], npc_id: str, until: int, kind: str, arg: str, lead: str = ""
) -> None:
    """Put the words of a person on show until the tick ``until``."""
    section["line"] = [npc_id, until, kind, arg, lead]


def partner(sim: Sim) -> tuple[int, dict[str, Any]] | None:
    """The cast index and the state of the person the manager is talking to, or None."""
    talk = sim.state["player"]["talk"]
    if not talk:
        return None
    index = sim.world.cast.index[talk["npc"]]
    return index, sim.state["npcs"]["list"][index]


def words_field(body: dict[str, Any], where: str) -> str:
    """The manager's words of an action, as plain text, or "" if it has none. A text with a lone
    surrogate has no UTF-8 form, which a request needs, and is an ``InputError``."""
    value = body.get("words", "")
    if not isinstance(value, str):
        raise InputError(f"{where}: words must be a text")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise InputError(f"{where}: words holds a lone surrogate") from None
    text = tidy(value)
    if len(" ".join(value.split())) > MAX_WORDS:
        raise InputError(f"{where}: words must be at most {MAX_WORDS} characters")
    return text


def with_words(out: dict[str, Any], body: dict[str, Any], where: str) -> dict[str, Any]:
    """``out``, a normalized body, with the manager's words if the action has any."""
    text = words_field(body, where)
    if text:
        out["words"] = text
    return out


def _repeated_in_talk(section: dict[str, Any], claim: Claim) -> bool:
    """An intervening question need not make someone repeat a whole story."""
    talk = section["talk"]
    if not talk:
        return False
    for number in range(int(claim.id[1:]) - 1, 0, -1):
        previous = notebook.answer(section, f"p{number}")
        if previous.tick < talk["start"]:
            break
        if (
            previous.speaker == claim.speaker
            and previous.prop == claim.prop
            and previous.claimed_source == claim.claimed_source
            and previous.modality == claim.modality
            and previous.path == claim.path
        ):
            return True
    return False


def _opening_account(section: dict[str, Any], claim: Claim) -> dict[str, str] | None:
    """A person can repeat the accusation, name its source or describe a sighting.

    Use these replies only for the particular account the speaker actually passed on.
    A question about the same person may have elicited a different answer.
    """
    if claim.modality != "assert" or claim.path != "belief":
        return None
    speaker = claim.speaker
    if claim.prop == "pr_liner_damaged_jealous":
        if speaker == "li_laotai" and claim.claimed_source == "cha_laoban":
            teller = voices.called(speaker, claim.claimed_source)
            son = voices.called(speaker, "li_er")
            return {
                "zh": f"听{teller['zh']}说，那晚是我家{son['zh']}弄坏了栏杆，还说他眼红人家出风头。"
                f"{son['zh']}心里想什么，她倒知道得清楚！",
                "en": f"According to {teller['en']}, {son['en']} broke the railing that night "
                "out of envy. Since when can she read his mind?",
            }
        if speaker == "cha_laoban" and claim.claimed_source == "zhou_huoji":
            clerk = voices.called(speaker, claim.claimed_source)
            if _repeated_in_talk(section, claim):
                return {
                    "zh": f"{clerk['zh']}。连「眼红」这两个字，也是我听伙计说的。",
                    "en": f"{clerk['en']}. Even the word ‘envy’ came from the clerk.",
                }
            li = voices.called(speaker, "li_er")
            return {
                "zh": f"{clerk['zh']}说，{li['zh']}眼红人家出风头，那晚才把栏杆弄坏了。",
                "en": f"{clerk['en']} said it was {li['en']} who broke the railing that night. "
                "Out of envy, according to the clerk.",
            }
    if (
        claim.prop == "pr_liner_damaged_on_purpose"
        and speaker == "zhou_huoji"
        and claim.claimed_source == "zhou_erlang"
    ):
        teller = voices.called(speaker, claim.claimed_source)
        li = voices.called(speaker, "li_er")
        if _repeated_in_talk(section, claim):
            return {
                "zh": f"说{li['zh']}存心弄坏栏杆，这话是{teller['zh']}说的。",
                "en": f"{teller['en']} is the one who told me {li['en']} did it on purpose.",
            }
        return {
            "zh": f"{teller['zh']}说，{li['zh']}那晚是存心弄坏栏杆的。"
            "至于凭什么这么说，小的就不知道了。",
            "en": f"{teller['en']} said {li['en']} broke the railing on purpose that night. "
            "I couldn't tell you what made him think so.",
        }
    return None


def words(
    world_state: dict[str, Any], line: list[Any], plain: bool = False, today: int | None = None
) -> dict[str, str]:
    """The two texts of a line on show, in the voice of the person who says it (``voices``).

    A line is ``[npc, until, kind, arg, lead]``. A ``text`` is a code of ``phrases`` said as that
    person says it, and a ``point`` is a code of ``phrases.NAMED`` said so with the name of the
    person in ``lead`` (``pointers``) as the speaker calls them (``voices.called``). A ``goods``
    is a code of ``phrases.GOODS`` said so with the slots filled from the promise whose number is
    in ``lead`` (``promise_open``) or from the item that is in it (``goods_enough``, see
    ``commitments.say_goods``), the time of the promise said as a person says it on the day
    ``today``, or by the date of the game where no day is named. A ``claim`` is a claim kept as an
    answer (``arg`` is its id), said in the person's voice, with the people it names called what
    that person calls them, in the words of the one who saw it where it goes back to one
    (``retold``), and opened by the phrase ``lead`` if there is one, and followed by the
    account somebody else told them if they said one with it (``notebook.twin_of``), a ``role`` is
    an entry (``lead``) of the list ``arg`` (``greet`` or ``chat``) of the person, which the state
    of the game chose (``roles``), and a ``said`` is a line a model wrote or the core made from the
    acts of a reply: ``arg`` is the Chinese and ``lead`` the English, as they passed the check.
    The kinds of ``witnesses.LINES`` are the lines of the people who saw something, made by
    ``witnesses.words``, ``faces.LINE`` that of the lines of the people a story can lay the
    deed on, made by ``faces.words``, ``willing.LINE`` that of a yes to helping which leaves
    the person waiting (``arg`` is ``will_wait`` or ``will_call`` and ``lead`` the number they wait
    for), made by ``willing.words``, and ``account.LINE`` that of the matter between the
    families, made by ``account.words``.
    With ``plain`` a ``text``, a ``point`` and a ``claim`` are said in the plain words of the
    town, with the names of the cast, and not in a voice of their own, which is what a prompt is
    made from, so that the state does not know there are voices (a ``role`` has no plain words of
    the town: it is the first variant of the entry).
    """
    npc, until, kind, arg, lead = line
    if kind == "text":
        return phrases.phrase(arg) if plain else voices.phrase(npc, arg, until)
    if kind == "point":  # a line that names the person it points to (``lead``)
        said = phrases.phrase(arg) if plain else voices.phrase(npc, arg, until)
        return phrases.named(said, lore().names[lead] if plain else voices.called(npc, lead))
    if kind == "goods":  # a line of the goods: ``lead`` is the promise or the item it speaks of
        from lantern_core.world.bridge import commitments  # not at the top: it reads the voices

        said = phrases.phrase(arg) if plain else voices.phrase(npc, arg, until)
        return commitments.say_goods(world_state, said, arg, lead, today)
    if kind == "role":  # a line the person's lists choose by the state of the game (``roles``)
        from lantern_core.world.bridge import roles  # not at the top: it reads the voices

        return roles.words(npc, arg, lead, until, plain)
    if kind == "said":
        return {"zh": arg, "en": lead}
    if kind in witnesses.LINES:  # what a person who saw something says (``witnesses``)
        return witnesses.words(npc, kind, arg, lead, until)
    if kind == faces.LINE:  # what a person the deed can be laid on says (``faces``)
        return faces.words(npc, arg)
    if kind == willing.LINE:  # a yes to helping that leaves the person waiting (``willing``)
        return willing.words(npc, arg, lead, until)
    if kind == account.LINE:  # the matter between the families
        return account.words(npc, arg)
    section = world_state["player"]
    claim = notebook.answer(section, arg)
    lo = lore()
    prop = notebook.view(world_state["social"])[claim.prop]
    prop, told = retold.account(world_state, claim.speaker, prop)
    if plain:
        said = lo.saved_lines.say(
            prop,
            lo.names,
            modality=claim.modality,
            claimed_source=claim.claimed_source,
            speaker=claim.speaker,
            pick=int(arg[1:]),
            told=told,
        )
        opener = phrases.phrase(lead) if lead else None
        out = phrases.joined(opener, said) if opener else dict(said)
        return _with_rival(world_state, out, arg, plain=True)
    spoken = None if lead or notebook.twin_of(section, arg) else _opening_account(section, claim)
    said = spoken or voices.claim_words(
        prop, claim.modality, claim.claimed_source, claim.speaker, int(arg[1:]), claim.tick, told
    )
    out = phrases.joined(voices.phrase(npc, lead, claim.tick), said) if lead else dict(said)
    return _with_rival(world_state, out, arg, plain=False)


def _with_rival(
    world_state: dict[str, Any], said: dict[str, str], claim_id: str, plain: bool
) -> dict[str, str]:
    """``said``, the words of the answer ``claim_id``, followed by the account somebody else told
    the person, if they said one with it (``notebook.pair_rival``). With ``plain`` it is said in
    the plain words of the town and not in the voice of the person."""
    twin = notebook.twin_of(world_state["player"], claim_id)
    if twin is None:
        return said
    rival, lo = notebook.answer(world_state["player"], twin), lore()
    prop = notebook.view(world_state["social"])[rival.prop]
    prop, told = retold.account(world_state, rival.speaker, prop)
    if plain:
        tail = lo.saved_lines.rival(
            prop, lo.names, teller=rival.claimed_source, speaker=rival.speaker, told=told
        )
    else:
        tail = voices.rival_words(prop, rival.claimed_source, rival.speaker, rival.tick, told)
    return phrases.joined(said, tail)


def replied(sim: Sim, npc_id: str) -> None:
    """Tell the host that ``npc_id``, who is in the conversation, has said the line that answers,
    and in which words (``text``). The frame has only the last line of a call, and a person whose
    hour has come says another in the call of the answer. The call counts it too
    (``Sim.replies``), for the rules, which may not read the signal."""
    sim.replies += 1
    section = sim.state["player"]
    line = section["line"]
    said = {}
    if section["talk"] and line and line[0] == npc_id:
        said["text"] = words(sim.state, line, today=sim.now.day)
    sim.signal("replied", npc=npc_id, **said)


def reply(sim: Sim, code: str) -> None:
    """The person in the conversation answers with a phrase (a code of ``phrases``) until the
    conversation is over."""
    section = sim.state["player"]
    talk = section["talk"]
    say(section, talk["npc"], talk["until"], "text", code)
    replied(sim, talk["npc"])


def reply_line(sim: Sim, kind: str, arg: str, lead: str = "") -> None:
    """The person answers with a line of the kind ``kind`` (``words``) until the conversation is
    over."""
    section = sim.state["player"]
    talk = section["talk"]
    say(section, talk["npc"], talk["until"], kind, arg, lead)
    replied(sim, talk["npc"])


def reply_goods(sim: Sim, code: str, lead: str) -> None:
    """The person answers with a line of the goods (a code of ``phrases.GOODS``) about the promise
    ``lead`` or the item ``lead``, until the conversation is over."""
    section = sim.state["player"]
    talk = section["talk"]
    say(section, talk["npc"], talk["until"], "goods", code, lead)
    replied(sim, talk["npc"])
