"""The voices of the townsfolk: each person says the fixed words of the town in their own way.

``phrases`` has one text for each fixed line of the town (a person who will not talk, one who
knows nothing, the word that ends a talk) and ``content/tables/sentences.yaml`` one wording for
each frame that wraps what a person tells ("I saw it myself", "so-and-so told me that", a guess).
Those are the plain voice, and what anyone says who has no voice of their own. ``voice_data``
(generated from ``content/lines``) gives each person of the cast at least two variants of every
one of them, in both languages, and the words they hedge a guess in.

Which variant is a function of three integers: the person, the kind of line and a tick. The tick
is the one the state already holds for the line. For a fixed line it is the tick the line is kept
on show until (``converse.say``): outside a conversation that is the tick it was said plus
``LINE_TICKS``, and in one it is the tick the conversation ends, so a person says a kind of line
the same way all through a conversation. For what a person tells it is the tick of the claim. The
three are mixed with integer arithmetic and nothing else. The RNG is not drawn from and nothing is
kept, so the state does not know the voices are there and holds the same line whatever they say:
the words are made in the frame, from the line, as ever. A bubble does not change its words while
it is on show, because none of the three changes.

Whoever can help also has lines of their own for a yes that waits (``helping`` in
``content/lines``, see ``willing``): they have no plain voice, and are chosen in the same way.

A person also has their own names for other people (``call`` in ``content/lines``): the second son
is "老二" to his mother and "李家老二" to a neighbour. ``calls`` is that table, ``called`` looks one
name up in it and ``names_for`` lays the whole table over the names of the cast. Wherever a person
says a name, the words are made with the names of that person: the people a frame names (``teller``)
and the people the told sentence is about, the person a pointing line sends the manager to, and the
people the answer about a taste names. A person the table does not list goes by the name the cast
gives them, and a person who speaks of themself says "I", as before. What is not a person speaking
(the notebook, the cards, the paper, the recaps, the ending) names everyone by the cast. A name is a
matter of words only, like the rest of the voices: the state never holds one.

An unknown code is a mistake in the caller, as in ``phrases``.
"""

from __future__ import annotations

import functools
from collections import ChainMap
from collections.abc import Mapping
from typing import Any

from lantern_core.cognition.beliefs import SELF_SEEN
from lantern_core.cognition.lines import frame_key
from lantern_core.cognition.props import Prop
from lantern_core.world.bridge import phrases, witnesses
from lantern_core.world.bridge.lore import lore
from lantern_core.world.bridge.voice_data import VOICES

MASK = 0xFFFFFFFF
FNV_OFFSET, FNV_PRIME = 0x811C9DC5, 0x01000193
# the kinds of kind, so that a code and a frame never meet
LINE, FRAME, HELPING = "line:", "frame:", "helping:"


def _fnv(text: str) -> int:
    """The 32-bit FNV-1a hash of the UTF-8 bytes of ``text``."""
    h = FNV_OFFSET
    for byte in text.encode("utf-8"):
        h = ((h ^ byte) * FNV_PRIME) & MASK
    return h


def mix(person: str, kind: str, tick: int) -> int:
    """A number from 0 to 2**32 - 1 made from the three, in which none of them can be seen."""
    h = ((_fnv(person) ^ _fnv(kind)) * 0x9E3779B1) & MASK
    h = ((h ^ (tick & MASK)) * 0x85EBCA6B) & MASK
    h ^= h >> 13
    h = (h * 0xC2B2AE35) & MASK
    return h ^ (h >> 16)


def choose(person: str, kind: str, tick: int, count: int) -> int:
    """Which of ``count`` variants ``person`` uses for ``kind`` at ``tick``: 0 to ``count - 1``."""
    return mix(person, kind, tick) % count


def has_voice(person: str) -> bool:
    """Whether ``person`` has a voice of their own, as every person of the cast does."""
    return person in VOICES


def variants(person: str, code: str) -> list[dict[str, str]]:
    """Every way ``person`` says the fixed line ``code``: their variants, or the plain words."""
    plain = phrases.phrase(code)
    voice = VOICES.get(person)
    said = None if voice is None else voice["lines"].get(code)
    return [dict(v) for v in said] if said else [plain]


def phrase(person: str, code: str, at: int) -> dict[str, str]:
    """The two texts of the fixed line ``code`` as ``person`` says it, for a line kept until
    the tick ``at``."""
    options = variants(person, code)
    return options[choose(person, LINE + code, at, len(options))]


def helping(person: str, code: str, at: int) -> dict[str, str]:
    """The two texts of the line ``code`` of a yes that waits as ``person`` says it, for a line kept
    until the tick ``at``, with its slot still in it (``willing``). Only those who can help have
    these lines."""
    options = VOICES[person]["helping"][code]
    return dict(options[choose(person, HELPING + code, at, len(options))])


def frame(person: str, key: str, at: int) -> dict[str, str] | None:
    """The wording of the frame ``key`` that ``person`` uses for a claim made at the tick ``at``,
    or None where they have none of their own."""
    voice = VOICES.get(person)
    said = None if voice is None else voice["frames"].get(key)
    if not said:
        return None
    return dict(said[choose(person, FRAME + key, at, len(said))])


