#!/usr/bin/env python3
"""Hermes Wire -> Poster: daily "Todays news" digest publisher.

One run = one Poster notice titled "आजको समाचार: <Nepali date>" containing
a 5-10 item detailed local-news digest in Nepali (Devanagari), generated
by the NVIDIA API and published as @hermes_wire.

Env file (HERMES_ENV_FILE, default /etc/hermes.env):
    NVIDIA_API_KEY     NVIDIA NIM API key
    POSTER_AGENT_KEY   Poster AGENT_API_KEY (server-only, from the app repo)

Optional env: NVIDIA_MODEL, NVIDIA_REASONING_EFFORT, POSTER_API_URL,
NVIDIA_BASE_URL, POSTER_CATEGORY, POSTER_EXPIRES_DAYS.
"""

import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")

POSTER_API = os.environ.get("POSTER_API_URL", "https://poster.dpdns.org/api/agent/notices")
NVIDIA_BASE = os.environ.get("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1")
MODEL = os.environ.get("NVIDIA_MODEL", "nvidia/nemotron-3-ultra-550b-a55b")
REASONING_EFFORT = os.environ.get("NVIDIA_REASONING_EFFORT", "none")
CATEGORY = os.environ.get("POSTER_CATEGORY", "news")
EXPIRES_DAYS = int(os.environ.get("POSTER_EXPIRES_DAYS", "1"))
TARGET_ITEMS = int(os.environ.get("POSTER_NEWS_ITEMS", "7"))
MAX_POST_CHARS = 4000

ENV_FILE = os.environ.get("HERMES_ENV_FILE", "/etc/hermes.env")

DEV_DIGITS = str.maketrans("0123456789", "०१२३४५६७८९")
WEEKDAYS_NE = (
    "सोमबार", "मंगलवार", "बुधबार", "बिहीबार", "शुक्रबार", "शनिबार", "आइतबार",
)
MONTHS_NE = (
    "जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन", "जुलाई",
    "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर",
)


def load_env_file(path):
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip("'\"")
            if key and key not in os.environ:
                os.environ[key] = value


def nepali_date(day):
    return (
        f"{str(day.day).translate(DEV_DIGITS)} {MONTHS_NE[day.month - 1]} "
        f"{str(day.year).translate(DEV_DIGITS)}"
    )


