"""Реєстрація глобальних команд «/» (PUT замінює весь список). Запуск: python register.py"""
import os

from dotenv import load_dotenv

load_dotenv()

from commands import DEFINITIONS  # noqa: E402
from gamecon import api  # noqa: E402

saved = api("PUT", f"/applications/{os.environ['GAMECON_APP_ID']}/commands", DEFINITIONS)
print(f"Зареєстровано команд: {len(saved)}")
