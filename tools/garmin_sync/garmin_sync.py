#!/usr/bin/env python3
"""Garmin Connect → Szokáskövető szinkron.

Lehívja az utolsó N nap (alapból 7) alvás-, pulzus-, HRV-, stressz-, Body Battery- és
lépésadatait a nem hivatalos python-garminconnect könyvtárral, és naponként egy
`garmin/YYYY-MM-DD.json` fájlt ír a Szokáskövető mentési mappájába. Az app induláskor
és óránként beolvassa ezeket.

A jelszó soha nem kerül fájlba. Az első futás interaktív (e-mail, jelszó, kétlépcsős kód);
utána a könyvtár a saját tokenjeivel lép be (alapból ~/.garminconnect).

Hiba esetén a `garmin/_status.json` fájlba írja az utolsó sikeres futás idejét és a hibát;
az app ezt jelzi, és felajánlja a kézi bevitelt.

Használat:
    python garmin_sync.py --folder "D:/OneDrive/Szokaskoveto-mentes"
    python garmin_sync.py --folder ... --days 14
    python garmin_sync.py --selftest      # hálózat nélküli önellenőrzés
"""

from __future__ import annotations

import argparse
import getpass
import inspect
import json
import os
import sys
import tempfile
import traceback
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

VERSION = "1.0"
DEFAULT_TOKENSTORE = os.environ.get("GARMINTOKENS", str(Path.home() / ".garminconnect"))


# ---------------------------------------------------------------------------
# Átalakítás: Garmin-válaszok → az app mezői (hálózat nélkül tesztelhető)
# ---------------------------------------------------------------------------

def _get(d: Any, *path: str) -> Any:
    """Biztonságos beágyazott lekérés: hiányzó kulcsnál None."""
    for key in path:
        if not isinstance(d, dict):
            return None
        d = d.get(key)
    return d


def _int(x: Any) -> int | None:
    try:
        if x is None:
            return None
        v = int(round(float(x)))
        return v if v >= 0 else None  # a Garmin a hiányzó értéket gyakran -1/-2-vel jelzi
    except (TypeError, ValueError):
        return None


def _local_hhmm(ms: Any) -> str | None:
    """A Garmin „...TimestampLocal” értékei helyi időt kódolnak UTC-ként (ezredmásodperc)."""
    try:
        if ms is None:
            return None
        return datetime.fromtimestamp(int(ms) / 1000, tz=timezone.utc).strftime("%H:%M")
    except (TypeError, ValueError, OSError, OverflowError):
        return None


def to_day_record(day: str, sleep: Any, stats: Any, hrv: Any) -> dict[str, Any]:
    """Egy nap rekordja az app healthDaily mezőneveivel. A hiányzó adat null."""
    dto = _get(sleep, "dailySleepDTO") or {}
    sleep_seconds = _int(dto.get("sleepTimeSeconds"))
    record = {
        "date": day,
        "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sleepMinutes": round(sleep_seconds / 60) if sleep_seconds else None,
        "sleepScore": _int(_get(dto, "sleepScores", "overall", "value")),
        "bedTime": _local_hhmm(dto.get("sleepStartTimestampLocal")),
        "wakeTime": _local_hhmm(dto.get("sleepEndTimestampLocal")),
        "restingHr": _int(_get(stats, "restingHeartRate")),
        "hrv": _int(_get(hrv, "hrvSummary", "lastNightAvg")),
        "avgStress": _int(_get(stats, "averageStressLevel")),
        "bodyBatteryMax": _int(_get(stats, "bodyBatteryHighestValue")),
        "steps": _int(_get(stats, "totalSteps")),
    }
    return record


# ---------------------------------------------------------------------------
# Fájlok
# ---------------------------------------------------------------------------

