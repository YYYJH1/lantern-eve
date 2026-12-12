"""Details of work in progress on the public task card.

People move between the events that refresh the agenda. Read their positions and
the work already done as the frame is made. The choice of task, the promise and
the orders for work all stay with the simulation.
"""

from __future__ import annotations

from typing import Any

from lantern_core.world.bridge import (
    agenda_facts,
    bt,
    clock,
    evidence,
    goals_work,
    gossip,
    tasks,
    weather,
)
from lantern_core.world.bridge.numerals import zh_count


def keep(card: dict[str, Any], facts: agenda_facts.Facts, tick: int, number: int) -> None:
    """Today's promise can be kept wherever the helper actually is."""
    window = card["window"]
    if window["day"] != clock.at(tick).day:
        return
    world, state = facts.world, facts.state
    person = card["action"]["npc"]
    npc = state["npcs"]["list"][world.cast.index[person]]
    if evidence.within_reach(world, npc, window["place"]):
        return
    card["window"] = None
    if evidence.within_reach(world, npc, goals_work.BRIDGE):
        name = facts[f"pledge{number}_to"]
        if npc["mode"] == bt.TASK:
            card["action"] = None
            card["next"] = {
                "zh": f"{name['zh']}正在桥边做事，等收工后再去兑现许诺。",
                "en": f"Wait until {name['en']} is free at the bridge to keep your promise.",
            }
        else:
            card["next"] = {
                "zh": f"{name['zh']}还在桥边，可当面兑现许诺。",
                "en": f"{name['en']} is still at the bridge. Keep your promise there.",
            }


def direct_order(card: dict[str, Any], facts: agenda_facts.Facts, tick: int) -> None:
    """Immediate deliveries have a carrying job but no appointment or agreed hour."""
    action = card["action"]
    if action is None or action["verb"] != "entrust" or "item" not in action:
        return
    state, world = facts.state, facts.world
    item, person = action["item"], action["npc"]
    job = state.get("goals", {}).get("supply", {}).get(item)
    if not job or not any(t["id"] == job for t in tasks.open_tasks(state, person)):
        return
    npc = state["npcs"]["list"][world.cast.index[person]]
    carrying = npc.get("carry") == item and npc["qty"] > 0 and npc["mode"] == bt.TASK
    card["window"] = card["action"] = None
    card["waiting"] = "delivery"
    if item == "bamboo":
        card["why"] = agenda_facts.fill(
            {
                "zh": "李大答应送来修桥所需的{bamboo_need}根竹料。",
                "en": "Li Da has agreed to supply all {bamboo_need} bamboo poles.",
            },
            facts,
        )
    else:
        card["why"] = agenda_facts.fill(
            {
                "zh": "周掌柜答应送来补栏杆所需的{timber_need}根木料。",
                "en": "Shopkeeper Zhou has agreed to supply all {timber_need} poles of timber.",
            },
            facts,
        )
    if clock.at(tick).phase == clock.NIGHT:
        card["next"] = {
            "zh": "天已晚，待天明再去桥边查收。",
            "en": "Work has stopped for the night. Check the delivery at dawn.",
        }
    elif npc["mode"] == bt.SHELTER and weather.today(state) == weather.HEAVY_RAIN:
        card["waiting"] = "rain"
        card["next"] = {
            "zh": "大雨挡了路，等雨停后再到桥边查收。",
            "en": "Heavy rain has held up the delivery. Check the bridge when it clears.",
        }
    elif item == "bamboo":
        card["next"] = (
            {"zh": "李大正往桥边送竹料。", "en": "Li Da is carrying bamboo to the bridge."}
            if carrying
            else {"zh": "李大已应下这批竹料，等他取来。", "en": "Li Da will fetch the bamboo."}
        )
    else:
        card["next"] = (
            {
                "zh": "周掌柜正往桥边送木料。",
                "en": "Shopkeeper Zhou is taking timber to the bridge.",
            }
            if carrying
            else {
                "zh": "周掌柜已应下这批木料，稍候到桥边查收。",
                "en": "Shopkeeper Zhou will fetch the timber. Check the bridge later.",
            }
        )


def bamboo(card: dict[str, Any], facts: agenda_facts.Facts, tick: int) -> None:
    """Keep a delivery appointment separate from where to ask for the next load."""
    world, state = facts.world, facts.state
    index = world.cast.index["li_da"]
    li = state["npcs"]["list"][index]
    window = card["window"]
    if card["action"] is None:
        if window is not None and window["place"] == goals_work.BRIDGE:
            delivery(card, facts, tick, li)
        return

    # A refusal still points to the promise that might change Li Da's mind.
    asking = card["action"]["verb"] == "entrust"
    if asking:
        card["why"] = agenda_facts.fill(
            {
                "zh": "修桥要{bamboo_need}根竹料，桥边已有{bamboo_site}根，还差{bamboo_lack}根。",
                "en": "The bridge needs {bamboo_need} bamboo poles. "
                "{bamboo_site} have arrived and {bamboo_lack} are still needed.",
            },
            facts,
        )
    if window is not None and window["day"] > clock.at(tick).day:
        return  # tomorrow's appointment, not a claim about his position tonight

    if window is not None and not evidence.within_reach(world, li, window["place"]):
        card["window"] = None

    # The paper and the card can show a job or sleep. A private exchange
    # between townsfolk only matters when the player actually starts a talk.
    if li["mode"] == bt.TASK or gossip.asleep(li):
        card["action"] = None
        card["next"] = {
            "zh": "李大眼下不得空，稍后再问。",
            "en": "Li Da is busy. Ask again shortly.",
        }
        return
    if not asking:
        return
    if evidence.within_reach(world, li, goals_work.BRIDGE):
        card["next"] = agenda_facts.fill(
            {
                "zh": "竹料已到{bamboo_site}根，还差{bamboo_lack}根。李大还在桥边，可当面商量。",
                "en": "{bamboo_site} poles have arrived. Ask Li Da about the remaining "
                "{bamboo_lack} while he's still at the bridge.",
            },
            facts,
        )
    elif (
        card["window"] is None
        and li["mode"] == bt.ROUTINE
        and li["place"] == world.cast.people[index].home
    ):
        card["next"] = agenda_facts.fill(
            {
                "zh": "李大正往家走。竹料还差{bamboo_lack}根，可在路上问他。",
                "en": "Li Da is on his way home. Catch up with him to ask about "
                "the remaining {bamboo_lack} poles.",
            },
            facts,
        )

    else:
        card["next"] = agenda_facts.fill(
            {
                "zh": "竹料还差{bamboo_lack}根。请李大再送一批。",
                "en": "We still need {bamboo_lack} poles. Ask Li Da for another load.",
            },
            facts,
        )


