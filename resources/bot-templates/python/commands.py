"""Команди бота: опис для реєстрації (python register.py) і обробники."""
import random
from datetime import datetime, timedelta, timezone

from gamecon import EPHEMERAL, MESSAGE, UPDATE, api

DEFINITIONS = [
    {"name": "ping", "description": "Перевірити, що бот живий"},
    {
        "name": "roll",
        "description": "Кинути кубик",
        "options": [{"name": "sides", "description": "Скільки граней (2–100)", "type": 4, "required": False}],
    },
    {
        "name": "mute",
        "description": "Тимчасово заборонити писати (потрібне право тайм-ауту)",
        "options": [
            {"name": "user", "description": "Кого", "type": 6, "required": True},
            {"name": "minutes", "description": "На скільки хвилин", "type": 4, "required": True},
            {"name": "reason", "description": "Причина", "type": 3, "required": False},
        ],
    },
]


def option(interaction, name, default=None):
    for o in interaction["data"].get("options") or []:
        if o["name"] == name:
            return o["value"]
    return default


def roll_button(sides):
    return [{"type": 1, "components": [{"type": 2, "style": 1, "label": "Ще раз", "custom_id": f"roll:{sides}"}]}]


def ping(_):
    return {"type": MESSAGE, "data": {"content": "Понг! 🏓", "flags": EPHEMERAL}}


def roll(interaction):
    sides = min(100, max(2, int(option(interaction, "sides", 6))))
    return {"type": MESSAGE, "data": {"content": f"🎲 {random.randint(1, sides)} (d{sides})", "components": roll_button(sides)}}


def mute(interaction):
    """PATCH /guilds/{id}/members/{id}. Власника й адміністраторів бот не обмежує."""
    if not interaction.get("guild_id"):
        return {"type": MESSAGE, "data": {"content": "Лише в групах.", "flags": EPHEMERAL}}
    minutes = min(40320, max(1, int(option(interaction, "minutes", 5))))
    until = (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()
    reason = option(interaction, "reason") or f"від {interaction['member']['user']['global_name']}"
    try:
        api("PATCH", f"/guilds/{interaction['guild_id']}/members/{option(interaction, 'user')}",
            {"communication_disabled_until": until}, reason)
        return {"type": MESSAGE, "data": {"content": f"Готово: тайм-аут на {minutes} хв.", "flags": EPHEMERAL}}
    except Exception:
        return {"type": MESSAGE, "data": {"content": "Не вийшло: перевірте права бота.", "flags": EPHEMERAL}}


HANDLERS = {"ping": ping, "roll": roll, "mute": mute}


def button_roll(_, sides):
    sides = int(sides)
    return {"type": UPDATE, "data": {"content": f"🎲 {random.randint(1, sides)} (d{sides})", "components": roll_button(sides)}}


BUTTONS = {"roll": button_roll}
