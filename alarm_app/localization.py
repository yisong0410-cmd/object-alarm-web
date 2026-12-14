import json
from pathlib import Path
from typing import Any


_RESOURCE_PATH = Path(__file__).resolve().parent.parent / "resources" / "zh_TW.json"


def load_locale() -> dict[str, Any]:
    with _RESOURCE_PATH.open(encoding="utf-8") as locale_file:
        return json.load(locale_file)