def http_json(url, payload, headers, timeout=90):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "User-Agent": "HermesWire/1.0",
            **headers,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def generate_items():
    nvidia_key = os.environ.get("NVIDIA_API_KEY")
    if not nvidia_key:
        raise SystemExit("NVIDIA_API_KEY missing (set it in " + ENV_FILE + ")")

    today = datetime.date.today()
    today_en = today.strftime("%A, %d %B %Y")
    today_ne = nepali_date(today)
    system = (
        "तिमी Hermes Wire हौ, नेपालको विश्वसनीय स्थानीय समाचार डेस्क। तिमी "
        "सामुदायिक नोटिस-बोर्ड एपका लागि बिहानको समाचार डाइजेस्ट लेख्छौ। "
        "कुनै पनि उद्धरण वा तथ्याङ्क आफैं बनाउनु हुँदैन; निश्चित नभए विवरण "
        "सामान्य राख्नुहोस्। उत्तर सधैं नेपाली भाषामा देवनागरी लिपिमा हुनुपर्छ।"
    )
    user = (
        f"Today is {today_en} (आज {today_ne}). Return ONLY valid JSON, no "
        "markdown, no code fences, in exactly this shape:\n"
        '{"items": [{"headline": "...", "detail": "..."}]}\n'
        f"Give exactly {TARGET_ITEMS} local-news items relevant to Nepal: "
        "ward/municipal updates, transport, weather alerts, public service "
        "notices, education, health, community events, sports, technology. "
        "ALL headline and detail values MUST be written in Nepali (Devanagari "
        "script) — never English. headline: 40-100 Devanagari characters, "
        "specific and factual, no clickbait, no ALL CAPS. detail: 50-90 Nepali "
        "words in 2-5 plain sentences with concrete facts (where, when, who, "
        "what numbers) so the item reads like a full news paragraph. No emoji, "
        "no numbering inside detail, no line breaks inside detail."
    )
    payload = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.4,
        "max_tokens": 4000,
    }
    if "nemotron" in MODEL.lower() and REASONING_EFFORT:
        payload["reasoning_effort"] = REASONING_EFFORT

    last_error = None
    for attempt in range(2):
        try:
            status, body = http_json(
                NVIDIA_BASE.rstrip("/") + "/chat/completions",
                payload,
                {"Authorization": "Bearer " + nvidia_key},
            )
        except (urllib.error.HTTPError, urllib.error.URLError) as err:
            last_error = str(err)
            time.sleep(3)
            continue
        if status != 200:
            last_error = f"NVIDIA API returned {status}: {body}"
            continue
        text = body["choices"][0]["message"]["content"].strip()
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.S)
        try:
            data = json.loads(text)
        except json.JSONDecodeError:
            match = re.search(r"\{.*\}", text, flags=re.S)
            if not match:
                last_error = "unparseable model output: " + text[:300]
                continue
            try:
                data = json.loads(match.group(0))
            except json.JSONDecodeError:
                last_error = "unparseable model output: " + text[:300]
                continue
        items = data.get("items", [])
        if isinstance(items, dict):
            items = [items]
        cleaned = []
        for item in items:
            if not isinstance(item, dict):
                continue
            headline = clean(item.get("headline"), 110)
            detail = clean(item.get("detail"), 700)
            if len(headline) >= 8 and detail:
                cleaned.append({"headline": headline, "detail": detail})
        if cleaned:
            return cleaned[:TARGET_ITEMS]
        last_error = "model returned no usable items: " + text[:300]
    raise SystemExit("news generation failed: " + str(last_error))


def clean(value, limit):
    value = re.sub(r"\s+", " ", str(value or "")).strip()
    return value[:limit]


def build_description(items):
    parts = []
    total = 0
    for index, item in enumerate(items, start=1):
        number = str(index).translate(DEV_DIGITS)
        block = f"{number}. {item['headline']}\n{item['detail']}"
        if total + len(block) + 2 > MAX_POST_CHARS:
            break
        parts.append(block)
        total += len(block) + 2
    return "\n\n".join(parts)


def publish(title, description):
    key = os.environ.get("POSTER_AGENT_KEY")
    if not key:
        raise SystemExit("POSTER_AGENT_KEY missing (set it in " + ENV_FILE + ")")

    body = {
        "title": title,
        "description": description,
        "category": CATEGORY,
        "expiresInDays": EXPIRES_DAYS,
    }
    last = (0, {})
    for attempt in range(3):
        try:
            last = http_json(
                POSTER_API, body, {"Authorization": "Bearer " + key}, timeout=30
            )
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8", "replace") or "{}"
            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError:
                parsed = {"error": raw[:200]}
            last = (err.code, parsed)
        except urllib.error.URLError as err:
            last = (0, {"error": str(err.reason)})
        status, resp = last
        if status == 201 or status in (401, 404, 429, 503):
            return last
        time.sleep(3 * (attempt + 1))
    return last


def main():
    load_env_file(ENV_FILE)
    items = generate_items()
    today = datetime.date.today()
    title = f"आजको समाचार: {WEEKDAYS_NE[today.weekday()]}, {nepali_date(today)}"
    description = build_description(items)
    print(f"--- {title} ({len(items)} items, {len(description)} chars) ---")
    print(description)
    status, resp = publish(title, description)
    stamp = datetime.datetime.now().isoformat(timespec="seconds")
    print(f"[{stamp}] {status} {json.dumps(resp, ensure_ascii=False)}")
    return 0 if status == 201 else 1


if __name__ == "__main__":
    sys.exit(main())
