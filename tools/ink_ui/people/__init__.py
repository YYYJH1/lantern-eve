"""Everybody who has a portrait. A function gives the four parts of one: ``back``, ``plain``,
``stern`` and ``front``, each a list of pieces from the lowest up."""

from __future__ import annotations

from collections.abc import Callable

from ink_ui.papercut import Piece
from ink_ui.people import li, town, zhou

PEOPLE: dict[str, Callable[[], dict[str, list[Piece]]]] = {
    "li_laotai": li.li_laotai,
    "li_da": li.li_da,
    "li_er": li.li_er,
    "li_xiaomei": li.li_xiaomei,
    "shitou": li.shitou,
    "zhou_zhanggui": zhou.zhou_zhanggui,
    "zhou_niangzi": zhou.zhou_niangzi,
    "zhou_dalang": zhou.zhou_dalang,
    "zhou_erlang": zhou.zhou_erlang,
    "zhou_huoji": zhou.zhou_huoji,
    "zuzhang": town.zuzhang,
    "sishu_xiansheng": town.sishu_xiansheng,
    "zhangfang": town.zhangfang,
    "miaozhu": town.miaozhu,
    "mujiang": town.mujiang,
    "zhadeng_shifu": town.zhadeng_shifu,
    "old_he": town.old_he,
    "gengfu": town.gengfu,
    "xiao_man": town.xiao_man,
    "cha_laoban": town.cha_laoban,
}