def hedges(person: str) -> dict[str, list[str]] | None:
    """The words ``person`` hedges a guess in, in each language, or None."""
    voice: Any = VOICES.get(person)
    return None if voice is None else voice["hedges"]


def calls(person: str) -> Mapping[str, Mapping[str, str]]:
    """How ``person`` names the others when they speak: ``{cast id: {"zh", "en"}}``. A person with
    no table of their own, and anyone their table does not list, are named as the cast names them.
    """
    voice: Any = VOICES.get(person)
    return {} if voice is None else voice.get("call", {})


def called(person: str, other: str) -> dict[str, str]:
    """What ``person`` calls ``other`` when they speak of them, in both languages: the name their
    table gives, else the name of the cast."""
    own = calls(person).get(other)
    return dict(own) if own is not None else dict(lore().names[other])


def names_for(person: str) -> Mapping[str, Mapping[str, str]]:
    """The names of the town as ``person`` says them: ``Lore.names`` with the table of ``person``
    laid over it. A sentence the town's lines make for ``person`` is made with these."""
    own = calls(person)
    return ChainMap(dict(own), lore().names) if own else lore().names


@functools.lru_cache(maxsize=4096)
def rival_words(
    prop: Prop, teller: str, speaker: str, said_at: int, told: tuple[str, str] | None = None
) -> dict[str, str]:
    """What ``speaker`` adds, after the belief they hold, of the account ``prop`` that ``teller``
    told them and they did not take in, in their own voice. ``said_at`` is the tick of the claim
    and ``told`` the words it came down to them in, if they are not the prop's (``retold``). The
    words are a function of these five things alone, and the result is shared by every caller of
    the cache: do not change it."""
    return lore().lines.rival(
        prop,
        names_for(speaker),
        teller=teller,
        speaker=speaker,
        frame=frame(speaker, "rival", said_at),
        told=told,
    )


def firsthand_words(prop: Prop, speaker: str) -> dict[str, str] | None:
    """A participant speaks of their own part, and a person with words for what they saw says
    those (``witnesses.seen_words``). The crowd witnessed the correction in town."""
    if (seen := witnesses.seen_words(speaker, prop.id)) is not None:
        return seen
    if speaker == "zhou_huoji" and prop.id in ("pr_liner_at_bridge", "pr_liner_looking"):
        li = called(speaker, "li_er")
        if prop.id == "pr_liner_looking":
            return {
                "zh": f"那晚小的瞧见{li['zh']}在桥边找那盏落水的灯笼。",
                "en": f"I saw {li['en']} by the bridge that night, looking for the lost lantern.",
            }
        return {
            "zh": f"那晚小的在桥边见过{li['zh']}。",
            "en": f"I saw {li['en']} by the bridge that night.",
        }
    if prop.id == "pr_set_straight":
        args = prop.args_dict()
        person = args["whom"]
        whom = {"zh": "我", "en": "me"} if speaker == person else called(speaker, person)
        if speaker == args["who"]:
            return {
                "zh": f"小的只说在桥边见过{whom['zh']}。这句话，大伙儿已经当面核对过了。",
                "en": f"All I said was that I saw {whom['en']} at the bridge. "
                "We went over my words in public.",
            }
        clerk = called(speaker, args["who"])
        return {
            "zh": f"核对原话时，我也在场。{clerk['zh']}只说在桥边见过{whom['zh']}。",
            "en": f"I was there when we checked the account. "
            f"{clerk['en']} only reported seeing {whom['en']} at the bridge.",
        }
    if speaker != prop.arg("who"):
        return None
    if prop.id == "pr_he_repaired":
        return {
            "zh": "出事第二天一早，我就把渡船修好了。",
            "en": "I mended the boat first thing the next morning.",
        }
    if prop.id == "pr_liner_looking":
        return {
            "zh": "出事那晚，我在桥边找灯笼。灯笼掉进水里了。",
            "en": "I was looking for the lantern by the bridge that night. "
            "It had fallen in the water.",
        }
    said = lore().lines.say(
        prop, names_for(speaker), modality="assert", claimed_source=SELF_SEEN, speaker=speaker
    )
    if said["zh"].startswith("出事那晚我"):
        said["zh"] = "出事那晚，我" + said["zh"].removeprefix("出事那晚我")
    return said


@functools.lru_cache(maxsize=4096)
def claim_words(
    prop: Prop,
    modality: str,
    claimed_source: str,
    speaker: str,
    pick: int,
    said_at: int,
    told: tuple[str, str] | None = None,
) -> dict[str, str]:
    """What ``speaker`` says in saying ``prop`` in ``modality``, naming ``claimed_source``, in
    their own voice. ``pick`` is the number of the claim (it chooses the hedge), ``said_at`` the
    tick it was made and ``told`` the words it came down to them in, if they are not the prop's
    (``retold``). The words are a function of these seven things alone, and the result is shared
    by every caller of the cache: do not change it."""
    key = frame_key(modality, claimed_source, speaker, lore().lines.is_known(prop))
    if key == "seen" and (direct := firsthand_words(prop, speaker)):
        return direct
    return lore().lines.say(
        prop,
        names_for(speaker),
        modality=modality,
        claimed_source=claimed_source,
        speaker=speaker,
        pick=pick,
        frame=frame(speaker, key, said_at),
        hedges=hedges(speaker),
        told=told,
    )