def write_json_atomic(path: Path, data: Any) -> None:
    """Átmeneti fájlba ír, majd egy lépésben cseréli le, így félig írt fájl nem marad."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".json", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def read_status(garmin_dir: Path) -> dict[str, Any]:
    try:
        return json.loads((garmin_dir / "_status.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def write_status(garmin_dir: Path, ok: bool, error: str | None) -> None:
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    prev = read_status(garmin_dir)
    write_json_atomic(
        garmin_dir / "_status.json",
        {
            "version": VERSION,
            "lastAttemptAt": now,
            "lastSuccessAt": now if ok else prev.get("lastSuccessAt"),
            "error": None if ok else error,
        },
    )


# ---------------------------------------------------------------------------
# Bejelentkezés (a könyvtár hitelesítése változhat: lásd README)
# ---------------------------------------------------------------------------

def login(tokenstore: str):
    try:
        from garminconnect import Garmin  # type: ignore
    except ImportError as e:  # pragma: no cover
        raise SystemExit("A garminconnect csomag nincs telepítve: pip install -r requirements.txt") from e

    # 1. Mentett tokenekkel, jelszó nélkül.
    try:
        client = Garmin()
        client.login(tokenstore)
        return client
    except Exception:
        pass

    # 2. Interaktív bejelentkezés (csak terminálból; ütemezett futásnál ez hibát ad).
    if not sys.stdin or not sys.stdin.isatty():
        raise RuntimeError(
            "Nincs érvényes mentett bejelentkezés. Futtasd egyszer kézzel terminálból: python garmin_sync.py --folder ..."
        )
    email = input("Garmin e-mail: ").strip()
    password = getpass.getpass("Garmin jelszó (nem kerül mentésre): ")
    kwargs: dict[str, Any] = {"email": email, "password": password}
    if "prompt_mfa" in inspect.signature(Garmin.__init__).parameters:
        kwargs["prompt_mfa"] = lambda: input("Kétlépcsős azonosító kód: ").strip()
    client = Garmin(**kwargs)
    try:
        client.login(tokenstore)
    except TypeError:
        client.login()
    # Tokenek mentése, ha a könyvtár ezt nem teszi meg magától.
    for attr in ("garth", "client"):
        dumper = getattr(getattr(client, attr, None), "dump", None)
        if callable(dumper):
            try:
                Path(tokenstore).mkdir(parents=True, exist_ok=True)
                dumper(tokenstore)
            except Exception:
                pass
            break
    return client


def fetch_day(client: Any, day: str) -> dict[str, Any]:
    """Egy nap lehívása. Egy-egy végpont hibája csak az adott mezőket hagyja üresen."""

    def safe(name: str):
        fn = getattr(client, name, None)
        if not callable(fn):
            return None
        try:
            return fn(day)
        except Exception as e:  # noqa: BLE001
            print(f"  {day}: {name} nem sikerült ({e})", file=sys.stderr)
            return None

    return to_day_record(day, safe("get_sleep_data"), safe("get_stats"), safe("get_hrv_data"))


def has_data(rec: dict[str, Any]) -> bool:
    return any(v is not None for k, v in rec.items() if k not in ("date", "fetchedAt"))


def sync(folder: Path, days: int, tokenstore: str) -> int:
    garmin_dir = folder / "garmin"
    if not folder.is_dir():
        print(f"A mappa nem létezik: {folder}", file=sys.stderr)
        return 2
    try:
        client = login(tokenstore)
        today = date.today()
        written = 0
        for i in range(days):
            day = (today - timedelta(days=i)).isoformat()
            rec = fetch_day(client, day)
            if has_data(rec):
                write_json_atomic(garmin_dir / f"{day}.json", rec)
                written += 1
                print(f"  {day}: kész")
            else:
                print(f"  {day}: nincs adat")
        write_status(garmin_dir, True, None)
        print(f"Kész: {written} nap a(z) {garmin_dir} mappában.")
        return 0
    except Exception as e:  # noqa: BLE001
        msg = f"{type(e).__name__}: {e}"
        print(f"Hiba: {msg}", file=sys.stderr)
        traceback.print_exc()
        try:
            write_status(garmin_dir, False, msg[:300])
        except OSError:
            pass
        return 1


# ---------------------------------------------------------------------------
# Önellenőrzés hálózat nélkül
# ---------------------------------------------------------------------------

def selftest() -> int:
    sleep = {
        "dailySleepDTO": {
            "sleepTimeSeconds": 26400,
            "sleepStartTimestampLocal": 1797379200000,  # 2026-12-16 00:00 helyi idő, UTC-ként kódolva
            "sleepEndTimestampLocal": 1797407400000,
            "sleepScores": {"overall": {"value": 81}},
        }
    }
    stats = {"restingHeartRate": 52, "totalSteps": 8123, "averageStressLevel": 27, "bodyBatteryHighestValue": -1}
    hrv = {"hrvSummary": {"lastNightAvg": 46}}
    rec = to_day_record("2026-12-16", sleep, stats, hrv)
    expected = {
        "sleepMinutes": 440,
        "sleepScore": 81,
        "restingHr": 52,
        "hrv": 46,
        "avgStress": 27,
        "bodyBatteryMax": None,
        "steps": 8123,
    }
    bad = {k: (rec[k], v) for k, v in expected.items() if rec[k] != v}
    if not (isinstance(rec["bedTime"], str) and len(rec["bedTime"]) == 5):
        bad["bedTime"] = (rec["bedTime"], "HH:MM")
    if not has_data(rec) or has_data(to_day_record("2026-12-16", None, None, None)):
        bad["has_data"] = True
    with tempfile.TemporaryDirectory() as d:
        g = Path(d) / "garmin"
        write_json_atomic(g / "2026-12-16.json", rec)
        write_status(g, False, "teszt")
        write_status(g, True, None)
        st = read_status(g)
        if st.get("error") is not None or not st.get("lastSuccessAt"):
            bad["status"] = st
        if json.loads((g / "2026-12-16.json").read_text(encoding="utf-8"))["steps"] != 8123:
            bad["file"] = True
    if bad:
        print("Önellenőrzés HIBA:", bad)
        return 1
    print("Önellenőrzés rendben.")
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description="Garmin Connect → Szokáskövető szinkron")
    p.add_argument("--folder", type=Path, default=os.environ.get("SZOKASKOVETO_FOLDER"), help="a Szokáskövető mentési mappája")
    p.add_argument("--days", type=int, default=7, help="hány napot hívjon le visszamenőleg (alap: 7)")
    p.add_argument("--tokenstore", default=DEFAULT_TOKENSTORE, help="a bejelentkezési tokenek helye (alap: ~/.garminconnect)")
    p.add_argument("--selftest", action="store_true", help="hálózat nélküli önellenőrzés")
    a = p.parse_args()
    if a.selftest:
        return selftest()
    if not a.folder:
        p.error("add meg a mentési mappát: --folder (vagy SZOKASKOVETO_FOLDER környezeti változó)")
    return sync(Path(a.folder).expanduser(), max(1, min(a.days, 60)), a.tokenstore)


if __name__ == "__main__":
    sys.exit(main())
