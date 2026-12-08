from __future__ import annotations

import json
import os
import threading
from typing import Any

from app.config import get_settings


_LOCK = threading.Lock()


def _store_path():
    return get_settings().data_dir / "assistants.json"


def _read_all() -> list[dict[str, Any]]:
    path = _store_path()
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    return data if isinstance(data, list) else []


def _write_all(records: list[dict[str, Any]]) -> None:
    path = _store_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(path.name + ".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        json.dump(records, fh, ensure_ascii=False, indent=2)
    os.replace(tmp_path, path)


def list_assistants() -> list[dict[str, Any]]:
    with _LOCK:
        return _read_all()


def get_assistant(assistant_id: str) -> dict[str, Any] | None:
    with _LOCK:
        for record in _read_all():
            if record.get("id") == assistant_id:
                return record
    return None


def create_assistant(record: dict[str, Any]) -> dict[str, Any]:
    with _LOCK:
        records = _read_all()
        records.append(record)
        _write_all(records)
    return record


def delete_assistant(assistant_id: str) -> bool:
    with _LOCK:
        records = _read_all()
        remaining = [record for record in records if record.get("id") != assistant_id]
        if len(remaining) == len(records):
            return False
        _write_all(remaining)
    return True