def delivery(
    card: dict[str, Any], facts: agenda_facts.Facts, tick: int, li: dict[str, Any]
) -> None:
    window = card["window"]
    if tick >= agenda_facts.window_tick(window["day"], window["to"]):
        card["next"] = {
            "zh": "约定的时辰已过，这批竹料还没送到。",
            "en": "This load of bamboo is overdue.",
        }
    elif li["mode"] == bt.SHELTER and li.get("carry") == "bamboo":
        card["next"] = {
            "zh": "李大带着竹料在避雨。雨停后再到桥边查收。",
            "en": "Li Da has taken shelter with the bamboo. Check the bridge after the rain.",
        }
    elif li.get("carry") == "bamboo" and li["qty"] > 0 and li["place"] == goals_work.BRIDGE:
        count = li["qty"]
        left = facts["bamboo_lack"] - count
        if left > 0:
            card["next"] = {
                "zh": f"李大正送{zh_count(count)}根竹料去桥边。送到后还差{zh_count(left)}根。",
                "en": f"Li Da is taking {count} poles to the bridge. We'll still need {left} more.",
            }
        else:
            card["next"] = {
                "zh": f"李大正送最后{zh_count(count)}根竹料去桥边。",
                "en": f"Li Da is taking the last {count} poles to the bridge.",
            }
    else:
        card["next"] = agenda_facts.fill(
            {
                "zh": "李大答应再送{bamboo_open}根竹料。届时到桥边查收。",
                "en": "Li Da promised {bamboo_open} more poles. Check the load at the bridge.",
            },
            facts,
        )


def lanterns(card: dict[str, Any], facts: agenda_facts.Facts, tick: int) -> None:
    """The gate is open and enough helpers have agreed. Only finished jobs count."""
    world, state = facts.world, facts.state
    g = state["goals"]
    now = clock.at(tick)
    start, end = goals_work.LAMP_START_HOUR, goals_work.LAMP_END_HOUR
    temple = card["action"]["place"]
    if any(evidence.within_reach(world, state["player"], p) for p in (temple, goals_work.LANE)):
        card["action"] = None
    finished = g["metrics"]["detour_workers"]
    left = goals_work.DETOUR_WORKERS - finished
    required = goals_work.DETOUR_WORKERS
    card["why"] = {
        "zh": f"夹道的门已开了。{zh_count(required)}名帮手各挂完一段，游灯队伍就能通过。",
        "en": f"The gate is open. Each of the {required} helpers must light a stretch of the lane.",
    }
    ordered = g["lane"]["lamps"]
    rain = weather.today(state) == weather.HEAVY_RAIN
    closed = now.phase == clock.NIGHT or now.hour >= end
    later = rain or (closed and not ordered)
    day = now.day + int(later)
    if day > world.config["days"]:
        card["action"] = None
        card["next"] = {
            "zh": "今日大雨，帮手无法出门挂灯。" if rain else "今日挂灯的时辰已过。",
            "en": "Heavy rain has halted work." if rain else "Time has run out to hang lanterns.",
        }
        return
    card["window"] = {"day": day, "from": start, "to": end, "place": temple}
    if later or (now.hour < start and not ordered):
        when = "明日" if later else "今日"
        date = "tomorrow" if later else "today"
        card["next"] = {
            "zh": f"{when} {start:02d}:00，帮手去庙后挂灯。灯挂好后会有人来报。",
            "en": f"The helpers set out at {start:02d}:00 {date}. "
            "You'll hear when the lanterns are up.",
        }
        if rain:
            card["why"] = {
                "zh": "夹道的门已开了。今日大雨，帮手无法出门挂灯。",
                "en": "The gate is open. Heavy rain has halted work for today.",
            }
    elif not finished:
        card["next"] = {
            "zh": "庙后挂灯的帮手还没收工。灯挂好后会有人来报。",
            "en": "No one has finished hanging lanterns yet. You'll hear when the lane is ready.",
        }
    elif left == 1:
        card["next"] = {
            "zh": f"已有{zh_count(finished)}人收工。等最后一人挂完灯，夹道便能通行。",
            "en": f"{finished} helpers are done. One more and the lane will be ready.",
        }
    else:
        card["next"] = {
            "zh": f"已有{zh_count(finished)}人收工。还须等{zh_count(left)}人挂完灯。",
            "en": f"{finished} of the {goals_work.DETOUR_WORKERS} helpers have finished.",
        }
