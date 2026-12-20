import logging
import os
import json
import math
import random
import re
import unicodedata
import uuid
import time
import base64
import hmac
import hashlib
import subprocess
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Tuple, Optional
from http.server import BaseHTTPRequestHandler, HTTPServer
import socket
from urllib.parse import urlparse, quote, parse_qs

import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger(__name__)
from dotenv import load_dotenv

load_dotenv()

PORT = int(os.environ.get("IHBB_SERVER_PORT", "5057"))
DEEPSEEK_API_KEY = os.environ.get("DEEPSEEK_API_KEY")
DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions"
MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-v4-flash")
REASONER_MODEL = os.environ.get("DEEPSEEK_REASONER_MODEL", "deepseek-v4-flash")
ADMIN_COOKIE = "ihbb_admin_session"
ADMIN_EMAIL = str(os.environ.get("IHBB_ADMIN_EMAIL", os.environ.get("ADMIN_EMAIL", ""))).strip().lower()
ADMIN_PASSWORD_HASH = str(os.environ.get("IHBB_ADMIN_PASSWORD_HASH", os.environ.get("ADMIN_PASSWORD_HASH", ""))).strip()
ADMIN_PASSWORD_PLAIN = str(os.environ.get("IHBB_ADMIN_PASSWORD", os.environ.get("ADMIN_PASSWORD", ""))).strip()
ADMIN_SESSION_SECRET = str(
    os.environ.get("IHBB_ADMIN_SESSION_SECRET",
                   os.environ.get("ADMIN_SESSION_SECRET",
                                  os.environ.get("ADMIN_PASSWORD_HASH",
                                                 os.environ.get("ADMIN_PASSWORD", ""))))
).strip()
SUPABASE_URL = str(os.environ.get("SUPABASE_URL", os.environ.get("NEXT_PUBLIC_SUPABASE_URL", "https://laexxsgzldivvizwfjcn.supabase.co"))).strip()
SUPABASE_SERVICE_ROLE_KEY = str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY", os.environ.get("SUPABASE_SERVICE_KEY", ""))).strip()
SESSION_MAX_AGE_SECONDS = 60 * 60 * 12


def env_int(name: str, default: int) -> int:
    raw = str(os.environ.get(name, "")).strip()
    if not raw:
        return default
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


APP_TABLES = [
    {"name": "profiles", "order_by": "created_at.desc", "limit": 200},
    {"name": "classes", "order_by": "created_at.desc", "limit": 200},
    {"name": "class_students", "order_by": "joined_at.desc", "limit": 200},
    {"name": "assignments", "order_by": "created_at.desc", "limit": 200},
    {"name": "assignment_submissions", "order_by": "submitted_at.desc", "limit": 200},
    {"name": "user_wrong_questions", "order_by": "created_at.desc", "limit": 200},
    {"name": "user_drill_sessions", "order_by": "created_at.desc", "limit": 200},
    {"name": "user_coach_attempts", "order_by": "created_at.desc", "limit": 200},
    {"name": "app_feedback", "order_by": "created_at.desc", "limit": 500},
]

REGION_OPTIONS = [
    "Africa",
    "Central Asia",
    "East Asia",
    "Europe",
    "Latin America",
    "Middle East",
    "North America",
    "Oceania",
    "South Asia",
    "Southeast Asia",
    "World",
]

ERA_LABELS = {
    "01": "8000 BCE – 600 BCE",
    "02": "600 BCE – 600 CE",
    "03": "600 CE – 1450 CE",
    "04": "1450 CE – 1750 CE",
    "05": "1750 – 1914",
    "06": "1914 – 1991",
    "07": "1991 – Present",
}


def normalize(s: str) -> str:
    return " ".join("".join(ch.lower() if ch.isalnum() else " " for ch in (s or "")).split())


def normalize_compact(s: str) -> str:
    return "".join(ch.lower() for ch in (s or "") if ch.isalnum())


def basic_match(user: str, expected: str, aliases: List[str]) -> bool:
    nu = normalize_compact(user)
    if not nu:
        return False
    if nu == normalize_compact(expected):
        return True
    for a in aliases or []:
        if nu == normalize_compact(a):
            return True
    return False


def levenshtein(a: str, b: str) -> int:
    left = str(a or "")
    right = str(b or "")
    if not left:
        return len(right)
    if not right:
        return len(left)

    prev = list(range(len(right) + 1))
    curr = [0] * (len(right) + 1)
    for i, ch_left in enumerate(left, start=1):
        curr[0] = i
        for j, ch_right in enumerate(right, start=1):
            cost = 0 if ch_left == ch_right else 1
            curr[j] = min(
                prev[j] + 1,
                curr[j - 1] + 1,
                prev[j - 1] + cost,
            )
        prev, curr = curr, prev
    return prev[len(right)]


def lenient_match(user: str, expected: str, aliases: List[str]) -> bool:
    nu = normalize_compact(user)
    if not nu:
        return False

    candidates = [expected, *(aliases or [])]
    for candidate in candidates:
        nc = normalize_compact(candidate)
        if not nc:
            continue
        if nu == nc:
            return True
        max_len = max(len(nu), len(nc))
        distance = levenshtein(nu, nc)
        similarity = 1 - (distance / max_len) if max_len else 0
        if (max_len <= 8 and distance <= 1) or (max_len <= 18 and distance <= 2) or similarity >= 0.88:
            return True
    return False


_ROMAN_ORDINALS = "I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV XXV XXVI XXVII XXVIII XXIX XXX XXXI XXXII XXXIII XXXIV XXXV XXXVI XXXVII XXXVIII XXXIX".split()


def exact_year_answer(user, expected, aliases, question=""):
    key = re.fullmatch(r"""([1-9][0-9]{3})(?:\s*\(prompt on [“"']?[0-9]{1,3}[”"']?\))?""",
                       str(expected or "").strip(), flags=re.I)
    if not key or ("(" not in key[0] and not re.search(r"\b(?:year|date|when)\b", question[-175:], re.I)):
        return None
    guess = unicodedata.normalize("NFKC", str(user or "")).strip()
    year = re.fullmatch(r"(?:in\s+)?([1-9][0-9]{3})[.!]?", guess, flags=re.I)
    return bool((year and year[1] == key[1]) or (guess and any(
        guess.lower() == unicodedata.normalize("NFKC", str(alias or "")).strip().lower()
        for alias in aliases
    )))


def numbered_answer(user, expected, aliases):
    """Resolve same-name numbered answers before typo tolerance or remote grading."""
    def clean(value):
        return re.sub(r"[^a-zA-Z0-9]+", " ", unicodedata.normalize("NFKC", str(value or ""))).strip()

    def number(token, war):
        if re.fullmatch(r"[1-9][0-9]?", token):
            return int(token)
        if war and token.lower() in ("one", "two"):
            return 1 if token.lower() == "one" else 2
        return _ROMAN_ORDINALS.index(token.upper()) + 1 if token.upper() in _ROMAN_ORDINALS else 0

    guess = clean(user).lower()
    targets = [expected, *aliases]
    if not guess or any(clean(target).lower() == guess for target in targets):
        return None
    conflict = False
    for target in targets:
        raw_stem, separator, token = clean(target).rpartition(" ")
        stem = raw_stem.lower()
        war = stem == "world war"
        if not separator or (not war and token not in _ROMAN_ORDINALS):
            continue
        intended = number(token, war)
        if not intended:
            continue
        if guess == stem:
            conflict = True
        prefix = stem + " "
        if guess.startswith(prefix):
            given = number(guess[len(prefix):], war)
            if given == intended:
                return True
            if given:
                conflict = True
    return False if conflict else None


def parse_json_from_content(content: str) -> Dict[str, Any]:
    txt = (content or "").strip()
    if not txt:
        return {}
    try:
        return json.loads(txt)
    except Exception:
        pass
    cleaned = txt
    if cleaned.startswith("```"):
        cleaned = cleaned.lstrip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:]
    cleaned = cleaned.rstrip("`").strip()
    s = cleaned.find("{")
    e = cleaned.rfind("}")
    if s == -1 or e == -1 or e <= s:
        return {}
    try:
        return json.loads(cleaned[s:e + 1])
    except Exception:
        return {}


def string_value(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, (int, float, bool)):
        return str(value)
    return ""


def deepseek_api_key_ready() -> bool:
    key = string_value(DEEPSEEK_API_KEY)
    if not key:
        return False
    lowered = key.lower()
    if key == "sk-...":
        return False
    return "replace sk-" not in lowered and "your actual deepseek api key" not in lowered


def attach_provider_status(payload: Dict[str, Any], status: str = "", message: str = "") -> Dict[str, Any]:
    out = dict(payload or {})
    if status:
        out["provider_status"] = status
    if message:
        out["provider_message"] = message
        existing_message = string_value(out.get("message"))
        if existing_message and not existing_message.startswith(message):
            out["message"] = f"{message} {existing_message}"
        elif not existing_message:
            out["message"] = message
    return out


def to_alias_array(value: Any) -> List[str]:
    if isinstance(value, list):
        return list(dict.fromkeys(string_value(v) for v in value if string_value(v)))
    if isinstance(value, str):
        return list(dict.fromkeys(part.strip() for part in re.split(r"[;,|]", value) if part.strip()))
    return []


def split_sentences(text: str) -> List[str]:
    cleaned = re.sub(r"\s+", " ", text or "").strip()
    if not cleaned:
        return []
    return [part.strip() for part in re.split(r"(?<=[.!?])\s+(?=[A-Z\"'])", cleaned) if part.strip()]


def normalize_region(value: Any) -> str:
    text = string_value(value).lower()
    if not text:
        return ""
    for region in REGION_OPTIONS:
        if region.lower() == text:
            return region
    alias_map = {
        "americas": "North America",
        "america": "North America",
        "northamerica": "North America",
        "latinamerica": "Latin America",
        "middleeast": "Middle East",
        "eastasia": "East Asia",
        "southasia": "South Asia",
        "southeastasia": "Southeast Asia",
        "centralasia": "Central Asia",
    }
    return alias_map.get(re.sub(r"[^a-z]+", "", text), "")


def normalize_era_code(value: Any) -> str:
    text = string_value(value)
    if not text:
        return ""
    if text in ERA_LABELS:
        return text
    lower = text.lower()
    for code, label in ERA_LABELS.items():
        if label.lower() == lower:
            return code
    normalized_text = re.sub(r"[^a-z0-9]+", " ", lower).strip()
    for code, label in ERA_LABELS.items():
        normalized_label = re.sub(r"[^a-z0-9]+", " ", label.lower()).strip()
        if normalized_text and (normalized_text in normalized_label or normalized_label in normalized_text):
            return code
    if "8000" in lower or "600 bce" in lower:
        return "01"
    if "600 ce" in lower or "classical" in lower:
        return "02"
    if "1450" in lower:
        return "03"
    if "1750" in lower:
        return "04"
    if "1914" in lower:
        return "05"
    if "1991" in lower:
        return "06"
    if "present" in lower or "modern" in lower:
        return "07"
    return ""


def make_generated_id() -> str:
    return f"gen_{uuid.uuid4().hex[:16]}"


def token_overlap_ratio(a: str, b: str) -> float:
    aa = set((a or "").split())
    bb = set((b or "").split())
    if not aa or not bb:
        return 0.0
    overlap = sum(1 for x in aa if x in bb)
    return overlap / float(max(1, min(len(aa), len(bb))))


def guess_topic(question: str) -> str:
    t = normalize(question)
    if not t:
        return "General"
    if any(k in t for k in ["battle", "war", "campaign", "siege", "army", "navy", "admiral", "military"]):
        return "Military"
    if any(k in t for k in ["treaty", "law", "constitution", "election", "parliament", "policy", "minister"]):
        return "Politics"
    if any(k in t for k in ["religion", "church", "pope", "caliph", "buddh", "islam", "hindu", "christian"]):
        return "Religion"
    if any(k in t for k in ["econom", "trade", "bank", "tax", "industry", "market", "finance"]):
        return "Economy"
    if any(k in t for k in ["art", "painting", "novel", "poem", "literature", "music", "composer"]):
        return "Culture"
    if any(k in t for k in ["science", "physics", "chemistry", "biology", "medicine", "theory", "astronomy"]):
        return "Science"
    return "General"


def icon_for_focus(region: str, topic: str) -> str:
    region_icons = {
        "africa": "🌍",
        "europe": "🏰",
        "north america": "🦅",
        "latin america": "🗿",
        "middle east": "🕌",
        "east asia": "🏯",
        "south asia": "🪷",
        "southeast asia": "🌴",
        "central asia": "🐎",
        "oceania": "🌊",
        "world": "🌐",
    }
    topic_icons = {
        "military": "⚔️",
        "politics": "🏛️",
        "religion": "🕯️",
        "economy": "💰",
        "culture": "🎭",
        "science": "🧪",
        "general": "📘",
    }
    r = (region or "").strip().lower()
    t = (topic or "").strip().lower()
    return region_icons.get(r) or topic_icons.get(t) or "📘"


def fallback_related_facts(region: str, era: str, topic: str) -> List[str]:
    r = str(region or "this region")
    e = str(era or "this period")
    t = str(topic or "General").lower()
    return [
        f"Fact 1: [Timeline Anchor] - Place this in {e}; similar clues in different eras often indicate different answers.",
        f"Fact 2: [Regional Anchor] - Keep it tied to {r}; cross-region lookalikes are a common trap.",
        f"Fact 3: [Theme Link] - This is most testable through {t} consequences, not isolated name recall.",
    ]


def canonical_answer_text(answer: str) -> str:
    txt = str(answer or "").strip()
    if not txt:
        return ""
    txt = re.sub(r"\s*\([^)]*\)", "", txt)
    txt = re.sub(r"\s*\[[^\]]*\]", "", txt)
    txt = re.sub(r"\s+", " ", txt).strip(" ,;:.")
    return txt or str(answer or "").strip()


def wiki_link_for_answer(answer: str) -> str:
    canonical = canonical_answer_text(answer)
    if not canonical:
        return ""
    slug = canonical.replace(" ", "_")
    return f"https://en.wikipedia.org/wiki/{quote(slug, safe='()_')}"


def fallback_explanation_bullets(payload: Dict[str, Any], correct: bool, reason: str, region: str, era: str, topic: str) -> List[str]:
    user_answer = str(payload.get("user_answer", payload.get("answer", ""))).strip()
    comparison = (
        "Your answer already matched the expected target, so the job now is to remember which clues made it uniquely correct."
        if correct else
        (f"Your answer '{user_answer}' was in the same topic neighborhood, but the clue set narrowed to a different answer." if user_answer else "Your response was close to the topic area, but the clue set narrowed to a different answer.")
    )
    anchors = f"Use {era or 'the era'} and {region or 'the region'} as elimination anchors before committing to an answer."
    topic_note = f"Prioritize {topic.lower()} clues such as names, titles, offices, or signature events that point to only one target."
    reason_note = reason or "Focus on the clue that uniquely separates the expected answer from nearby lookalikes."
    return [comparison, anchors, topic_note, reason_note]


def fallback_study_tip(region: str, era: str, topic: str) -> str:
    return f"Run a short drill on {region or 'this region'} {('in ' + era) if era else ''} and stop on the first clue that rules out the closest lookalike. Focus especially on {topic.lower()} triggers.".strip()


def fallback_coach(payload: Dict[str, Any], correct: bool, reason: str) -> Dict[str, Any]:
    meta = payload.get("meta", {}) if isinstance(payload.get("meta"), dict) else {}
    region = str(meta.get("category") or meta.get("region") or "World")
    era = str(meta.get("era") or "")
    topic = guess_topic(str(payload.get("question", "")))
    explanation_bullets = fallback_explanation_bullets(payload, correct, reason, region, era, topic)
    related_facts = fallback_related_facts(region, era, topic)
    canonical_answer = canonical_answer_text(str(payload.get("expected", payload.get("expected_answer", ""))))
    return {
        "summary": "You got it right. Keep tying clues to the specific historical context." if correct else "This was likely a near-miss in concept matching rather than total misunderstanding.",
        "explanation": " ".join(explanation_bullets),
        "explanation_bullets": explanation_bullets,
        "related_facts": related_facts,
        "key_clues": [
            "Identify the most specific clue that disambiguates lookalikes.",
            "Lock the answer to a timeline or region anchor before committing.",
            "Prefer named events, titles, and offices over broad topic similarity."
        ],
        "study_tip": fallback_study_tip(region, era, topic),
        "canonical_answer": canonical_answer,
        "wiki_link": wiki_link_for_answer(canonical_answer),
        "study_focus": {
            "region": region,
            "era": era,
            "topic": topic,
            "icon": icon_for_focus(region, topic),
        },
        "error_diagnosis": reason or explanation_bullets[0],
        "overlap_explainer": reason or related_facts[0],
        "confidence": "low",
    }


def normalize_coach(raw: Any, payload: Dict[str, Any], correct: bool, reason: str) -> Dict[str, Any]:
    rc = raw if isinstance(raw, dict) else {}
    meta = payload.get("meta", {}) if isinstance(payload.get("meta"), dict) else {}
    sf = rc.get("study_focus", {}) if isinstance(rc.get("study_focus"), dict) else {}
    meta_region = str(meta.get("category") or meta.get("region") or "").strip()
    raw_region = str(sf.get("region") or "").strip()
    region = normalize_region(raw_region) or normalize_region(meta_region)
    if not region:
        # The model proposed a focus label that is not one of the question bank's
        # canonical regions. Leave region empty and fold that label into the topic
        # so the coach never displays a category that does not exist in the bank.
        region = ""
    folded_region = raw_region if raw_region and region.lower() != raw_region.lower() else ""
    raw_topic = str(sf.get("topic") or "").strip()
    topic = " • ".join(part for part in (folded_region, raw_topic) if part) or guess_topic(str(payload.get("question", ""))) or "General"
    era = str(sf.get("era") or meta.get("era") or "").strip()
    icon = str(sf.get("icon") or icon_for_focus(region, topic)).strip() or icon_for_focus(region, topic)
    key_clues = []
    if isinstance(rc.get("key_clues"), list):
        key_clues = [str(x).strip() for x in rc.get("key_clues") if str(x).strip()][:4]
    related_facts = []
    if isinstance(rc.get("related_facts"), list):
        related_facts = [str(x).strip() for x in rc.get("related_facts") if str(x).strip()][:5]
    explanation_bullets = []
    if isinstance(rc.get("explanation_bullets"), list):
        explanation_bullets = [str(x).strip() for x in rc.get("explanation_bullets") if str(x).strip()][:5]
    elif str(rc.get("explanation") or "").strip():
        explanation_bullets = [str(rc.get("explanation")).strip()]
    fallback_facts = fallback_related_facts(region, era, topic)
    merged_explanation = explanation_bullets or fallback_explanation_bullets(payload, correct, reason, region, era, topic)
    merged_related_facts = related_facts or fallback_facts
    canonical_answer = canonical_answer_text(str(rc.get("canonical_answer") or payload.get("expected") or payload.get("expected_answer") or ""))
    wiki_link = str(rc.get("wiki_link") or wiki_link_for_answer(canonical_answer)).strip()
    confidence = str(rc.get("confidence", "")).lower()
    if confidence not in ("high", "medium", "low"):
        confidence = "low"
    return {
        "summary": str(rc.get("summary") or ("Correct answer with good clue alignment." if correct else "This answer was not accepted; review clue disambiguation.")).strip(),
        "explanation": " ".join(merged_explanation).strip(),
        "explanation_bullets": merged_explanation,
        "related_facts": merged_related_facts,
        "error_diagnosis": str(rc.get("error_diagnosis") or reason or merged_explanation[0]).strip(),
        "overlap_explainer": str(rc.get("overlap_explainer") or " | ".join(merged_related_facts) or reason or "Use the most specific clues to separate related answers.").strip(),
        "key_clues": key_clues or [
            "Track clues that uniquely identify the expected answer.",
            "Use era and region to eliminate close alternatives.",
            "Prefer named events, titles, and offices over broad topic overlap."
        ],
        "study_tip": str(rc.get("study_tip") or rc.get("memory_hook") or rc.get("next_check_question") or fallback_study_tip(region, era, topic)).strip(),
        "canonical_answer": canonical_answer,
        "wiki_link": wiki_link,
        "study_focus": {
            "region": region,
            "era": era,
            "topic": topic,
            "icon": icon,
        },
        "confidence": confidence,
    }


def call_deepseek(messages: List[Dict[str, str]], max_tokens: int = 300, temperature: Optional[float] = 0.0,
                  model: Optional[str] = None, timeout: int = 30, json_output: bool = True,
                  thinking_enabled: bool = False) -> Any:
    headers = {
        "Authorization": f"Bearer {DEEPSEEK_API_KEY}",
        "Content-Type": "application/json",
    }
    resolved_model = model or MODEL

    def perform_request(use_json_output: bool) -> Tuple[Any, str, str, str]:
        body = {
            "model": resolved_model,
            "messages": messages,
            "max_tokens": max_tokens,
        }
        body["thinking"] = {"type": "enabled" if thinking_enabled else "disabled"}
        if thinking_enabled:
            body["reasoning_effort"] = "high"
        if use_json_output:
            body["response_format"] = {"type": "json_object"}
        if temperature is not None:
            body["temperature"] = temperature
        r = requests.post(DEEPSEEK_URL, headers=headers, json=body, timeout=timeout)
        r.raise_for_status()
        data = r.json()
        choice = data["choices"][0] if data.get("choices") else {}
        message = choice.get("message", {}) if isinstance(choice, dict) else {}
        content = string_value(message.get("content"))
        reasoning_content = string_value(message.get("reasoning_content"))
        parsed = parse_json_from_content(content)
        if parsed:
            return parsed, content, reasoning_content, string_value(choice.get("finish_reason")) or "unknown"
        if reasoning_content:
            reasoning_parsed = parse_json_from_content(reasoning_content)
            if reasoning_parsed:
                log.warning(
                    "DeepSeek %s returned usable JSON in reasoning_content; accepting it as a fallback parse.",
                    resolved_model,
                )
                return reasoning_parsed, content, reasoning_content, string_value(choice.get("finish_reason")) or "unknown"
        return None, content, reasoning_content, string_value(choice.get("finish_reason")) or "unknown"

    use_json_output = json_output
    for attempt in range(2):
        try:
            parsed, _, _, _ = perform_request(use_json_output)
            if parsed:
                return parsed
            if attempt == 1:
                return None
            use_json_output = False
            log.warning("DeepSeek returned empty or invalid JSON; retrying once.")
        except (requests.exceptions.Timeout, requests.exceptions.ConnectionError):
            if attempt == 1:
                raise
        except requests.exceptions.HTTPError as error:
            response = error.response
            if attempt == 1 or response is None or response.status_code not in (408, 425, 429, 500, 502, 503, 504):
                raise
            try:
                delay = float(response.headers.get("Retry-After", "0"))
            except (ValueError, TypeError):
                delay = 0
            if delay > 2:
                raise
            time.sleep(max(0.5, delay))
            continue
        except ValueError:
            if attempt == 1:
                raise
        time.sleep(0.5 + random.random() * 0.25)
    return None


def grade_with_deepseek(payload: Dict[str, Any]) -> Dict[str, Any]:
    question = str(payload.get("question", ""))
    expected = str(payload.get("expected", payload.get("expected_answer", "")))
    aliases = payload.get("aliases", []) if isinstance(payload.get("aliases"), list) else []
    user_answer = str(payload.get("user_answer", payload.get("answer", "")))
    strict = bool(payload.get("strict", True))
    coach_enabled = bool(payload.get("coach_enabled", False))
    coach_only = bool(payload.get("coach_only", False))
    coach_depth = str(payload.get("coach_depth", "full"))
    supplied_correct = payload.get("correct") if isinstance(payload.get("correct"), bool) else None
    supplied_reason = str(payload.get("reason", payload.get("grade_reason", "")))

    numbered = None if basic_match(user_answer, expected, aliases) else numbered_answer(user_answer, expected, aliases)
    exact_year = exact_year_answer(user_answer, expected, aliases, question)
    decision = exact_year if exact_year is not None else numbered
    if not coach_only and decision is not None:
        if exact_year is not None:
            reason = "Matched the year or an accepted answer." if decision else "Use the exact full year from the answer key."
        else:
            reason = "Accepted an equivalent number format." if decision else "The answer needs the same number as the answer key."
        out = {"correct": decision, "reason": reason, "source": "local"}
        if coach_enabled:
            out["coach"] = None if decision else fallback_coach(payload, False, reason)
        return out

    fallback_correct = decision if decision is not None else lenient_match(user_answer, expected, aliases)

    if not DEEPSEEK_API_KEY:
        locked_correct = supplied_correct if (coach_only and supplied_correct is not None) else fallback_correct
        locked_reason = supplied_reason if coach_only and supplied_reason else "DEEPSEEK_API_KEY not set; used lenient matcher"
        out = {
            "correct": locked_correct,
            "reason": locked_reason, "source": "fallback", "fallback_code": "PROVIDER_NOT_CONFIGURED"
        }
        if coach_enabled:
            out["coach"] = None if locked_correct else fallback_coach(payload, locked_correct, out["reason"])
        return out

    try:
        if not coach_enabled:
            system = (
                "You are an IHBB short-answer grader.\n"
                "Be lenient on spelling and minor phonetic variations when the intended answer is clear.\n"
                "If the student's wording is understandable and the phonics line up with the expected answer, mark it correct instead of penalizing small spelling mistakes.\n"
                "Return only JSON: {\"correct\": boolean, \"reason\": string}."
            )
            user = {
                "question": question,
                "expected": expected,
                "aliases": aliases,
                "user_answer": user_answer,
                "strict": strict,
            }
            obj = call_deepseek([
                {"role": "system", "content": system},
                {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
            ], max_tokens=220, timeout=12)
            if not isinstance(obj, dict) or not isinstance(obj.get("correct"), bool):
                return {
                    "correct": fallback_correct,
                    "reason": "AI grading unavailable; used local answer matching.", "source": "fallback", "fallback_code": "PROVIDER_INVALID_JSON"
                }
            correct = bool(obj.get("correct"))
            reason = str(obj.get("reason", ""))
            if not correct and re.search(r"(spell|typo|phon|pronoun|misspell|capital)", reason, re.I) and lenient_match(user_answer, expected, aliases):
                correct = True
                reason = "Accepted with lenient spelling matching."
            return {"correct": correct, "reason": reason, "source": "deepseek"}

        if coach_only:
            locked_correct = fallback_correct if supplied_correct is None else bool(supplied_correct)
            locked_reason = supplied_reason or ("Correct by prior grading pass." if locked_correct else "Incorrect by prior grading pass.")
            if locked_correct:
                return {"correct": locked_correct, "reason": locked_reason, "coach": None}
            coach_only_system = (
                "Act as a personalized IHBB coach. Generate only coaching content for an already-graded incorrect answer.\n"
                "Do not re-grade. Respect provided is_correct and reason as the locked verdict.\n"
                "Address the student directly and use their wrong answer to explain the mismatch.\n"
                "Be lenient on spelling and minor phonetic variations when the intended answer is clear.\n"
                "If the student's wording is understandable and the phonics line up with the expected answer, treat it as correct instead of penalizing small spelling mistakes.\n"
                "Do not write a paragraph block; use bullet-style strings in arrays.\n"
                "INSTRUCTIONS:\n"
                "1) summary: one concise personalized takeaway.\n"
                "2) error_diagnosis: explicitly state why the student's answer missed.\n"
                "3) overlap_explainer: explain the distinction between the student's answer and the correct answer.\n"
                "4) explanation_bullets: 3 to 4 short bullet strings that teach the answer in context.\n"
                "5) related_facts: 3 to 5 short bullet strings with valuable adjacent facts.\n"
                "6) key_clues: 2 to 4 short bullet strings quoting or paraphrasing the best giveaway clues.\n"
                "7) study_tip: one concrete next study move.\n"
                "8) canonical_answer: the clean answer only, with parenthetical grading notes removed.\n"
                "9) wiki_link: https://en.wikipedia.org/wiki/{canonical_answer_with_spaces_replaced_by_underscores}.\n"
                "Return strict JSON with this shape only:\n"
                "{\"coach\": {"
                "\"summary\": \"1-sentence definitive takeaway.\", "
                "\"error_diagnosis\": \"Why the student's answer was not accepted.\", "
                "\"overlap_explainer\": \"How the wrong answer overlaps with but differs from the right one.\", "
                "\"explanation_bullets\": ["
                "\"Personalized teaching bullet 1\", "
                "\"Personalized teaching bullet 2\", "
                "\"Personalized teaching bullet 3\"], "
                "\"related_facts\": ["
                "\"Fact bullet 1\", "
                "\"Fact bullet 2\", "
                "\"Fact bullet 3\"], "
                "\"key_clues\": ["
                "\"Specific clue that gives it away\", "
                "\"A chronological or spatial anchor\"], "
                "\"study_tip\": \"A concrete next drill or recall move.\", "
                "\"canonical_answer\": \"Clean canonical answer only\", "
                "\"wiki_link\": \"https://en.wikipedia.org/wiki/Clean_Canonical_Answer\", "
                "\"study_focus\": {\"region\": \"String\", \"era\": \"String\", \"topic\": \"String\"}, "
                "\"confidence\": \"low|medium|high\"}}"
            )
            coach_only_user = {
                "question": question,
                "expected_answer": expected,
                "aliases": aliases,
                "user_answer": user_answer,
                "is_correct": locked_correct,
                "reason": locked_reason,
                "category": str((payload.get("meta", {}) or {}).get("category", "")) if isinstance(payload.get("meta"), dict) else "",
                "strict": strict,
                "coach_depth": coach_depth,
                "meta": payload.get("meta", {}),
            }
            coach_obj = call_deepseek([
                {"role": "system", "content": coach_only_system},
                {"role": "user", "content": json.dumps(coach_only_user, ensure_ascii=False)},
            ], max_tokens=760, timeout=18)
            if not isinstance(coach_obj, dict):
                return {
                    "correct": locked_correct,
                    "reason": locked_reason,
                    "source": "fallback", "fallback_code": "PROVIDER_INVALID_JSON",
                    "coach": fallback_coach(payload, locked_correct, locked_reason)
                }
            coach = normalize_coach(coach_obj.get("coach", coach_obj), payload, locked_correct, locked_reason)
            return {"correct": locked_correct, "reason": locked_reason, "coach": coach, "source": "deepseek"}

        coach_system = (
            "Act as a personalized IHBB coach. Your goal is to provide a high-density \"Micro-Lesson\" "
            "that helps a student not just memorize a fact, but understand its place in a broader system of knowledge.\n"
            "First, grade the answer and return top-level fields: {\"correct\": boolean, \"reason\": string}. "
            "If the answer is correct, return coach as null. Only generate coach content for incorrect answers.\n"
            "CONTEXT KEYS PROVIDED: question, expected_answer, user_answer, aliases, strict, category, meta, coach_depth.\n"
            "Be lenient on spelling and minor phonetic variations when the intended answer is clear.\n"
            "If the student's wording is understandable and the phonics line up with the expected answer, mark it correct instead of penalizing small spelling mistakes.\n"
            "INSTRUCTIONS:\n"
            "1) Personalize the lesson to the student's wrong answer.\n"
            "2) Do not write one large paragraph; use bullet-style strings in arrays.\n"
            "3) explanation_bullets: 3 to 4 short bullets teaching why the correct answer fits.\n"
            "4) related_facts: 3 to 5 short bullets with valuable adjacent facts.\n"
            "5) key_clues: 2 to 4 short bullets identifying the best giveaway clues.\n"
            "6) canonical_answer must be the clean answer only, with parenthetical grading notes removed.\n"
            "7) wiki_link must be https://en.wikipedia.org/wiki/{canonical_answer_with_spaces_replaced_by_underscores}.\n"
            "Use question-specific clues and avoid generic encyclopedia dumps.\n"
            "OUTPUT FORMAT (Strict JSON, no markdown):\n"
            "{\"correct\": boolean, \"reason\": string, \"coach\": {"
            "\"summary\": \"1-sentence definitive takeaway.\", "
            "\"error_diagnosis\": \"Why the student's answer was not accepted.\", "
            "\"overlap_explainer\": \"How the wrong answer overlaps with but differs from the right one.\", "
            "\"explanation_bullets\": ["
            "\"Personalized teaching bullet 1\", "
            "\"Personalized teaching bullet 2\", "
            "\"Personalized teaching bullet 3\"], "
            "\"related_facts\": ["
            "\"Fact bullet 1\", "
            "\"Fact bullet 2\", "
            "\"Fact bullet 3\"], "
            "\"key_clues\": ["
            "\"Specific clue that gives it away\", "
            "\"A chronological or spatial anchor\"], "
            "\"study_tip\": \"A concrete next drill or recall move.\", "
            "\"canonical_answer\": \"Clean canonical answer only\", "
            "\"wiki_link\": \"https://en.wikipedia.org/wiki/Clean_Canonical_Answer\", "
            "\"study_focus\": {\"region\": \"String\", \"era\": \"String\", \"topic\": \"String\"}, "
            "\"confidence\": \"low|medium|high\"}}"
        )
        coach_user = {
            "question": question,
            "expected_answer": expected,
            "aliases": aliases,
            "user_answer": user_answer,
            "category": str((payload.get("meta", {}) or {}).get("category", "")) if isinstance(payload.get("meta"), dict) else "",
            "strict": strict,
            "coach_depth": coach_depth,
            "meta": payload.get("meta", {}),
        }
        obj = call_deepseek([
            {"role": "system", "content": coach_system},
            {"role": "user", "content": json.dumps(coach_user, ensure_ascii=False)},
        ], max_tokens=900, timeout=18)
        if not isinstance(obj, dict) or not isinstance(obj.get("correct"), bool):
            reason = "Could not parse DeepSeek response; used fallback matcher"
            return {
                "correct": fallback_correct,
                "reason": reason, "source": "fallback", "fallback_code": "PROVIDER_INVALID_JSON",
                "coach": None if fallback_correct else fallback_coach(payload, fallback_correct, reason)
            }

        correct = bool(obj.get("correct"))
        reason = str(obj.get("reason", ""))
        if correct:
            return {"correct": correct, "reason": reason, "source": "deepseek", "coach": None}
        coach = normalize_coach(obj.get("coach", obj), payload, correct, reason)
        return {"correct": correct, "reason": reason, "source": "deepseek", "coach": coach}

    except requests.exceptions.Timeout as e:
        log.error("DeepSeek API request timeout: %s", e)
    except requests.exceptions.ConnectionError as e:
        log.error("DeepSeek API connection error: %s", e)
    except requests.exceptions.HTTPError as e:
        log.error("DeepSeek API HTTP error: %s, response: %s", e, getattr(e.response, "text", ""))
    except Exception as e:
        log.exception("DeepSeek API unexpected error: %s", e)

    reason = "LLM grading unavailable; used fallback matcher"
    locked_correct = supplied_correct if (coach_only and supplied_correct is not None) else fallback_correct
    out = {"correct": locked_correct, "reason": supplied_reason if coach_only and supplied_reason else reason,
           "source": "fallback", "fallback_code": "PROVIDER_UNAVAILABLE"}
    if coach_enabled:
        out["coach"] = None if locked_correct else fallback_coach(payload, locked_correct, out["reason"])
    return out


def analytics_num(value: Any, digits: int = None) -> Any:
    try:
        num = float(value)
    except Exception:
        return None
    if not math.isfinite(num):
        return None
    if digits is not None:
        num = round(num, digits)
    return num


def normalize_analytics_summary(payload: Dict[str, Any]) -> Dict[str, Any]:
    summary = payload.get("summary", {}) if isinstance(payload.get("summary"), dict) else {}
    return {
        "total_attempts": int(analytics_num(summary.get("total_attempts"), 0) or 0),
        "total_accuracy": max(0, min(100, int(analytics_num(summary.get("total_accuracy"), 0) or 0))),
        "avg_buzz_seconds": analytics_num(summary.get("avg_buzz_seconds"), 2),
        "sessions": int(analytics_num(summary.get("sessions"), 0) or 0),
        "active_days": int(analytics_num(summary.get("active_days"), 0) or 0),
        "fastest_buzz_seconds": analytics_num(summary.get("fastest_buzz_seconds"), 2),
        "accuracy_delta_7d": analytics_num(summary.get("accuracy_delta_7d"), 1),
        "buzz_delta_7d": analytics_num(summary.get("buzz_delta_7d"), 2),
    }


def normalize_analytics_area(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    name = str(raw.get("name") or raw.get("title") or "").strip()
    if not name:
        return {}
    dim = str(raw.get("dim") or raw.get("dimension") or "Focus").strip() or "Focus"
    attempts = int(analytics_num(raw.get("attempts"), 0) or 0)
    correct = int(analytics_num(raw.get("correct"), 0) or 0)
    accuracy = int(analytics_num(raw.get("accuracy"), 0) or 0)
    accuracy = max(0, min(100, accuracy))
    return {
        "name": name,
        "dim": dim,
        "attempts": attempts,
        "correct": correct,
        "accuracy": accuracy,
        "avg_buzz": analytics_num(raw.get("avg_buzz"), 2),
    }


def collect_analytics_areas(payload: Dict[str, Any], key: str) -> List[Dict[str, Any]]:
    raw = payload.get(key, [])
    if not isinstance(raw, list):
        return []
    out = []
    for item in raw:
        area = normalize_analytics_area(item)
        if area:
            out.append(area)
    return out


def dedupe_analytics_areas(areas: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out = []
    seen = set()
    for area in areas or []:
        dim = str(area.get("dim") or "Focus").strip() or "Focus"
        name = str(area.get("name") or "").strip()
        if not name:
            continue
        key = f"{dim}|{name}"
        if key in seen:
            continue
        seen.add(key)
        out.append(dict(area, dim=dim, name=name))
    return out


def analytics_priority(area: Dict[str, Any]) -> str:
    accuracy = int(area.get("accuracy") or 0)
    attempts = int(area.get("attempts") or 0)
    if accuracy < 50 or attempts >= 10:
        return "high"
    if accuracy < 70:
        return "medium"
    return "low"


def analytics_action(area: Dict[str, Any]) -> str:
    dim = str(area.get("dim") or "").strip().lower()
    name = str(area.get("name") or "this area").strip()
    if dim == "era":
        return f"Run two short drills in {name} and write down three timeline anchors before buzzing."
    if dim == "region":
        return f"Practice {name} in mixed-region sets and wait for one uniquely regional clue before buzzing in."
    return f"Build one short focused set on {name} and slow your buzz until the disambiguating clue appears."


def fallback_analytics_insights(payload: Dict[str, Any]) -> Dict[str, Any]:
    window_days = int(analytics_num(payload.get("window_days"), 0) or 30)
    summary = normalize_analytics_summary(payload)
    blind_spots = collect_analytics_areas(payload, "blind_spots")
    weak_eras = collect_analytics_areas(payload, "weak_eras")
    weak_regions = collect_analytics_areas(payload, "weak_regions")
    strengths = collect_analytics_areas(payload, "strengths")

    weak_candidates = dedupe_analytics_areas(blind_spots + weak_eras + weak_regions)[:3]
    weak_areas = []
    for area in weak_candidates:
        weak_areas.append({
            "title": f"{area['dim']}: {area['name']}",
            "dimension": area["dim"],
            "why": (
                "You are missing too many questions in this slice for it to stay in mixed practice."
                if area["accuracy"] < 55 else
                "This segment is trailing the rest of your chart and is likely dragging overall accuracy down."
            ),
            "evidence": (
                f"{area['accuracy']}% accuracy over {area['attempts']} questions"
                + (f" with a {area['avg_buzz']:.2f}s average buzz." if area.get("avg_buzz") else ".")
            ),
            "action": analytics_action(area),
            "priority": analytics_priority(area),
        })

    wins = [
        f"{area['dim']}: {area['name']} is holding at {area['accuracy']}% across {area['attempts']} questions."
        for area in strengths[:2]
    ]

    next_steps = []
    if weak_areas:
        next_steps.extend([area["action"] for area in weak_areas[:2]])
    if summary["active_days"] < 5:
        next_steps.append("Add three shorter practice days this week so weak-area review is repeated instead of crammed.")
    if summary["accuracy_delta_7d"] is not None and summary["accuracy_delta_7d"] < 0:
        next_steps.append("Pause mixed drilling for one session and rebuild accuracy with targeted review before speeding up again.")
    if not next_steps:
        next_steps.append("Keep one mixed drill and one targeted weak-area drill in the same week to stabilize gains.")

    headline = (
        f"{weak_areas[0]['title']} is the clearest weak area to improve next."
        if weak_areas else
        "Your analytics are starting to show a few workable study patterns."
    )
    overview = (
        f"Over the last {window_days} days you answered {summary['total_attempts']} questions at "
        f"{summary['total_accuracy']}% accuracy across {summary['sessions']} sessions and "
        f"{summary['active_days']} active days."
    )
    attempts = summary["total_attempts"]
    confidence = "high" if attempts >= 40 else ("medium" if attempts >= 15 else "low")
    return {
        "headline": headline,
        "overview": overview,
        "weak_areas": weak_areas,
        "wins": wins,
        "next_steps": next_steps[:4],
        "confidence": confidence,
    }


def normalize_analytics_insights(raw: Any, payload: Dict[str, Any]) -> Dict[str, Any]:
    fallback = fallback_analytics_insights(payload)
    obj = raw if isinstance(raw, dict) else {}
    weak_areas = []
    raw_weak = obj.get("weak_areas", [])
    if isinstance(raw_weak, list):
        for idx, item in enumerate(raw_weak[:3]):
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or item.get("name") or "").strip()
            if not title:
                continue
            fb = fallback["weak_areas"][idx] if idx < len(fallback["weak_areas"]) else {
                "why": "This slice is underperforming compared with the rest of your recent practice.",
                "evidence": "Recent drill results show this area needs more attention.",
                "action": "Run one short focused drill on this area before returning to mixed practice.",
                "priority": "medium",
            }
            priority = str(item.get("priority") or "").strip().lower()
            if priority not in ("high", "medium", "low"):
                priority = fb["priority"]
            weak_areas.append({
                "title": title,
                "dimension": str(item.get("dimension") or item.get("dim") or "Focus").strip() or "Focus",
                "why": str(item.get("why") or item.get("diagnosis") or "").strip() or fb["why"],
                "evidence": str(item.get("evidence") or "").strip() or fb["evidence"],
                "action": str(item.get("action") or item.get("recommendation") or "").strip() or fb["action"],
                "priority": priority,
            })

    wins = []
    if isinstance(obj.get("wins"), list):
        wins = [str(x).strip() for x in obj.get("wins", []) if str(x).strip()][:3]

    next_steps = []
    if isinstance(obj.get("next_steps"), list):
        next_steps = [str(x).strip() for x in obj.get("next_steps", []) if str(x).strip()][:4]

    confidence = str(obj.get("confidence") or "").strip().lower()
    if confidence not in ("high", "medium", "low"):
        confidence = fallback["confidence"]

    return {
        "headline": str(obj.get("headline") or "").strip() or fallback["headline"],
        "overview": str(obj.get("overview") or "").strip() or fallback["overview"],
        "weak_areas": weak_areas or fallback["weak_areas"],
        "wins": wins or fallback["wins"],
        "next_steps": next_steps or fallback["next_steps"],
        "confidence": confidence,
    }


def analytics_insights_with_deepseek(payload: Dict[str, Any]) -> Dict[str, Any]:
    fallback = fallback_analytics_insights(payload)
    if not DEEPSEEK_API_KEY:
        return {"source": "fallback", "insights": fallback}

    try:
        system = (
            "You are an IHBB analytics coach. You are given only aggregated 30-day performance data.\n"
            "Identify the student's weakest eras and regions, explain why they matter, and propose specific next steps.\n"
            "Do not invent data that is not present. Keep the advice concise and practical.\n"
            "Return strict JSON only with this shape:\n"
            "{\"headline\":\"string\","
            "\"overview\":\"string\","
            "\"weak_areas\":[{\"title\":\"string\",\"dimension\":\"string\",\"why\":\"string\",\"evidence\":\"string\",\"action\":\"string\",\"priority\":\"high|medium|low\"}],"
            "\"wins\":[\"string\"],"
            "\"next_steps\":[\"string\"],"
            "\"confidence\":\"high|medium|low\"}"
        )
        user = {
            "window_days": int(analytics_num(payload.get("window_days"), 0) or 30),
            "summary": normalize_analytics_summary(payload),
            "blind_spots": collect_analytics_areas(payload, "blind_spots"),
            "weak_eras": collect_analytics_areas(payload, "weak_eras"),
            "weak_regions": collect_analytics_areas(payload, "weak_regions"),
            "strengths": collect_analytics_areas(payload, "strengths"),
        }
        obj = call_deepseek([
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
        ], max_tokens=720)
        has_deepseek_insights = isinstance(obj, dict) and any([
            string_value(obj.get("headline")),
            string_value(obj.get("overview")),
            isinstance(obj.get("weak_areas"), list) and len(obj.get("weak_areas")) > 0,
            isinstance(obj.get("wins"), list) and len(obj.get("wins")) > 0,
            isinstance(obj.get("next_steps"), list) and len(obj.get("next_steps")) > 0,
        ])
        if not has_deepseek_insights:
            return {"source": "fallback", "insights": fallback}
        return {"source": "deepseek", "insights": normalize_analytics_insights(obj, payload)}
    except requests.exceptions.Timeout as e:
        log.error("DeepSeek analytics timeout: %s", e)
    except requests.exceptions.ConnectionError as e:
        log.error("DeepSeek analytics connection error: %s", e)
    except requests.exceptions.HTTPError as e:
        log.error("DeepSeek analytics HTTP error: %s, response: %s", e, getattr(e.response, "text", ""))
    except Exception as e:
        log.exception("DeepSeek analytics unexpected error: %s", e)

    return {"source": "fallback", "insights": fallback}


COACH_CHAT_ALLOWED_ACTIONS = {
    "practice_due_now",
    "review_last_misses",
    "open_ai_notebook",
    "apply_top_focus",
    "generate_focus_drill",
    "start_current_session",
    "open_setup",
    "open_review",
    "open_library",
    "open_analytics",
}

COACH_CHAT_ALLOWED_MODES = {"auto", "coach", "knowledge"}
COACH_CHAT_RESPONSE_DETAILS = {"compact", "detailed"}
COACH_CHAT_INTENT_TERMS = (
    "wrong bank", "srs", "notebook", "ai notebook", "lesson", "coach",
    "practice", "train", "drill", "session", "review", "setup", "focus",
    "due card", "due now", "assignment",
)
COACH_CHAT_COACH_PLANNING_TERMS = (
    "what should i study", "what should i practice", "what should i review",
    "what should i work on", "what should i focus on", "what should i do next",
    "what do i do next", "what next", "next step", "next steps", "next move",
    "what do you recommend", "what would you recommend", "recommend me",
    "recommend i", "recommend something", "where should i start",
    "help me decide", "what should i learn", "what should i train",
)
COACH_CHAT_STUDY_VERBS = (
    "study", "studying", "practice", "review", "work on", "focus on",
    "train", "drill", "learn", "improve", "prepare",
)
COACH_CHAT_KNOWLEDGE_TERMS = (
    "who ", "what ", "when ", "where ", "why ", "how ", "explain", "define",
    "describe", "summarize", "summary", "timeline", "compare", "contrast",
    "significance", "importance", "overview", "background", "concept",
    "cause", "causes", "effect", "effects", "turning point",
)


def safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return default


def normalize_coach_chat_mode(value: Any, default: str = "auto") -> str:
    mode = string_value(value).lower()
    return mode if mode in COACH_CHAT_ALLOWED_MODES else default


def normalize_coach_chat_response_detail(value: Any) -> str:
    detail = string_value(value).lower()
    return detail if detail in COACH_CHAT_RESPONSE_DETAILS else "detailed"


def compact_coach_chat_text(value: Any, max_words: int = 46) -> str:
    text = string_value(value)
    words = text.split()
    return text if len(words) <= max_words else " ".join(words[:max_words]) + "..."


def apply_coach_chat_response_detail(reply: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    detail = normalize_coach_chat_response_detail(
        payload.get("response_detail")
        or payload.get("assistant_response_detail")
        or payload.get("assistant_response_style")
    )
    if detail != "compact" or not isinstance(reply, dict):
        return reply
    compact_reply = dict(reply)
    compact_reply["message"] = compact_coach_chat_text(compact_reply.get("message"), 44)
    compact_reply["highlights"] = list(compact_reply.get("highlights") or [])[:2]
    compact_reply["links"] = list(compact_reply.get("links") or [])[:2]
    compact_reply["follow_ups"] = list(compact_reply.get("follow_ups") or [])[:2]
    compact_reply["sections"] = [
        {**section, "body": compact_coach_chat_text(section.get("body"), 46)}
        for section in list(compact_reply.get("sections") or [])[:2]
        if isinstance(section, dict)
    ]
    compact_reply["quick_actions"] = [
        {**action, "reason": compact_coach_chat_text(action.get("reason"), 18)}
        for action in list(compact_reply.get("quick_actions") or [])[:2]
        if isinstance(action, dict)
    ]
    return compact_reply


def coach_chat_looks_like_coach_planning_intent(message: str) -> bool:
    if not message:
        return False
    if any(term in message for term in COACH_CHAT_COACH_PLANNING_TERMS):
        return True
    if "recommend" in message and any(term in message for term in COACH_CHAT_STUDY_VERBS):
        return True
    return False


def coach_chat_looks_like_coach_intent(message: str) -> bool:
    return coach_chat_looks_like_coach_planning_intent(message) or any(term in message for term in COACH_CHAT_INTENT_TERMS)


def coach_chat_looks_like_knowledge_intent(message: str) -> bool:
    if coach_chat_looks_like_coach_planning_intent(message):
        return False
    return any(term in message for term in COACH_CHAT_KNOWLEDGE_TERMS)


def coach_chat_topic_link(topic: str) -> str:
    clean = string_value(topic).rstrip("?.!").strip()
    return wiki_link_for_answer(clean) if clean else ""


def normalize_coach_chat_focus(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    priority = string_value(raw.get("priority")).lower()
    if priority not in ("high", "medium", "low"):
        priority = "medium"
    return {
        "key": string_value(raw.get("key")),
        "title": string_value(raw.get("title")),
        "region": string_value(raw.get("region")),
        "era": string_value(raw.get("era")),
        "topic": string_value(raw.get("topic")),
        "reason": string_value(raw.get("reason")),
        "action": string_value(raw.get("action")),
        "priority": priority,
    }


def normalize_coach_chat_context(payload: Dict[str, Any]) -> Dict[str, Any]:
    raw = payload.get("study_context") if isinstance(payload.get("study_context"), dict) else {}
    wrong = raw.get("wrong_bank") if isinstance(raw.get("wrong_bank"), dict) else {}
    notebook = raw.get("coach_notebook") if isinstance(raw.get("coach_notebook"), dict) else {}
    session_history = raw.get("session_history") if isinstance(raw.get("session_history"), dict) else {}
    last_session = session_history.get("last_session") if isinstance(session_history.get("last_session"), dict) else {}
    recent_incorrect = raw.get("recent_incorrect") if isinstance(raw.get("recent_incorrect"), dict) else {}
    setup = raw.get("setup") if isinstance(raw.get("setup"), dict) else {}
    active_set = raw.get("active_set") if isinstance(raw.get("active_set"), dict) else {}
    analytics = raw.get("analytics") if isinstance(raw.get("analytics"), dict) else {}
    blind_spots = []
    raw_blind_spots = analytics.get("blind_spots") if isinstance(analytics.get("blind_spots"), list) else []
    for spot in raw_blind_spots:
        if not isinstance(spot, dict):
            continue
        priority = string_value(spot.get("priority")).lower()
        if priority not in ("high", "medium", "low"):
            priority = "medium"
        title = string_value(spot.get("title"))
        if title:
            blind_spots.append({"title": title, "priority": priority})
    top_focuses = [normalize_coach_chat_focus(x) for x in (notebook.get("top_focuses") if isinstance(notebook.get("top_focuses"), list) else [])]
    top_focuses = [x for x in top_focuses if x.get("key") or x.get("title")]
    recent_focus = normalize_coach_chat_focus(recent_incorrect)
    practice_recommendations = []
    raw_recommendations = raw.get("practice_recommendations") if isinstance(raw.get("practice_recommendations"), list) else []
    for rec in raw_recommendations:
        if not isinstance(rec, dict):
            continue
        title = string_value(rec.get("title"))
        reason = string_value(rec.get("reason"))
        if not title or not reason:
            continue
        priority = string_value(rec.get("priority")).lower()
        if priority not in ("high", "medium", "low"):
            priority = "medium"
        action = rec.get("action") if isinstance(rec.get("action"), dict) else {}
        action_id = string_value(action.get("id"))
        if action_id not in COACH_CHAT_ALLOWED_ACTIONS:
            action_id = ""
        practice_recommendations.append({
            "id": string_value(rec.get("id")) or title,
            "title": title,
            "priority": priority,
            "reason": reason,
            "evidence": string_value(rec.get("evidence")),
            "action_label": string_value(rec.get("action_label")),
            "action": {
                "id": action_id,
                "label": string_value(action.get("label")),
                "focus_key": string_value(action.get("focus_key")),
                "query": string_value(action.get("query")),
            } if action_id else {},
        })
    return {
        "current_view": string_value(raw.get("current_view")),
        "practice_recommendations": practice_recommendations[:4],
        "wrong_bank": {
            "due_now": max(0, safe_int(wrong.get("due_now"), 0)),
            "total": max(0, safe_int(wrong.get("total"), 0)),
        },
        "coach_notebook": {
            "open_lessons": max(0, safe_int(notebook.get("open_lessons"), 0)),
            "total": max(0, safe_int(notebook.get("total"), 0)),
            "top_focuses": top_focuses[:4],
        },
        "session_history": {
            "total_sessions": max(0, safe_int(session_history.get("total_sessions"), 0)),
            "recent_accuracy": max(0, min(100, safe_int(session_history.get("recent_accuracy"), 0))),
            "days_since_last_session": max(0, safe_int(session_history.get("days_since_last_session"), 0)),
            "last_session": {
                "accuracy": max(0, min(100, safe_int(last_session.get("accuracy"), 0))),
                "total": max(0, safe_int(last_session.get("total"), 0)),
                "correct": max(0, safe_int(last_session.get("correct"), 0)),
                "duration_seconds": max(0, safe_int(last_session.get("duration_seconds"), 0)),
                "timestamp": safe_int(last_session.get("timestamp"), 0),
            } if last_session else {},
        },
        "setup": {
            "mode": string_value(setup.get("mode")),
            "length": string_value(setup.get("length")),
            "filters": string_value(setup.get("filters")),
        },
        "active_set": {
            "name": string_value(active_set.get("name")),
            "item_count": max(0, safe_int(active_set.get("item_count"), 0)),
        },
        "recent_incorrect": recent_focus,
        "analytics": {
            "total_attempts": max(0, safe_int(analytics.get("total_attempts"), 0)),
            "total_accuracy": max(0, min(100, safe_int(analytics.get("total_accuracy"), 0))),
            "blind_spots": blind_spots[:3],
        },
    }


def coach_chat_focus_title(focus: Dict[str, Any]) -> str:
    if not isinstance(focus, dict):
        return ""
    return string_value(focus.get("title")) or " • ".join(part for part in [
        string_value(focus.get("region")),
        string_value(focus.get("era")),
        string_value(focus.get("topic")),
    ] if part) or "your top focus"


def resolve_coach_chat_mode(payload: Dict[str, Any], context: Optional[Dict[str, Any]] = None) -> str:
    context = context or normalize_coach_chat_context(payload)
    requested = normalize_coach_chat_mode(payload.get("assistant_mode"), "auto")
    if requested in ("coach", "knowledge"):
        return requested
    message = normalize(string_value(payload.get("message")))
    if not message:
        return "coach"
    if coach_chat_looks_like_coach_intent(message):
        return "coach"
    if coach_chat_looks_like_knowledge_intent(message):
        return "knowledge"
    if not context.get("session_history", {}).get("total_sessions") and not context.get("coach_notebook", {}).get("total"):
        return "knowledge"
    return "coach"


def extract_coach_chat_topic(payload: Dict[str, Any], context: Optional[Dict[str, Any]] = None, resolved_mode: Optional[str] = None) -> str:
    direct = string_value(payload.get("topic"))
    if direct:
        return direct[:120]
    context = context or normalize_coach_chat_context(payload)
    resolved_mode = resolved_mode or resolve_coach_chat_mode(payload, context)
    message = string_value(payload.get("message"))
    normalized = normalize(message)
    recent_title = coach_chat_focus_title(context.get("recent_incorrect", {}))
    top_title = coach_chat_focus_title((context.get("coach_notebook", {}).get("top_focuses") or [{}])[0])
    if not message:
        return (recent_title or top_title) if resolved_mode == "knowledge" else recent_title
    if coach_chat_looks_like_coach_planning_intent(normalized):
        return recent_title or top_title
    if resolved_mode != "knowledge" and coach_chat_looks_like_coach_intent(normalized):
        return recent_title or top_title

    topic = re.sub(
        r"^[^a-zA-Z0-9]*(who|what|when|where|why|how)\s+(is|was|were|are|did|do|does)\s+",
        "",
        message,
        flags=re.IGNORECASE,
    )
    topic = re.sub(
        r"^(explain|define|describe|outline|summarize|compare|contrast|tell me about|give me (a )?timeline of|what is the significance of|what was the significance of|what caused|what were the causes of|what happened in)\s+",
        "",
        topic,
        flags=re.IGNORECASE,
    ).rstrip("?.!").strip()
    if not topic:
        topic = message.rstrip("?.!").strip()
    if len(topic) > 120:
        topic = topic[:117].rstrip() + "..."
    if not topic or coach_chat_looks_like_coach_intent(normalize(topic)):
        return recent_title or top_title
    return topic


def coach_chat_action(action_id: str, label: str, reason: str, focus_key: str = "", query: str = "") -> Dict[str, Any]:
    out = {
        "id": action_id,
        "label": label,
        "reason": reason,
    }
    focus_key = string_value(focus_key)
    query = string_value(query)
    if focus_key:
        out["focus_key"] = focus_key
    if query:
        out["query"] = query
    return out


def dedupe_coach_chat_actions(actions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out = []
    seen = set()
    for action in actions or []:
        if not isinstance(action, dict):
            continue
        action_id = string_value(action.get("id"))
        if action_id not in COACH_CHAT_ALLOWED_ACTIONS:
            continue
        focus_key = string_value(action.get("focus_key"))
        query = string_value(action.get("query"))
        key = f"{action_id}|{focus_key}|{query}"
        if key in seen:
            continue
        seen.add(key)
        out.append(coach_chat_action(
            action_id,
            string_value(action.get("label")) or string_value(action.get("title")) or action_id.replace("_", " ").title(),
            string_value(action.get("reason")) or "Recommended from your current study context.",
            focus_key,
            query,
        ))
    return out[:3]


def normalize_coach_chat_highlights(raw: Any) -> List[str]:
    if not isinstance(raw, list):
        return []
    return [string_value(item) for item in raw if string_value(item)][:4]


def normalize_coach_chat_sections(raw: Any) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    if not isinstance(raw, list):
        return out
    for item in raw[:4]:
        if not isinstance(item, dict):
            continue
        heading = string_value(item.get("heading") or item.get("title"))
        body = string_value(item.get("body") or item.get("text") or item.get("content"))
        if not heading or not body:
            continue
        out.append({"heading": heading, "body": body})
    return out


def normalize_coach_chat_links(raw: Any) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    if not isinstance(raw, list):
        return out
    for item in raw[:4]:
        if not isinstance(item, dict):
            continue
        label = string_value(item.get("label") or item.get("title"))
        url = string_value(item.get("url"))
        if not label or not url.lower().startswith("https://"):
            continue
        out.append({
            "label": label,
            "url": url,
            "kind": string_value(item.get("kind") or item.get("type")) or "reference",
        })
    return out


def normalize_coach_chat_followups(raw: Any) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    if not isinstance(raw, list):
        return out
    for item in raw[:4]:
        if not isinstance(item, dict):
            continue
        label = string_value(item.get("label") or item.get("title"))
        prompt = string_value(item.get("prompt") or item.get("message"))
        if not label or not prompt:
            continue
        out.append({"label": label, "prompt": prompt})
    return out


def fallback_coach_chat(payload: Dict[str, Any]) -> Dict[str, Any]:
    context = normalize_coach_chat_context(payload)
    user_message = normalize(string_value(payload.get("message")))
    resolved_mode = resolve_coach_chat_mode(payload, context)
    wrong_due = context["wrong_bank"]["due_now"]
    wrong_total = context["wrong_bank"]["total"]
    notebook_open = context["coach_notebook"]["open_lessons"]
    top_focuses = context["coach_notebook"]["top_focuses"]
    top_focus = top_focuses[0] if top_focuses else {}
    top_recommendation = (context.get("practice_recommendations") or [{}])[0] if context.get("practice_recommendations") else {}
    recent_incorrect = context["recent_incorrect"] if isinstance(context.get("recent_incorrect"), dict) else {}
    recent_accuracy = context["session_history"]["recent_accuracy"]
    total_sessions = context["session_history"]["total_sessions"]
    last_days = context["session_history"]["days_since_last_session"]
    focus_title = coach_chat_focus_title(top_focus)
    focus_key = string_value(top_focus.get("key"))
    recent_focus_title = coach_chat_focus_title(recent_incorrect)
    recent_focus_key = string_value(recent_incorrect.get("key"))
    library_topic = recent_focus_title or focus_title
    highlights: List[str] = []
    actions: List[Dict[str, Any]] = []
    sections: List[Dict[str, str]] = []
    follow_ups: List[Dict[str, str]] = []

    if resolved_mode == "knowledge":
        topic = extract_coach_chat_topic(payload, context, "knowledge")
        wiki = coach_chat_topic_link(topic)
        if topic:
            actions.append(coach_chat_action("open_library", f"Search {topic}", "Open the question library and search this topic.", query=topic))
        if focus_key and len(actions) < 3:
            actions.append(coach_chat_action("apply_top_focus", f"Apply {focus_title}", "Turn your top notebook focus into a targeted practice block.", focus_key))
        reply = {
            "source": "fallback",
            "mode": "knowledge",
            "title": f"Study brief: {topic}" if topic else "Study brief",
            "topic": topic,
            "message": (
                f"This looks like a knowledge question about {topic}. DeepSeek did not return a usable knowledge response for this request, so I am showing the built-in study fallback instead. "
                "I can still structure the topic, point you to the right reference, and suggest the best follow-up questions."
                if topic else
                "This looks like a knowledge question. DeepSeek did not return a usable knowledge response for this request, so I am showing the built-in study fallback instead. "
                "I can still frame the topic and point you to the best follow-up prompts."
            ),
            "highlights": [x for x in [
                "Knowledge mode",
                "Wikipedia reference ready" if topic else "Reference lookup ready",
                f"Top focus: {focus_title}" if focus_title else "Use follow-up prompts for depth",
            ] if x][:4],
            "sections": [
                {
                    "heading": "What to lock in first",
                    "body": (
                        f"Start with the definition, timeframe, main actors, and why {topic} matters in the broader historical story."
                        if topic else
                        "Start with the definition, timeframe, main actors, and why the topic matters in the broader historical story."
                    ),
                },
                {
                    "heading": "What IHBB usually rewards",
                    "body": "Be ready to explain causes, turning points, significance, comparisons, and the larger regional or chronological pattern around the concept.",
                },
                {
                    "heading": "Best follow-up prompts",
                    "body": "Ask for a timeline, significance, comparison, common confusions, or likely clue patterns if you want a stronger study brief.",
                },
            ],
            "links": ([{"label": f"Wikipedia: {topic}", "url": wiki, "kind": "wikipedia"}] if wiki else []),
            "follow_ups": [
                {"label": "Give me a timeline", "prompt": f"Give me a clear timeline of {topic}." if topic else "Give me a clear timeline of this topic."},
                {"label": "Why it matters", "prompt": f"Why is {topic} historically significant?" if topic else "Why is this topic historically significant?"},
                {"label": "Common confusions", "prompt": f"What are the most common confusions or mix-ups around {topic}?" if topic else "What are the most common confusions around this topic?"},
            ],
            "quick_actions": dedupe_coach_chat_actions(actions),
        }
        return apply_coach_chat_response_detail(reply, payload)

    if wrong_due > 0:
        highlights.append(f"{wrong_due} due in Mistake Notebook")
    if notebook_open > 0:
        highlights.append(f"{notebook_open} notebook lesson{'s' if notebook_open != 1 else ''} open")
    if context["session_history"]["recent_accuracy"] > 0:
        highlights.append(f"Recent accuracy {context['session_history']['recent_accuracy']}%")
    if context["setup"]["mode"]:
        highlights.append(context["setup"]["mode"])

    if "wrong bank" in user_message or "srs" in user_message or "due mistake" in user_message or "mistake notebook card" in user_message:
        title = "Clear the due review loop first" if wrong_due > 0 else "The Mistake Notebook is not the blocker right now"
        if wrong_due > 0:
            message = (
                f"Mistake Notebook review is the right tool when you want spaced repetition on misses instead of fresh coverage. "
                f"You currently have {wrong_due} due card{'s' if wrong_due != 1 else ''} out of {wrong_total} tracked."
            )
            actions.append(coach_chat_action("practice_due_now", f"Practice {wrong_due} due card{'s' if wrong_due != 1 else ''}", "Start the due SRS queue immediately."))
            if focus_key:
                actions.append(coach_chat_action("generate_focus_drill", f"Generate {focus_title}", "Follow due review with a short fresh drill in the same lane.", focus_key))
            sections = [
                {"heading": "Why this tool fits", "body": "Mistake Notebook review is for repetition on misses you have already created, not for brand-new coverage."},
                {"heading": "Best next move", "body": f"Clear the {wrong_due} due card{'s' if wrong_due != 1 else ''} first, then decide whether you still need a fresh focused drill."},
                {"heading": "Do this after review", "body": f"If {focus_title} still feels shaky, generate a short corrective set before returning to mixed practice." if focus_key else "If something still feels shaky after review, switch to a short focused drill before returning to mixed practice."},
            ]
        else:
            message = "Mistake Notebook review works best after you build up misses in regular drills. Right now nothing is due, so a fresh targeted session is the better move."
            if focus_key:
                actions.append(coach_chat_action("generate_focus_drill", f"Generate {focus_title}", "Create fresh questions around the recurring blind spot.", focus_key))
            actions.append(coach_chat_action("open_review", "Open Review", "Check your mistake notebook status and recent session debrief."))
            sections = [
                {"heading": "Why not the Mistake Notebook", "body": "There is nothing due right now, so SRS will not give you enough reps to move the needle."},
                {"heading": "Better option", "body": f"Use {focus_title} for a short targeted block." if focus_key else "Use a short targeted or mixed block to create new evidence."},
                {"heading": "When to return", "body": "Come back to the Mistake Notebook after you create a few new misses and the queue starts to mature."},
            ]
        follow_ups = [
            {"label": "When should I use the Mistake Notebook?", "prompt": "When is due mistake review better than a fresh drill?"},
            {"label": "What after review?", "prompt": "After I finish my due mistake cards, what should I do next?"},
            {"label": "Build a corrective block", "prompt": "Turn my current weak spot into a short corrective practice block."},
        ]
    elif "notebook" in user_message or "ai notebook" in user_message or "lesson" in user_message or "coach" in user_message:
        title = f"Notebook plan for {focus_title}" if focus_key else "Use AI Notebook for explanation, not repetition"
        message = (
            "AI Notebook is best when you need explanation and pattern review, not repetition of the exact same misses. "
            f"You have {notebook_open} open lesson{'s' if notebook_open != 1 else ''}"
            + (f", and {focus_title} is the clearest recurring lane." if focus_key else ".")
        )
        actions.append(coach_chat_action("open_ai_notebook", "Open AI Notebook", "Review saved DeepSeek lessons and mastery state."))
        if focus_key:
            actions.append(coach_chat_action("apply_top_focus", f"Apply {focus_title}", "Load that focus into the practice builder.", focus_key))
            actions.append(coach_chat_action("generate_focus_drill", f"Generate {focus_title}", "Turn that notebook pattern into a fresh drill.", focus_key))
        sections = [
            {"heading": "What Notebook is for", "body": "Use it to understand why you missed something, spot recurring patterns, and collect the right mental model."},
            {"heading": "Best next move", "body": f"Review the lesson for {focus_title}, then either apply that focus to setup or generate a short drill from it." if focus_key else "Open the lesson, review the explanation once, and then test yourself in practice."},
            {"heading": "What not to do", "body": "Do not sit in explanation mode for too long. Use it to clarify, then go back into active recall quickly."},
        ]
        follow_ups = [
            {"label": "Turn a lesson into practice", "prompt": f"How should I turn {focus_title} from AI Notebook into actual practice?" if focus_key else "How should I turn an AI Notebook lesson into actual practice?"},
            {"label": "Notebook or Mistake Notebook?", "prompt": "When is AI Notebook better than Mistake Notebook review?"},
            {"label": "Best focus next", "prompt": "Which notebook focus should I train next?"},
        ]
    elif top_recommendation and "recommend" in user_message:
        title = string_value(top_recommendation.get("title")) or "Use the top practice recommendation"
        message = (
            string_value(top_recommendation.get("reason"))
            + (" " + string_value(top_recommendation.get("evidence")) if string_value(top_recommendation.get("evidence")) else "")
        ).strip()
        if not message:
            message = "This is the strongest next step from the current dashboard, saved lessons, mistake cards, and session context."
        rec_action = top_recommendation.get("action") if isinstance(top_recommendation.get("action"), dict) else {}
        rec_action_id = string_value(rec_action.get("id"))
        if rec_action_id:
            actions.append(coach_chat_action(
                rec_action_id,
                string_value(rec_action.get("label")) or string_value(top_recommendation.get("action_label")) or "Use recommendation",
                string_value(top_recommendation.get("reason")) or "Recommended from your current study context.",
                string_value(rec_action.get("focus_key")),
                string_value(rec_action.get("query")),
            ))
        if focus_key:
            actions.append(coach_chat_action("generate_focus_drill", f"Generate {focus_title}", "Create fresh questions in the same lane.", focus_key))
        sections = [
            {"heading": "Why this recommendation", "body": string_value(top_recommendation.get("reason")) or "It is the strongest signal from the current study context."},
            {"heading": "Evidence", "body": string_value(top_recommendation.get("evidence")) or "The assistant weighed your mistake notebook, analytics, and session history."},
            {"heading": "Best next move", "body": string_value(top_recommendation.get("action_label")) or "Use the suggested action, then review the result after your next session."},
        ]
        follow_ups = [
            {"label": "Make this concrete", "prompt": f"Turn {title} into a short practice plan I can follow now."},
            {"label": "Compare options", "prompt": "Compare my top recommendation with due Mistake Notebook cards, AI Notebook, and a mixed drill."},
            {"label": "Why this first?", "prompt": f"Why should I do {title} before other practice options?"},
        ]
    elif recent_focus_key:
        title = f"Recover from {recent_focus_title}"
        message = (
            f"You just hit a miss tied to {recent_focus_title}. Do not jump straight back to mixed drilling. "
            "Review the notebook explanation once, then run a short focused set before returning to broader practice."
        )
        actions.append(coach_chat_action("open_ai_notebook", "Open the lesson", "Review the saved DeepSeek explanation for this miss."))
        actions.append(coach_chat_action("generate_focus_drill", f"Generate {recent_focus_title}", "Build a short corrective drill from the same lane.", recent_focus_key))
        actions.append(coach_chat_action("review_last_misses", "Review recent misses", "Revisit the review queue before resuming mixed practice."))
        sections = [
            {"heading": "Why this matters", "body": "A fresh miss is the highest-signal evidence you have. Fixing it immediately usually pays off faster than adding more random volume."},
            {"heading": "Best sequence", "body": "Review the explanation, run a short corrective drill, then return to mixed practice once the mistake is no longer repeating."},
            {"heading": "What to watch for", "body": string_value(recent_incorrect.get("reason")) or "Pay attention to whether this miss came from chronology, identification, or confusing similar concepts."},
        ]
        follow_ups = [
            {"label": "Why did I miss it?", "prompt": f"Why did I miss {recent_focus_title}, and what pattern should I fix?"},
            {"label": "Corrective drill", "prompt": f"Build me a corrective practice plan for {recent_focus_title}."},
            {"label": "Explain the concept", "prompt": f"Explain {recent_focus_title} in detail and why it matters in IHBB."},
        ]
    elif wrong_due >= 3:
        title = "Close the due queue before adding new volume"
        message = (
            f"You have {wrong_due} due mistake card{'s' if wrong_due != 1 else ''}. "
            "That is the cleanest next move because it closes the loop on known misses before you add more volume."
        )
        actions.append(coach_chat_action("practice_due_now", f"Practice {wrong_due} due card{'s' if wrong_due != 1 else ''}", "Start the due SRS queue now."))
        if focus_key:
            actions.append(coach_chat_action("generate_focus_drill", f"Generate {focus_title}", "Follow SRS with a short fresh drill in the same lane.", focus_key))
        sections = [
            {"heading": "Why this comes first", "body": "Due SRS cards represent known mistakes that are ready for reinforcement right now."},
            {"heading": "Best next move", "body": f"Clear the {wrong_due} due card{'s' if wrong_due != 1 else ''} before starting another long mixed session."},
            {"heading": "What after that", "body": f"If {focus_title} still looks shaky, run a short focused drill next." if focus_key else "If you still feel shaky after the due queue, add one short focused block."},
        ]
        follow_ups = [
            {"label": "After due cards", "prompt": "After I finish my due mistake cards, what should I practice next?"},
            {"label": "Use my top focus", "prompt": f"How should I train {focus_title} after clearing my due Mistake Notebook cards?" if focus_key else "How should I train my top weak area after clearing my due Mistake Notebook cards?"},
            {"label": "Build a short plan", "prompt": "Build me a 15-minute practice plan from my current state."},
        ]
    elif focus_key and (notebook_open > 0 or recent_accuracy < 70):
        title = f"Make {focus_title} the next targeted block"
        message = (
            f"Your notebook keeps pointing back to {focus_title}. "
            "Use that as the next targeted block, then return to mixed practice after accuracy stabilizes."
        )
        actions.append(coach_chat_action("apply_top_focus", f"Apply {focus_title}", "Load the recurring notebook focus into setup.", focus_key))
        actions.append(coach_chat_action("generate_focus_drill", f"Generate {focus_title}", "Create fresh questions in the same lane.", focus_key))
        actions.append(coach_chat_action("open_ai_notebook", "Open AI Notebook", "Review the supporting explanations first."))
        sections = [
            {"heading": "Why this focus", "body": "It is the strongest repeated signal in your notebook and recent accuracy is still soft enough that focused reps should help."},
            {"heading": "Best next move", "body": "Apply the focus or generate a short drill so your next practice block attacks the right lane directly."},
            {"heading": "Exit condition", "body": "Go back to broader mixed drilling once accuracy stops dipping on this lane."},
        ]
        follow_ups = [
            {"label": "Explain this focus", "prompt": f"Explain {focus_title} in detail and give me the most important background."},
            {"label": "Build the drill", "prompt": f"Turn {focus_title} into the best next targeted drill."},
            {"label": "Why this lane?", "prompt": f"Why does {focus_title} keep showing up as a weak lane for me?"},
        ]
    elif total_sessions <= 0:
        title = "Get one clean baseline session first"
        message = (
            "Start with one normal mixed drill to create enough evidence for better recommendations. "
            "Once you miss a few questions, the Mistake Notebook and AI Notebook become much more valuable."
        )
        actions.append(coach_chat_action("start_current_session", "Start current session", "Begin the drill you have configured now."))
        actions.append(coach_chat_action("open_setup", "Open setup", "Tune region, era, and mode before starting."))
        sections = [
            {"heading": "Why start simple", "body": "The assistant gets much better once it can see what you actually miss and how you perform in a real session."},
            {"heading": "Best next move", "body": "Run one normal mixed drill from your current setup and let the data come in."},
            {"heading": "What the assistant will use later", "body": "Recent misses feed AI Notebook, repeated misses feed the Mistake Notebook, and session history makes later recommendations sharper."},
        ]
        follow_ups = [
            {"label": "Design my first drill", "prompt": "Help me set up the best first practice drill."},
            {"label": "How long should it be?", "prompt": "What is the best session length for my first drill?"},
            {"label": "What after my first run?", "prompt": "After my first session, what should I look at next?"},
        ]
    else:
        freshness = (
            f"Your last session was about {last_days} day{'s' if last_days != 1 else ''} ago. "
            if last_days else
            "You already have recent practice data. "
        )
        title = f"Use {focus_title} as the next smart block" if focus_key else "Keep momentum with one targeted block and one mixed block"
        message = (
            freshness
            + "The best structure is one targeted block for a weak lane and one mixed block to test transfer. "
            + (f"Right now {focus_title} is the clearest place to focus first." if focus_key else "Right now a short mixed drill is enough to keep momentum.")
        )
        if focus_key:
            actions.append(coach_chat_action("apply_top_focus", f"Apply {focus_title}", "Set up a targeted block first.", focus_key))
        actions.append(coach_chat_action("start_current_session", "Start current session", "Run the current practice setup."))
        actions.append(coach_chat_action("open_review", "Open Review", "Check your mistake notebook and session debrief before deciding."))
        sections = [
            {"heading": "Why this structure works", "body": "A targeted block fixes one weak lane while a mixed block checks whether the improvement transfers under wider pressure."},
            {"heading": "Best next move", "body": f"Use {focus_title} first, then finish with a mixed round." if focus_key else "Start a short mixed round and watch what the next weak lane turns out to be."},
            {"heading": "What to inspect after", "body": "Check review data, mistake notebook status, and notebook patterns before choosing the following session."},
        ]
        follow_ups = [
            {"label": "Make this a 20-minute plan", "prompt": "Turn my current study state into a 20-minute practice plan."},
            {"label": "Use the top focus", "prompt": f"How should I use {focus_title} in my next drill?" if focus_key else "How should I use my top focus in the next drill?"},
            {"label": "Explain the weak lane", "prompt": f"Explain {focus_title} in detail so I stop missing it." if focus_key else "Explain my current weak lane in detail."},
        ]

    links: List[Dict[str, str]] = []
    wiki = coach_chat_topic_link(library_topic)
    if wiki:
        links.append({"label": f"Wikipedia: {library_topic}", "url": wiki, "kind": "wikipedia"})
    if library_topic and len(actions) < 3:
        actions.append(coach_chat_action("open_library", f"Search {library_topic}", "Open the question library and search this topic.", query=library_topic))

    return apply_coach_chat_response_detail({
        "source": "fallback",
        "mode": "coach",
        "title": title,
        "topic": library_topic,
        "message": message,
        "highlights": highlights[:4],
        "sections": sections,
        "links": links,
        "follow_ups": follow_ups,
        "quick_actions": dedupe_coach_chat_actions(actions),
    }, payload)


def normalize_coach_chat_response(raw: Any, payload: Dict[str, Any]) -> Dict[str, Any]:
    fallback = fallback_coach_chat(payload)
    obj = raw if isinstance(raw, dict) else {}
    context = normalize_coach_chat_context(payload)
    focus_lookup = {
        focus.get("key"): focus
        for focus in context.get("coach_notebook", {}).get("top_focuses", [])
        if focus.get("key")
    }
    recent_focus = context.get("recent_incorrect", {})
    if recent_focus.get("key"):
        focus_lookup[recent_focus["key"]] = recent_focus

    actions = []
    raw_actions = obj.get("quick_actions", [])
    if isinstance(raw_actions, list):
        for item in raw_actions[:4]:
            if not isinstance(item, dict):
                continue
            action_id = string_value(item.get("id"))
            if action_id not in COACH_CHAT_ALLOWED_ACTIONS:
                continue
            focus_key = string_value(item.get("focus_key"))
            if focus_key and focus_key not in focus_lookup:
                focus_key = ""
            actions.append(coach_chat_action(
                action_id,
                string_value(item.get("label")) or string_value(item.get("title")) or action_id.replace("_", " ").title(),
                string_value(item.get("reason")) or "Recommended from your current study context.",
                focus_key,
                string_value(item.get("query")),
            ))
    raw_title = string_value(obj.get("title"))
    raw_topic = string_value(obj.get("topic"))
    raw_message = string_value(obj.get("message"))
    raw_highlights = normalize_coach_chat_highlights(obj.get("highlights"))
    raw_sections = normalize_coach_chat_sections(obj.get("sections"))
    raw_follow_ups = normalize_coach_chat_followups(obj.get("follow_ups"))
    raw_links = normalize_coach_chat_links(obj.get("links"))
    quick_actions = dedupe_coach_chat_actions(actions)
    has_deepseek_content = bool(
        raw_title or raw_topic or raw_message or raw_highlights or
        raw_sections or raw_links or raw_follow_ups or quick_actions
    )
    if not has_deepseek_content:
        return fallback

    mode = normalize_coach_chat_mode(obj.get("mode"), "knowledge" if fallback.get("mode") == "knowledge" else "coach")
    topic = raw_topic or string_value(fallback.get("topic"))
    title = raw_title or string_value(fallback.get("title"))
    message = raw_message
    highlights = raw_highlights or fallback.get("highlights", [])
    sections = raw_sections or fallback.get("sections", [])
    follow_ups = raw_follow_ups or fallback.get("follow_ups", [])
    links = raw_links
    if not links and topic:
        wiki = coach_chat_topic_link(topic)
        if wiki:
            links = [{"label": f"Wikipedia: {topic}", "url": wiki, "kind": "wikipedia"}]
    if not links:
        links = fallback.get("links", [])
    if not message:
        message = (
            "I put together a structured DeepSeek study brief below."
            if mode == "knowledge"
            else "I mapped your DeepSeek study recommendation below."
        )
    return apply_coach_chat_response_detail({
        "source": "deepseek",
        "mode": mode,
        "title": title,
        "topic": topic,
        "message": message,
        "highlights": highlights,
        "sections": sections,
        "links": links[:4],
        "follow_ups": follow_ups,
        "quick_actions": quick_actions,
    }, payload)


def coach_chat_with_deepseek(payload: Dict[str, Any]) -> Dict[str, Any]:
    fallback = fallback_coach_chat(payload)
    if not deepseek_api_key_ready():
        return attach_provider_status(
            fallback,
            "not_configured",
            "DeepSeek is not configured. Replace the placeholder DEEPSEEK_API_KEY with a valid key.",
        )

    context = normalize_coach_chat_context(payload)
    resolved_mode = resolve_coach_chat_mode(payload, context)
    thinking_enabled = bool(payload.get("thinking_enabled", False))
    user_role = string_value(payload.get("user_role")).lower()
    teacher_context = payload.get("teacher_context") if isinstance(payload.get("teacher_context"), dict) else None
    response_detail = normalize_coach_chat_response_detail(
        payload.get("response_detail")
        or payload.get("assistant_response_detail")
        or payload.get("assistant_response_style")
    )
    conversation = []
    raw_conversation = payload.get("conversation", [])
    if isinstance(raw_conversation, list):
        for item in raw_conversation[-8:]:
            if not isinstance(item, dict):
                continue
            role = string_value(item.get("role")).lower()
            if role not in ("user", "assistant"):
                continue
            content = string_value(item.get("content"))
            if not content:
                continue
            conversation.append({"role": role, "content": content})

    top_focus_keys = [focus.get("key") for focus in context.get("coach_notebook", {}).get("top_focuses", []) if focus.get("key")]
    recent_focus = context.get("recent_incorrect", {})
    if recent_focus.get("key") and recent_focus["key"] not in top_focus_keys:
        top_focus_keys.append(recent_focus["key"])

    detail_instruction = (
        "Compact replies must keep the message to 1 or 2 short sentences, use at most 2 highlights, at most 2 short sections, at most 2 follow-up prompts, and at most 2 quick actions."
        if response_detail == "compact"
        else "Detailed replies may use richer explanation with 2 or 3 sections, useful highlights, follow-up prompts, and quick actions when they help."
    )
    teacher_instruction = (
        "When teacher_context is provided, prioritize class names, assignment drafts, completion, scores, priority classes, lesson prep, and question-bank context over student self-study advice.\n"
        if user_role == "teacher"
        else ""
    )

    system = (
        "You are the DeepSeek personal study assistant inside an IHBB training app.\n"
        "You have two jobs:\n"
        "1) Coach mode: recommend the best next study move using the provided app context and built-in app actions.\n"
        "2) Knowledge mode: answer history and IHBB concept questions in detail, with structured sections and at least one Wikipedia link when a topic is clear.\n"
        "Respect the requested assistant_mode when it is coach or knowledge. If it is auto, choose the best mode.\n"
        "You, not the app, choose quick_actions for DeepSeek replies. The app only validates action ids and focus keys.\n"
        "Available app actions and surfaces:\n"
        "- Mistake Notebook (SRS) practices previously missed questions that are due.\n"
        "- AI Notebook stores DeepSeek lessons from incorrect answers.\n"
        "- Apply Top Focus loads a recurring notebook focus into the practice builder.\n"
        "- Generate Focus Drill creates fresh generated questions for a focus.\n"
        "- Review Last Misses opens review and starts practice on misses.\n"
        "- Start Current Session launches the current practice setup.\n"
        "- Open Setup, Open Review, Open AI Notebook, and Open Library navigate to those surfaces.\n"
        "Do not invent any other controls, tabs, or data.\n"
        "If you are uncertain about a historical fact, say so instead of bluffing.\n"
        "Coach mode should stay practical and tied to the user context.\n"
        "Knowledge mode should be more detailed and structured.\n"
        f"{teacher_instruction}"
        f"Response detail preference: {response_detail}.\n"
        f"{detail_instruction}\n"
        "In coach mode, inspect the whole study_context and choose an agentic sequence of quick_actions that moves the learner through the app: clear due SRS, review misses, inspect notebook lessons, apply or generate a focus drill, adjust setup, start a session, or open review.\n"
        "The study_context may include practice_recommendations: ranked app-generated candidates with title, priority, reason, evidence, and suggested action. Treat these as strong signals, but you may override them when the user request or other context clearly points elsewhere.\n"
        "When the user asks about questions, use the active set, recent misses, notebook focus, and analytics to decide whether to open review, start practice, generate a focus drill, or open the library.\n"
        "Do not default to Open Library, and do not label an action as Search plus the user's exact prompt. Use Open Library only when browsing the question bank is genuinely the best next move, and make query a concise historical topic or question-bank term.\n"
        "For coaching requests, include 1 to 3 quick_actions when a sensible app move exists; order them as a practical next-step sequence. If no app action is useful, return an empty quick_actions array.\n"
        "Action labels should be short commands, and action reasons should explain why that app move fits the current context.\n"
        "Recommend at most 3 quick actions and only use these action ids: "
        + ", ".join(sorted(COACH_CHAT_ALLOWED_ACTIONS))
        + ".\n"
        "If you use focus_key, it must exactly match one of these keys: "
        + (", ".join(top_focus_keys) if top_focus_keys else "(none available)")
        + ".\n"
        "Return strict JSON only with this shape:\n"
        "{\"mode\":\"coach|knowledge\",\"title\":\"string\",\"topic\":\"string\",\"message\":\"string\",\"highlights\":[\"string\"],\"sections\":[{\"heading\":\"string\",\"body\":\"string\"}],\"links\":[{\"label\":\"string\",\"url\":\"https://...\",\"kind\":\"reference\"}],\"follow_ups\":[{\"label\":\"string\",\"prompt\":\"string\"}],\"quick_actions\":[{\"id\":\"action_id\",\"label\":\"string\",\"reason\":\"string\",\"focus_key\":\"optional\",\"query\":\"optional\"}]}"
    )
    user = {
        "assistant_mode": resolved_mode,
        "user_role": user_role or "student",
        "thinking_enabled": thinking_enabled,
        "response_detail": response_detail,
        "message": string_value(payload.get("message")) or "What should I practice next?",
        "conversation": conversation,
        "study_context": context,
        "teacher_context": teacher_context,
        "action_selection_context": {
            "valid_focus_keys": top_focus_keys,
            "allowed_action_ids": sorted(COACH_CHAT_ALLOWED_ACTIONS),
            "choose_actions_from_deepseek": True,
        },
    }
    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
    ]
    chat_max_tokens = (
        850 if resolved_mode == "knowledge" else 600
    ) if response_detail == "compact" else (
        1200 if resolved_mode == "knowledge" else 900
    )
    chat_temperature = 0.18 if resolved_mode == "knowledge" else 0.2
    default_timeout = max(15, env_int("DEEPSEEK_TIMEOUT_SECONDS", 30))
    reasoner_max_tokens = max(
        chat_max_tokens,
        env_int(
            "DEEPSEEK_REASONER_MAX_TOKENS",
            8000 if resolved_mode == "knowledge" else 6000,
        ),
    )
    reasoner_retry_max_tokens = max(
        reasoner_max_tokens + 1000,
        env_int(
            "DEEPSEEK_REASONER_RETRY_MAX_TOKENS",
            10000 if resolved_mode == "knowledge" else 8000,
        ),
    )
    reasoner_timeout = max(default_timeout, env_int("DEEPSEEK_REASONER_TIMEOUT_SECONDS", 90))

    def fallback_to_chat_model() -> Optional[Any]:
        if not thinking_enabled:
            return None
        log.warning("DeepSeek reasoner coach chat failed; retrying with %s.", MODEL)
        return call_deepseek(
            messages,
            max_tokens=chat_max_tokens,
            temperature=chat_temperature,
            model=MODEL,
            timeout=default_timeout,
        )

    try:
        obj = call_deepseek(
            messages,
            max_tokens=reasoner_max_tokens if thinking_enabled else chat_max_tokens,
            temperature=None if thinking_enabled else chat_temperature,
            model=REASONER_MODEL if thinking_enabled else MODEL,
            timeout=reasoner_timeout if thinking_enabled else default_timeout,
            thinking_enabled=thinking_enabled,
        )
        if thinking_enabled and not isinstance(obj, dict):
            log.warning(
                "DeepSeek reasoner coach chat returned non-JSON output; retrying with %s max_tokens.",
                reasoner_retry_max_tokens,
            )
            obj = call_deepseek(
                messages,
                max_tokens=reasoner_retry_max_tokens,
                temperature=None,
                model=REASONER_MODEL,
                timeout=reasoner_timeout,
                thinking_enabled=True,
            )
        if not isinstance(obj, dict):
            chat_obj = fallback_to_chat_model()
            if isinstance(chat_obj, dict):
                return normalize_coach_chat_response(chat_obj, payload)
            return fallback
        return normalize_coach_chat_response(obj, payload)
    except requests.exceptions.Timeout as e:
        log.error("DeepSeek coach chat timeout: %s", e)
        return attach_provider_status(
            fallback,
            "timeout",
            "DeepSeek timed out, so the built-in coach fallback was used.",
        )
    except requests.exceptions.ConnectionError as e:
        log.error("DeepSeek coach chat connection error: %s", e)
        return attach_provider_status(
            fallback,
            "connection_error",
            "DeepSeek could not be reached, so the built-in coach fallback was used.",
        )
    except requests.exceptions.HTTPError as e:
        log.error("DeepSeek coach chat HTTP error: %s, response: %s", e, getattr(e.response, "text", ""))
        if getattr(e.response, "status_code", None) in (401, 403):
            return attach_provider_status(
                fallback,
                "auth_error",
                "DeepSeek authentication failed. Update DEEPSEEK_API_KEY with a valid key.",
            )
    except Exception as e:
        log.exception("DeepSeek coach chat unexpected error: %s", e)
    if thinking_enabled:
        try:
            chat_obj = fallback_to_chat_model()
            if isinstance(chat_obj, dict):
                return normalize_coach_chat_response(chat_obj, payload)
        except requests.exceptions.Timeout as e:
            log.error("DeepSeek chat fallback timeout after reasoner failure: %s", e)
        except requests.exceptions.ConnectionError as e:
            log.error("DeepSeek chat fallback connection error after reasoner failure: %s", e)
        except requests.exceptions.HTTPError as e:
            log.error("DeepSeek chat fallback HTTP error after reasoner failure: %s, response: %s", e, getattr(e.response, "text", ""))
            if getattr(e.response, "status_code", None) in (401, 403):
                return attach_provider_status(
                    fallback,
                    "auth_error",
                    "DeepSeek authentication failed. Update DEEPSEEK_API_KEY with a valid key.",
                )
        except Exception as e:
            log.exception("DeepSeek chat fallback unexpected error after reasoner failure: %s", e)
    return attach_provider_status(
        fallback,
        "fallback_used",
        "DeepSeek did not return a usable coach response, so the built-in fallback was used.",
    )



def validate_generated_question(item: Dict[str, Any]) -> Dict[str, Any]:
    """Ask DeepSeek to validate a generated question for historical accuracy and IHBB format.
    Returns {valid: bool, reason: str}.
    """
    if not DEEPSEEK_API_KEY:
        return {"valid": True, "reason": "Validation skipped (no API key)"}
    question = string_value(item.get("question"))
    answer = string_value(item.get("answer"))
    if not question or not answer:
        return {"valid": False, "reason": "Missing question or answer text"}
    system = (
        "You are a quality checker for IHBB (International History Bee and Bowl) tossup questions.\n"
        "Given a question and its expected answer, check:\n"
        "1. Is the question historically accurate? Are the facts correct?\n"
        "2. Does it follow pyramid format (4 sentences, hardest clue first, giveaway last)?\n"
        "3. Does the last sentence start with 'For the point'?\n"
        "4. Is the answer unambiguous and clearly the only correct response?\n"
        "5. Does the question avoid revealing the answer before the final sentence?\n"
        "Return strict JSON: {\"valid\": boolean, \"reason\": \"short explanation\"}"
    )
    user_payload = {"question": question, "answer": answer}
    try:
        obj = call_deepseek(
            [{"role": "system", "content": system}, {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)}],
            max_tokens=150,
            temperature=0.0,
        )
        if isinstance(obj, dict) and isinstance(obj.get("valid"), bool):
            return {"valid": bool(obj["valid"]), "reason": string_value(obj.get("reason", ""))}
    except Exception as exc:
        log.warning("DeepSeek validation call failed: %s", exc)
    # If validation call fails, accept the question (don't block on API issues)
    return {"valid": True, "reason": "Validation call failed; accepted by default"}


def generate_questions_with_deepseek(payload: Dict[str, Any]) -> Dict[str, Any]:
    if not DEEPSEEK_API_KEY:
        return {"error": "DeepSeek API key not configured."}

    try:
        count = int(payload.get("count", payload.get("num_questions", 5)) or 5)
    except Exception:
        count = 5
    count = max(1, min(12, count))
    region = normalize_region(payload.get("region", payload.get("category"))) or "World"
    era = normalize_era_code(payload.get("era", payload.get("era_code", payload.get("eraCode"))))
    topic = string_value(payload.get("topic", payload.get("focus_topic", payload.get("focus", payload.get("theme")))))
    creator_role = string_value(payload.get("creator_role", payload.get("role", "student"))) or "student"
    created_from = string_value(payload.get("created_from", payload.get("source_context", payload.get("purpose", "practice")))) or "practice"
    avoid_answers = {normalize_compact(v) for v in to_alias_array(payload.get("avoid_answers")) if normalize_compact(v)}
    reference_question = string_value(payload.get("reference_question"))
    reference_answer = string_value(payload.get("reference_answer"))
    wrong_answer = string_value(payload.get("wrong_answer"))
    focus_reason = string_value(payload.get("focus_reason", payload.get("reason")))

    system = (
        "You write IHBB-style history tossup practice questions.\n"
        "Return strict JSON only with this shape:\n"
        "{\"items\":[{\"question\":\"...\",\"answer\":\"...\",\"aliases\":[\"...\"],\"region\":\""
        + region
        + "\",\"era\":\""
        + (era or "code")
        + "\",\"topic\":\""
        + (topic or "General")
        + "\"}]}\n"
        "Every question must contain exactly 4 sentences total, in this order:\n"
        "Sentence 1 = hardest clue.\n"
        "Sentence 2 = medium clue.\n"
        "Sentence 3 = medium clue.\n"
        "Sentence 4 = easiest giveaway and must begin with \"For the point, name this\" or \"For the point, identify this\".\n"
        "Do not reveal or directly quote the answer before sentence 4.\n"
        "Use historically real, clue-rich facts. Avoid vague textbook summaries.\n"
        "Keep answers distinct from one another.\n"
        f"Region must be exactly one of: {', '.join(REGION_OPTIONS)}.\n"
        "Era must be one of these codes only: "
        + ", ".join(f"{code} ({label})" for code, label in ERA_LABELS.items())
        + ".\n"
        "Source is always generated."
    )
    user = {
        "count": count,
        "focus": {
            "region": region,
            "era_code": era,
            "era_label": ERA_LABELS.get(era, ""),
            "topic": topic,
            "creator_role": creator_role,
            "created_from": created_from,
        },
        "context": {
            "focus_reason": focus_reason,
            "reference_question": reference_question,
            "reference_answer": reference_answer,
            "wrong_answer": wrong_answer,
        },
        "avoid_answers": sorted(avoid_answers),
    }

    try:
        obj = call_deepseek(
            [
                {"role": "system", "content": system},
                {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
            ],
            max_tokens=2200,
            temperature=0.2,
        )
        raw_items = obj if isinstance(obj, list) else obj.get("items", obj.get("questions", [])) if isinstance(obj, dict) else []
        items: List[Dict[str, Any]] = []
        seen = set()
        for index, raw in enumerate(raw_items if isinstance(raw_items, list) else []):
            if not isinstance(raw, dict):
                continue
            question = re.sub(r"\s+", " ", string_value(raw.get("question", raw.get("prompt", raw.get("text", raw.get("body", "")))))).strip()
            answer = re.sub(r"\s+", " ", string_value(raw.get("answer", raw.get("canonical_answer", raw.get("solution", ""))))).strip()
            if not question or not answer:
                continue
            sentences = split_sentences(question)
            if len(sentences) != 4:
                continue
            first_three = normalize_compact(" ".join(sentences[:3]))
            answer_key = normalize_compact(answer)
            question_key = normalize_compact(question)
            if not answer_key or not question_key:
                continue
            if first_three and answer_key in first_three:
                continue
            if not re.search(r"for the point", sentences[3], re.I):
                continue
            dedupe_key = f"{answer_key}::{question_key}"
            if dedupe_key in seen or answer_key in avoid_answers:
                continue
            seen.add(dedupe_key)
            category = normalize_region(raw.get("category", raw.get("region", (raw.get("meta") or {}).get("category", region)))) or region or "World"
            era_code = normalize_era_code(raw.get("era", (raw.get("meta") or {}).get("era", era))) or era or ""
            items.append({
                "id": make_generated_id(),
                "question": question,
                "answer": answer,
                "aliases": to_alias_array(raw.get("aliases")),
                "meta": {
                    "category": category,
                    "era": era_code,
                    "source": "generated",
                },
                "topic": string_value(raw.get("topic", topic)),
                "created_from": created_from,
                "created_by_role": creator_role,
            })

        if not items:
            return {"error": "DeepSeek returned no valid generated questions."}

        # Always validate generated questions. Callers cannot bypass this server-side gate.
        validated_items: List[Dict[str, Any]] = []
        validation_results: List[Dict[str, Any]] = []
        for item in items:
            result = validate_generated_question(item)
            validation_results.append(result)
            if result.get("valid"):
                validated_items.append(item)
            else:
                log.info(
                    "Generated question rejected by validation: answer=%s reason=%s",
                    string_value(item.get("answer", "")),
                    result.get("reason", ""),
                )

        if not validated_items:
            return {"error": "All generated questions failed validation.", "validation_results": validation_results}

        return {
            "source": "deepseek",
            "requested": count,
            "returned": len(validated_items),
            "items": validated_items,
            "persistence": {"persisted": False, "review_required": True},
            "validated": len(validated_items),
            "rejected": len(items) - len(validated_items),
        }
    except requests.exceptions.Timeout as e:
        log.error("DeepSeek generation timeout: %s", e)
        return {"error": "DeepSeek question generation timed out."}
    except requests.exceptions.ConnectionError as e:
        log.error("DeepSeek generation connection error: %s", e)
        return {"error": "Could not reach DeepSeek for question generation."}
    except requests.exceptions.HTTPError as e:
        log.error("DeepSeek generation HTTP error: %s, response: %s", e, getattr(e.response, "text", ""))
        status = getattr(e.response, "status_code", None)
        if status == 401:
            return {"error": "DeepSeek API key is invalid."}
        return {"error": f"DeepSeek question generation failed with HTTP {status or 'error'}."}
    except Exception as e:
        log.exception("DeepSeek generation unexpected error: %s", e)
        return {"error": "Question generation failed unexpectedly."}
    return {"error": "Question generation failed."}


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
QUESTIONS_JSON_PATH = os.path.join(BASE_DIR, "questions.json")
GENERATED_QUESTIONS_BANK_PATH = os.path.join(BASE_DIR, "generated_questions_bank.json")
GENERATED_QUESTIONS_REVIEW_PATH = os.path.join(BASE_DIR, "generated_questions_review.json")


def normalize_generated_bank_item(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    question = re.sub(r"\s+", " ", string_value(raw.get("question", raw.get("question_text", raw.get("prompt", raw.get("text", raw.get("body", ""))))))).strip()
    answer = re.sub(r"\s+", " ", string_value(raw.get("answer", raw.get("answer_text", raw.get("canonical_answer", raw.get("solution", "")))))).strip()
    if not question or not answer:
        return {}
    meta = raw.get("meta") or {}
    item = {
        "id": string_value(raw.get("id")) or make_generated_id(),
        "question": question,
        "answer": answer,
        "aliases": to_alias_array(raw.get("aliases")),
        "meta": {
            "category": normalize_region(raw.get("category", raw.get("region", meta.get("category")))) or "World",
            "era": normalize_era_code(raw.get("era", meta.get("era"))) or "",
            "source": "generated",
        },
    }
    topic = string_value(raw.get("topic"))
    if topic:
        item["topic"] = topic
    created_from = string_value(raw.get("created_from"))
    if created_from:
        item["created_from"] = created_from
    created_by_role = string_value(raw.get("created_by_role", raw.get("creator_role")))
    if created_by_role:
        item["created_by_role"] = created_by_role
    return item


def question_storage_key(raw: Any) -> str:
    if not isinstance(raw, dict):
        return ""
    answer = normalize_compact(string_value(raw.get("answer", raw.get("answer_text"))))
    question = normalize_compact(string_value(raw.get("question", raw.get("question_text"))))
    if not answer or not question:
        return ""
    return f"{answer}::{question}"


def merge_generated_items(existing_items: Any, incoming_items: Any) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], int]:
    next_items: List[Dict[str, Any]] = [item for item in (existing_items or []) if isinstance(item, dict)]
    by_id: Dict[str, Dict[str, Any]] = {}
    by_key: Dict[str, Dict[str, Any]] = {}
    for item in next_items:
        item_id = string_value(item.get("id"))
        key = question_storage_key(item)
        if item_id:
            by_id[item_id] = item
        if key:
            by_key[key] = item
    session_items: List[Dict[str, Any]] = []
    added = 0
    for raw in incoming_items or []:
        item = normalize_generated_bank_item(raw)
        if not item:
            continue
        item_id = string_value(item.get("id"))
        key = question_storage_key(item)
        existing = by_id.get(item_id) if item_id else None
        if not existing and key:
            existing = by_key.get(key)
        if existing:
            session_items.append(existing)
            continue
        next_items.append(item)
        if item_id:
            by_id[item_id] = item
        if key:
            by_key[key] = item
        session_items.append(item)
        added += 1
    return next_items, session_items, added


def atomic_write_json(path: str, payload: Any) -> None:
    tmp_path = path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
    os.replace(tmp_path, path)


def read_json_object(path: str, fallback: Dict[str, Any]) -> Dict[str, Any]:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            parsed = json.load(handle)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    return dict(fallback)


def normalize_review_entry(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    entry_id = string_value(raw.get("id"))
    storage_key = string_value(raw.get("storage_key", raw.get("storageKey")))
    if not entry_id and not storage_key:
        return {}
    status = string_value(raw.get("review_status", raw.get("status"))).lower()
    return {
        "id": entry_id,
        "storage_key": storage_key,
        "question": string_value(raw.get("question")),
        "answer": string_value(raw.get("answer")),
        "category": string_value(raw.get("category")),
        "era": string_value(raw.get("era")),
        "topic": string_value(raw.get("topic")),
        "created_from": string_value(raw.get("created_from")),
        "created_by_role": string_value(raw.get("created_by_role")),
        "review_status": status if status in ("approved", "deleted") else "pending",
        "review_created_at": string_value(raw.get("review_created_at")) or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "reviewed_at": string_value(raw.get("reviewed_at")),
        "merged": raw.get("merged") is not False,
    }


def build_review_maps(items: Any) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], List[Dict[str, Any]]]:
    by_id: Dict[str, Dict[str, Any]] = {}
    by_key: Dict[str, Dict[str, Any]] = {}
    normalized: List[Dict[str, Any]] = []
    for raw in items or []:
        entry = normalize_review_entry(raw)
        if not entry:
            continue
        normalized.append(entry)
        if entry.get("id"):
            by_id[entry["id"]] = entry
        if entry.get("storage_key"):
            by_key[entry["storage_key"]] = entry
    return by_id, by_key, normalized


def upsert_review_entries(review_payload: Dict[str, Any], items: List[Dict[str, Any]]) -> Tuple[int, int]:
    by_id, by_key, normalized = build_review_maps(review_payload.get("items"))
    review_payload["items"] = normalized
    pending_added = 0
    blocked_by_delete = 0
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    for raw in items or []:
        item = normalize_generated_bank_item(raw)
        if not item:
            continue
        storage_key = question_storage_key(item)
        existing = by_id.get(string_value(item.get("id"))) or by_key.get(storage_key)
        if existing:
            if existing.get("review_status") == "deleted":
                blocked_by_delete += 1
            continue
        entry = {
            "id": string_value(item.get("id")),
            "storage_key": storage_key,
            "question": string_value(item.get("question")),
            "answer": string_value(item.get("answer")),
            "category": string_value(item.get("meta", {}).get("category")),
            "era": string_value(item.get("meta", {}).get("era")),
            "topic": string_value(item.get("topic")),
            "created_from": string_value(item.get("created_from")),
            "created_by_role": string_value(item.get("created_by_role")),
            "review_status": "pending",
            "review_created_at": now,
            "reviewed_at": "",
            "merged": True,
        }
        review_payload["items"].append(entry)
        if entry["id"]:
            by_id[entry["id"]] = entry
        if entry["storage_key"]:
            by_key[entry["storage_key"]] = entry
        pending_added += 1
    return pending_added, blocked_by_delete


def filter_incoming_by_review(items: List[Dict[str, Any]], review_payload: Dict[str, Any]) -> List[Dict[str, Any]]:
    by_id, by_key, _ = build_review_maps(review_payload.get("items"))
    filtered: List[Dict[str, Any]] = []
    for raw in items or []:
        item = normalize_generated_bank_item(raw)
        if not item:
            continue
        storage_key = question_storage_key(item)
        existing = by_id.get(string_value(item.get("id"))) or by_key.get(storage_key)
        if existing and existing.get("review_status") == "deleted":
            continue
        filtered.append(item)
    return filtered


def persist_generated_items(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    persistence = {
        "shared_bank_added": 0,
        "shared_bank_total": 0,
        "questions_json_added": 0,
        "questions_json_updated": False,
        "review_pending_added": 0,
        "review_pending_total": 0,
        "review_blocked": 0,
        "warning": "",
    }
    warnings: List[str] = []

    review_payload = read_json_object(GENERATED_QUESTIONS_REVIEW_PATH, {"id": "generated_question_reviews", "items": []})
    filtered_items = filter_incoming_by_review(items, review_payload)
    persistence["review_blocked"] = max(0, len(items or []) - len(filtered_items))

    try:
        bank_payload = read_json_object(
            GENERATED_QUESTIONS_BANK_PATH,
            {"id": "generated_shared_bank", "name": "Shared Generated Questions", "items": []},
        )
        merged_items, _, added = merge_generated_items(bank_payload.get("items"), filtered_items)
        bank_payload["id"] = bank_payload.get("id") or "generated_shared_bank"
        bank_payload["name"] = bank_payload.get("name") or "Shared Generated Questions"
        bank_payload["items"] = merged_items
        atomic_write_json(GENERATED_QUESTIONS_BANK_PATH, bank_payload)
        persistence["shared_bank_added"] = added
        persistence["shared_bank_total"] = len(merged_items)
    except Exception as exc:
        log.warning("Shared generated bank persist failed: %s", exc)
        warnings.append("Shared generated bank could not be updated on this server.")

    try:
        questions_payload = read_json_object(QUESTIONS_JSON_PATH, {"items": []})
        merged_items, _, added = merge_generated_items(questions_payload.get("items"), filtered_items)
        questions_payload["items"] = merged_items
        atomic_write_json(QUESTIONS_JSON_PATH, questions_payload)
        persistence["questions_json_added"] = added
        persistence["questions_json_updated"] = True
    except Exception as exc:
        log.warning("questions.json merge failed: %s", exc)
        warnings.append("questions.json could not be rewritten on this server.")

    try:
        pending_added, blocked_by_delete = upsert_review_entries(review_payload, filtered_items)
        review_payload["id"] = review_payload.get("id") or "generated_question_reviews"
        atomic_write_json(GENERATED_QUESTIONS_REVIEW_PATH, review_payload)
        persistence["review_pending_added"] = pending_added
        persistence["review_pending_total"] = len([entry for entry in review_payload.get("items", []) if string_value(entry.get("review_status")) == "pending"])
        persistence["review_blocked"] += blocked_by_delete
    except Exception as exc:
        log.warning("Generated review ledger persist failed: %s", exc)
        warnings.append("Generated question review ledger could not be updated on this server.")

    if warnings:
        persistence["warning"] = " ".join(warnings)
    return persistence


def load_generated_moderation_state() -> Dict[str, Any]:
    bank_payload = read_json_object(
        GENERATED_QUESTIONS_BANK_PATH,
        {"id": "generated_shared_bank", "name": "Shared Generated Questions", "items": []},
    )
    review_payload = read_json_object(
        GENERATED_QUESTIONS_REVIEW_PATH,
        {"id": "generated_question_reviews", "items": []},
    )
    review_by_id, review_by_key, review_items = build_review_maps(review_payload.get("items"))
    review_payload["items"] = review_items
    records: List[Dict[str, Any]] = []
    for raw in bank_payload.get("items", []) or []:
        item = normalize_generated_bank_item(raw)
        if not item:
            continue
        storage_key = question_storage_key(item)
        review = review_by_id.get(string_value(item.get("id"))) or review_by_key.get(storage_key) or {}
        records.append({
            **item,
            "storage_key": storage_key,
            "review_status": string_value(review.get("review_status")) or "pending",
            "review_created_at": string_value(review.get("review_created_at")),
            "reviewed_at": string_value(review.get("reviewed_at")),
            "created_by_role": string_value(item.get("created_by_role", review.get("created_by_role"))),
            "merged": review.get("merged") is not False,
        })
    for entry in review_items:
        if entry.get("review_status") != "pending":
            continue
        exists = any(
            string_value(record.get("id")) == string_value(entry.get("id"))
            or (string_value(record.get("storage_key")) and string_value(record.get("storage_key")) == string_value(entry.get("storage_key")))
            for record in records
        )
        if exists:
            continue
        records.append({
            "id": string_value(entry.get("id")),
            "question": string_value(entry.get("question")),
            "answer": string_value(entry.get("answer")),
            "aliases": [],
            "meta": {
                "category": string_value(entry.get("category")),
                "era": string_value(entry.get("era")),
                "source": "generated",
            },
            "topic": string_value(entry.get("topic")),
            "created_from": string_value(entry.get("created_from")),
            "created_by_role": string_value(entry.get("created_by_role")),
            "storage_key": string_value(entry.get("storage_key")),
            "review_status": string_value(entry.get("review_status")) or "pending",
            "review_created_at": string_value(entry.get("review_created_at")),
            "reviewed_at": string_value(entry.get("reviewed_at")),
            "merged": False,
        })
    records.sort(key=lambda item: string_value(item.get("review_created_at")), reverse=True)
    return {
        "bank_payload": bank_payload,
        "review_payload": review_payload,
        "records": records,
    }


def remove_question_from_list(items: Any, target_id: str, target_key: str) -> List[Dict[str, Any]]:
    remaining: List[Dict[str, Any]] = []
    for raw in items or []:
        item = normalize_generated_bank_item(raw)
        if not item:
            continue
        storage_key = question_storage_key(item)
        if target_id and string_value(item.get("id")) == target_id:
            continue
        if target_key and storage_key == target_key:
            continue
        remaining.append(item)
    return remaining


def update_review_status(action: str, target_id: str) -> Dict[str, Any]:
    state = load_generated_moderation_state()
    record = next((item for item in state["records"] if string_value(item.get("id")) == string_value(target_id)), None)
    if not record:
        raise KeyError("Generated question not found.")
    storage_key = question_storage_key(record)
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    if action == "delete":
        state["bank_payload"]["items"] = remove_question_from_list(state["bank_payload"].get("items"), string_value(target_id), storage_key)
        atomic_write_json(GENERATED_QUESTIONS_BANK_PATH, state["bank_payload"])
        questions_payload = read_json_object(QUESTIONS_JSON_PATH, {"items": []})
        questions_payload["items"] = remove_question_from_list(questions_payload.get("items"), string_value(target_id), storage_key)
        atomic_write_json(QUESTIONS_JSON_PATH, questions_payload)
    next_review_items: List[Dict[str, Any]] = []
    matched = False
    for entry in state["review_payload"].get("items", []):
        matches_id = string_value(entry.get("id")) == string_value(target_id)
        matches_key = storage_key and string_value(entry.get("storage_key")) == storage_key
        if matches_id or matches_key:
            matched = True
            updated = dict(entry)
            updated["review_status"] = "deleted" if action == "delete" else "approved"
            updated["reviewed_at"] = now
            updated["merged"] = action != "delete"
            next_review_items.append(updated)
        else:
            next_review_items.append(entry)
    if not matched:
        next_review_items.append({
            "id": string_value(record.get("id")),
            "storage_key": storage_key,
            "question": string_value(record.get("question")),
            "answer": string_value(record.get("answer")),
            "category": string_value(record.get("meta", {}).get("category")),
            "era": string_value(record.get("meta", {}).get("era")),
            "topic": string_value(record.get("topic")),
            "created_from": string_value(record.get("created_from")),
            "created_by_role": string_value(record.get("created_by_role")),
            "review_status": "deleted" if action == "delete" else "approved",
            "review_created_at": string_value(record.get("review_created_at")) or now,
            "reviewed_at": now,
            "merged": action != "delete",
        })
    state["review_payload"]["items"] = next_review_items
    atomic_write_json(GENERATED_QUESTIONS_REVIEW_PATH, state["review_payload"])
    return load_generated_moderation_state()


def approve_all_generated_questions() -> Dict[str, Any]:
    state = load_generated_moderation_state()
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    changed = 0
    next_items: List[Dict[str, Any]] = []
    for entry in state["review_payload"].get("items", []):
        if string_value(entry.get("review_status")) != "pending":
            next_items.append(entry)
            continue
        changed += 1
        updated = dict(entry)
        updated["review_status"] = "approved"
        updated["reviewed_at"] = now
        updated["merged"] = True
        next_items.append(updated)
    state["review_payload"]["items"] = next_items
    atomic_write_json(GENERATED_QUESTIONS_REVIEW_PATH, state["review_payload"])
    return {"changed": changed, "state": load_generated_moderation_state()}


def get_questions_json_count() -> int:
    payload = read_json_object(QUESTIONS_JSON_PATH, {"items": []})
    return len(payload.get("items", []) or [])


def to_base64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def from_base64url(text: str) -> bytes:
    padding = "=" * (-len(text or "") % 4)
    return base64.urlsafe_b64decode((text + padding).encode("ascii"))


def sign_admin_value(value: str) -> str:
    return to_base64url(hmac.new(ADMIN_SESSION_SECRET.encode("utf-8"), value.encode("utf-8"), hashlib.sha256).digest())


def admin_configured() -> bool:
    return bool(ADMIN_EMAIL and ADMIN_SESSION_SECRET and (ADMIN_PASSWORD_HASH or ADMIN_PASSWORD_PLAIN))


def verify_admin_password(password: Any) -> bool:
    candidate = string_value(password)
    if ADMIN_PASSWORD_HASH.startswith("pbkdf2$"):
        parts = ADMIN_PASSWORD_HASH.split("$")
        if len(parts) == 4:
            _, iterations_text, salt_text, expected_text = parts
            try:
                iterations = int(iterations_text)
            except Exception:
                iterations = 210000
            derived = hashlib.pbkdf2_hmac("sha256", candidate.encode("utf-8"), salt_text.encode("utf-8"), iterations, dklen=32)
            return hmac.compare_digest(to_base64url(derived), expected_text)
    if ADMIN_PASSWORD_HASH:
        return hmac.compare_digest(candidate.encode("utf-8"), ADMIN_PASSWORD_HASH.encode("utf-8"))
    if ADMIN_PASSWORD_PLAIN:
        return hmac.compare_digest(candidate.encode("utf-8"), ADMIN_PASSWORD_PLAIN.encode("utf-8"))
    return False


def create_admin_session_token(email: str) -> str:
    payload = {
        "email": string_value(email).lower(),
        "iat": int(time.time() * 1000),
        "exp": int((time.time() + SESSION_MAX_AGE_SECONDS) * 1000),
    }
    body = to_base64url(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    signature = sign_admin_value(body)
    return f"{body}.{signature}"


def verify_admin_session_token(token: str) -> Dict[str, Any]:
    body, _, signature = string_value(token).partition(".")
    if not body or not signature or not ADMIN_SESSION_SECRET:
        return {}
    expected = sign_admin_value(body)
    if not hmac.compare_digest(signature.encode("utf-8"), expected.encode("utf-8")):
        return {}
    try:
        payload = json.loads(from_base64url(body).decode("utf-8"))
    except Exception:
        return {}
    if int(payload.get("exp", 0) or 0) < int(time.time() * 1000):
        return {}
    if string_value(payload.get("email")).lower() != ADMIN_EMAIL:
        return {}
    return payload


def parse_cookie_map(header: str) -> Dict[str, str]:
    cookie_map: Dict[str, str] = {}
    for part in (header or "").split(";"):
        if "=" not in part:
            continue
        key, value = part.split("=", 1)
        name = string_value(key)
        if not name:
            continue
        cookie_map[name] = value.strip()
    return cookie_map


def get_authenticated_admin_email(headers: Any) -> str:
    cookie_header = headers.get("Cookie", headers.get("cookie", "")) if headers else ""
    token = parse_cookie_map(cookie_header).get(ADMIN_COOKIE, "")
    payload = verify_admin_session_token(token)
    return string_value(payload.get("email")).lower()


def is_secure_request(headers: Any) -> bool:
    return string_value(headers.get("X-Forwarded-Proto", headers.get("x-forwarded-proto", ""))).lower() == "https"


def build_admin_cookie(token: str, headers: Any, max_age: int = SESSION_MAX_AGE_SECONDS) -> str:
    parts = [
        f"{ADMIN_COOKIE}={token}",
        "Path=/",
        "HttpOnly",
        "SameSite=Strict",
        f"Max-Age={max(0, int(max_age))}",
    ]
    if is_secure_request(headers):
        parts.append("Secure")
    return "; ".join(parts)


def fetch_supabase_json(path: str, params: Dict[str, Any] = None, prefer: str = "count=exact") -> Tuple[Any, Any]:
    if not SUPABASE_SERVICE_ROLE_KEY or not SUPABASE_URL:
        raise RuntimeError("Supabase service role is not configured.")
    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    response = requests.get(
        f"{SUPABASE_URL}{path}",
        params=params or {},
        headers=headers,
        timeout=25,
    )
    text = response.text or ""
    try:
        data = json.loads(text) if text else None
    except Exception:
        data = text
    if not response.ok:
        message = data.get("msg", data.get("message")) if isinstance(data, dict) else ""
        raise RuntimeError(message or text or f"{path} failed")
    return data, response.headers


def write_supabase_json(method: str, path: str, payload: Dict[str, Any], params: Dict[str, Any] = None,
                        prefer: str = "return=representation") -> Tuple[Any, Any]:
    if not SUPABASE_SERVICE_ROLE_KEY or not SUPABASE_URL:
        raise RuntimeError("Supabase service role is not configured.")
    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    response = requests.request(
        method,
        f"{SUPABASE_URL}{path}",
        params=params or {},
        headers=headers,
        json=payload or {},
        timeout=25,
    )
    text = response.text or ""
    try:
        data = json.loads(text) if text else None
    except Exception:
        data = text
    if not response.ok:
        message = data.get("msg", data.get("message")) if isinstance(data, dict) else ""
        raise RuntimeError(message or text or f"{path} failed")
    return data, response.headers


def purge_expired_resolved_app_feedback(retention_days: int = 30) -> int:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=max(1, int(retention_days)))).isoformat()
    data, _ = write_supabase_json(
        "DELETE",
        "/rest/v1/app_feedback",
        payload={},
        params={
            "status": "eq.resolved",
            "updated_at": f"lt.{cutoff}",
            "select": "id",
        },
    )
    rows = data if isinstance(data, list) else []
    return len(rows)


def normalize_thread_messages(value: Any) -> List[Dict[str, str]]:
    raw = value
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except Exception:
            raw = []
    if not isinstance(raw, list):
        return []
    messages = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        role = "admin" if string_value(item.get("role")).lower() == "admin" else "user"
        message = string_value(item.get("message") or item.get("text"))
        if not message:
            continue
        messages.append({
            "role": role,
            "message": message,
            "created_at": string_value(item.get("created_at")) or datetime.now(timezone.utc).isoformat(),
        })
    return messages[-100:]


def append_thread_message(messages: Any, role: str, message: str, created_at: str = "") -> List[Dict[str, str]]:
    text = string_value(message)
    safe = normalize_thread_messages(messages)
    if not text:
        return safe
    safe_role = "admin" if string_value(role).lower() == "admin" else "user"
    if safe and safe[-1].get("role") == safe_role and safe[-1].get("message") == text:
        return safe
    safe.append({
        "role": safe_role,
        "message": text,
        "created_at": string_value(created_at) or datetime.now(timezone.utc).isoformat(),
    })
    return safe[-100:]


def fetch_app_feedback_row(row_id: str) -> Dict[str, Any]:
    data, _ = fetch_supabase_json(
        "/rest/v1/app_feedback",
        params={"id": f"eq.{row_id}", "select": "*", "limit": "1"},
    )
    rows = data if isinstance(data, list) else []
    return rows[0] if rows else {}


def update_app_feedback_response(feedback_id: str, status: str, admin_response: str) -> Dict[str, Any]:
    row_id = string_value(feedback_id)
    try:
        uuid.UUID(row_id)
    except Exception:
        raise ValueError("A valid feedback ID is required.")
    normalized_status = string_value(status).lower()
    if normalized_status not in {"pending", "in_review", "needs_more_info", "resolved"}:
        raise ValueError("Feedback status must be pending, in_review, needs_more_info, or resolved.")
    response_text = string_value(admin_response)
    if len(response_text) > 4000:
        raise ValueError("Admin response must be 4000 characters or fewer.")
    existing = fetch_app_feedback_row(row_id)
    if not existing:
        raise KeyError("Feedback row not found.")
    updated_at = datetime.now(timezone.utc).isoformat()
    payload = {
        "status": normalized_status,
        "admin_response": response_text or None,
        "updated_at": updated_at,
    }
    if "thread_messages" in existing:
        previous_response = string_value(existing.get("admin_response"))
        payload["thread_messages"] = (
            append_thread_message(existing.get("thread_messages"), "admin", response_text, updated_at)
            if response_text and response_text != previous_response
            else normalize_thread_messages(existing.get("thread_messages"))
        )
    data, _ = write_supabase_json(
        "PATCH",
        "/rest/v1/app_feedback",
        payload=payload,
        params={"id": f"eq.{row_id}", "select": "*"},
    )
    rows = data if isinstance(data, list) else []
    if not rows:
        raise KeyError("Feedback row not found.")
    return redact_app_feedback_row(rows[0])


def fetch_supabase_user_id_from_token(token: str) -> str:
    access_token = string_value(token)
    if not access_token:
        raise PermissionError("Please sign in again before updating feedback.")
    if not SUPABASE_SERVICE_ROLE_KEY or not SUPABASE_URL:
        raise RuntimeError("Feedback cleanup is not configured on this server.")
    response = requests.get(
        f"{SUPABASE_URL}/auth/v1/user",
        headers={
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        timeout=25,
    )
    text = response.text or ""
    try:
        data = json.loads(text) if text else {}
    except Exception:
        data = {}
    if not response.ok:
        message = data.get("msg", data.get("message")) if isinstance(data, dict) else ""
        raise PermissionError(message or "Please sign in again before updating feedback.")
    user_id = string_value(data.get("id") if isinstance(data, dict) else "")
    if not user_id:
        raise PermissionError("Please sign in again before updating feedback.")
    return user_id


def access_token_from_headers(headers: Any) -> str:
    header = string_value(headers.get("Authorization", headers.get("authorization", ""))) if headers else ""
    match = re.match(r"^Bearer\s+(.+)$", header, flags=re.IGNORECASE)
    return string_value(match.group(1) if match else "")


def delete_resolved_app_feedback_for_user(feedback_id: str, headers: Any) -> int:
    row_id = string_value(feedback_id)
    try:
        uuid.UUID(row_id)
    except Exception:
        raise ValueError("A valid feedback ID is required.")
    user_id = fetch_supabase_user_id_from_token(access_token_from_headers(headers))
    data, _ = fetch_supabase_json(
        "/rest/v1/app_feedback",
        params={"id": f"eq.{row_id}", "select": "id,user_id,status", "limit": "1"},
    )
    rows = data if isinstance(data, list) else []
    row = rows[0] if rows else {}
    if not row or string_value(row.get("user_id")) != user_id:
        raise KeyError("Feedback row not found.")
    if string_value(row.get("status")).lower() != "resolved":
        raise ValueError("Only resolved feedback can be deleted from your history.")
    deleted, _ = write_supabase_json(
        "DELETE",
        "/rest/v1/app_feedback",
        payload={},
        params={"id": f"eq.{row_id}", "select": "id"},
    )
    deleted_rows = deleted if isinstance(deleted, list) else []
    return len(deleted_rows)


def reply_to_app_feedback_for_user(feedback_id: str, reply_message: str, headers: Any) -> Dict[str, Any]:
    row_id = string_value(feedback_id)
    try:
        uuid.UUID(row_id)
    except Exception:
        raise ValueError("A valid feedback ID is required.")
    reply_text = string_value(reply_message)
    if not reply_text:
        raise ValueError("Reply message is required.")
    if len(reply_text) > 4000:
        raise ValueError("Reply message must be 4000 characters or fewer.")
    user_id = fetch_supabase_user_id_from_token(access_token_from_headers(headers))
    row = fetch_app_feedback_row(row_id)
    if not row or string_value(row.get("user_id")) != user_id:
        raise KeyError("Feedback row not found.")
    if "thread_messages" not in row:
        raise RuntimeError("Feedback replies are not configured yet. Run the feedback thread migration first.")
    if string_value(row.get("status")).lower() != "needs_more_info":
        raise ValueError("You can reply when the admin marks this feedback as Needs More Info.")
    updated_at = datetime.now(timezone.utc).isoformat()
    data, _ = write_supabase_json(
        "PATCH",
        "/rest/v1/app_feedback",
        payload={
            "status": "in_review",
            "thread_messages": append_thread_message(row.get("thread_messages"), "user", reply_text, updated_at),
            "updated_at": updated_at,
        },
        params={"id": f"eq.{row_id}", "select": "*"},
    )
    rows = data if isinstance(data, list) else []
    return rows[0] if rows else {}


def fetch_table_snapshot(config: Dict[str, Any]) -> Dict[str, Any]:
    params = {"select": "*", "limit": str(int(config.get("limit", 200) or 200))}
    if string_value(config.get("order_by")):
        params["order"] = string_value(config.get("order_by"))
    data, headers = fetch_supabase_json(f"/rest/v1/{config['name']}", params=params)
    rows = data if isinstance(data, list) else []
    if config.get("name") == "app_feedback":
        rows = [redact_app_feedback_row(row) for row in rows]
    content_range = headers.get("content-range", "")
    total_text = content_range.split("/", 1)[1] if "/" in content_range else ""
    try:
        total = int(total_text)
    except Exception:
        total = len(rows)
    return {
        "name": config["name"],
        "count": total,
        "rows": rows,
    }


def redact_app_feedback_row(row: Any) -> Any:
    if not isinstance(row, dict) or not row.get("is_anonymous"):
        return row
    redacted = dict(row)
    redacted["user_id"] = ""
    return redacted


def fetch_auth_users() -> List[Dict[str, Any]]:
    users: List[Dict[str, Any]] = []
    for page in range(1, 6):
        data, _ = fetch_supabase_json("/auth/v1/admin/users", params={"page": str(page), "per_page": "200"}, prefer="")
        page_users = data.get("users", []) if isinstance(data, dict) else []
        if not isinstance(page_users, list):
            page_users = []
        users.extend([user for user in page_users if isinstance(user, dict)])
        if len(page_users) < 200:
            break
    return users


def count_by(rows: Any, key: str) -> Dict[str, int]:
    counts: Dict[str, int] = {}
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        name = string_value(row.get(key))
        if not name:
            continue
        counts[name] = counts.get(name, 0) + 1
    return counts


def build_user_directory(auth_users: List[Dict[str, Any]], tables: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    table_map = {table.get("name"): table.get("rows", []) for table in tables if isinstance(table, dict)}
    profiles = table_map.get("profiles", []) if isinstance(table_map.get("profiles"), list) else []
    memberships_by_student = count_by(table_map.get("class_students"), "student_id")
    classes_by_teacher = count_by(table_map.get("classes"), "teacher_id")
    submissions_by_student = count_by(table_map.get("assignment_submissions"), "student_id")
    wrong_by_user = count_by(table_map.get("user_wrong_questions"), "user_id")
    sessions_by_user = count_by(table_map.get("user_drill_sessions"), "user_id")
    coach_by_user = count_by(table_map.get("user_coach_attempts"), "user_id")
    feedback_by_user = count_by(table_map.get("app_feedback"), "user_id")
    profile_by_id = {string_value(profile.get("id")): profile for profile in profiles if isinstance(profile, dict)}
    users: List[Dict[str, Any]] = []
    seen: set = set()
    for auth_user in auth_users or []:
        if not isinstance(auth_user, dict):
            continue
        user_id = string_value(auth_user.get("id"))
        profile = profile_by_id.get(user_id, {})
        if user_id:
            seen.add(user_id)
        users.append({
            "id": user_id,
            "email": string_value(auth_user.get("email")),
            "email_confirmed_at": string_value(auth_user.get("email_confirmed_at")),
            "created_at": string_value(auth_user.get("created_at")),
            "last_sign_in_at": string_value(auth_user.get("last_sign_in_at")),
            "role": string_value(profile.get("role")),
            "display_name": string_value(profile.get("display_name")),
            "avatar_id": string_value(profile.get("avatar_id")),
            "class_code": string_value(profile.get("class_code")),
            "profile_created_at": string_value(profile.get("created_at")),
            "joined_classes": memberships_by_student.get(user_id, 0),
            "owned_classes": classes_by_teacher.get(user_id, 0),
            "assignment_submissions": submissions_by_student.get(user_id, 0),
            "wrong_bank_rows": wrong_by_user.get(user_id, 0),
            "drill_sessions": sessions_by_user.get(user_id, 0),
            "coach_attempts": coach_by_user.get(user_id, 0),
            "feedback_rows": feedback_by_user.get(user_id, 0),
        })
    for profile in profiles:
        user_id = string_value(profile.get("id"))
        if not user_id or user_id in seen:
            continue
        users.append({
            "id": user_id,
            "email": "",
            "email_confirmed_at": "",
            "created_at": "",
            "last_sign_in_at": "",
            "role": string_value(profile.get("role")),
            "display_name": string_value(profile.get("display_name")),
            "avatar_id": string_value(profile.get("avatar_id")),
            "class_code": string_value(profile.get("class_code")),
            "profile_created_at": string_value(profile.get("created_at")),
            "joined_classes": memberships_by_student.get(user_id, 0),
            "owned_classes": classes_by_teacher.get(user_id, 0),
            "assignment_submissions": submissions_by_student.get(user_id, 0),
            "wrong_bank_rows": wrong_by_user.get(user_id, 0),
            "drill_sessions": sessions_by_user.get(user_id, 0),
            "coach_attempts": coach_by_user.get(user_id, 0),
            "feedback_rows": feedback_by_user.get(user_id, 0),
        })
    users.sort(key=lambda item: string_value(item.get("email") or item.get("display_name") or item.get("id")))
    return users


def fetch_database_snapshot() -> Dict[str, Any]:
    if not SUPABASE_SERVICE_ROLE_KEY:
        return {
            "service_role_configured": False,
            "warnings": ["Set SUPABASE_SERVICE_ROLE_KEY in the server environment to unlock the full database browser and auth user list."],
            "auth_users": [],
            "users": [],
            "tables": [],
        }
    warnings: List[str] = []
    tables: List[Dict[str, Any]] = []
    try:
        purge_expired_resolved_app_feedback()
    except Exception as exc:
        warnings.append(f"app_feedback cleanup: {exc}")
    for config in APP_TABLES:
        try:
            tables.append(fetch_table_snapshot(config))
        except Exception as exc:
            warnings.append(f"{config['name']}: {exc}")
    auth_users: List[Dict[str, Any]] = []
    try:
        auth_users = fetch_auth_users()
    except Exception as exc:
        warnings.append(f"auth.users: {exc}")
    return {
        "service_role_configured": True,
        "warnings": warnings,
        "auth_users": auth_users,
        "users": build_user_directory(auth_users, tables),
        "tables": tables,
    }


def build_admin_data() -> Dict[str, Any]:
    generated_state = load_generated_moderation_state()
    generated_records = generated_state.get("records", [])
    pending_count = len([item for item in generated_records if string_value(item.get("review_status")) == "pending"])
    database = fetch_database_snapshot()
    return {
        "config": {
            "admin_configured": admin_configured(),
            "service_role_configured": database.get("service_role_configured", False),
            "admin_email": ADMIN_EMAIL,
        },
        "summary": {
            "generated_total": len(generated_records),
            "generated_pending": pending_count,
            "questions_total": get_questions_json_count(),
            "auth_users_total": len(database.get("auth_users", []) or []),
            "surfaced_users_total": len(database.get("users", []) or []),
        },
        "generated": generated_records,
        "users": database.get("users", []),
        "database": database,
    }


def guess_type(path: str) -> str:
    ext = os.path.splitext(path)[1].lower()
    return {
        ".html": "text/html; charset=utf-8",
        ".htm": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".ico": "image/x-icon",
    }.get(ext, "application/octet-stream")


def safe_join(base: str, *paths: str) -> str:
    # Prevent directory traversal; resolve final path and ensure it stays within base
    joined = os.path.join(base, *paths)
    norm = os.path.normpath(joined)
    if os.path.commonpath((os.path.abspath(base), os.path.abspath(norm))) != os.path.abspath(base):
        raise ValueError("Unsafe path")
    return norm


PUBLIC_ROOT_FILES = {
    "index.html", "student.html", "teacher.html", "livebee.html", "admin.html", "login.html",
    "onboarding.html", "profile.html", "app.js", "student.js", "teacher.js", "livebee.js",
    "admin.js", "login.js", "onboarding.js", "profile.js", "avatar-catalog.js", "config.js",
    "dashboard-feedback.js", "set-builder-quality.js", "set-builder-source.js", "theme.js",
    "styles.css", "questions.json", "bowl-topics.js",
    "coach-context.js", "coach-preview.js", "coach-preview.css", "coach-era.js", "assignment-progress.js",
    "favicon.ico", "favicon.svg", "manifest.json", "lib/client-security.js", "lib/no-autofill.js",
}
PUBLIC_ASSET_EXTENSIONS = {
    ".css", ".js", ".mjs", ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico",
    ".mp3", ".wav", ".ogg", ".woff", ".woff2", ".ttf", ".json",
}


def is_public_static_path(path: str) -> bool:
    """Return whether a repository-relative path is intentionally web-visible."""
    normalized = string_value(path).replace("\\", "/").strip("/")
    if not normalized or normalized.startswith("../"):
        return False
    parts = normalized.split("/")
    if any(not part or part in (".", "..") or part.startswith(".") for part in parts):
        return False
    if normalized in PUBLIC_ROOT_FILES:
        return True
    return parts[0] == "assets" and os.path.splitext(normalized)[1].lower() in PUBLIC_ASSET_EXTENSIONS


def is_trusted_browser_origin(origin: str) -> bool:
    """Only the loopback app origin may make browser requests to the local helper."""
    value = string_value(origin)
    if not value:
        return True
    try:
        parsed = urlparse(value)
        return parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost") and parsed.port == PORT
    except ValueError:
        return False


def consume_local_security_rate_limit(bucket: str, subject: str, maximum: int, window_seconds: int) -> Tuple[bool, int]:
    result, _ = write_supabase_json("POST", "/rest/v1/rpc/consume_security_rate_limit", {
        "p_bucket": bucket,
        "p_subject": subject,
        "p_limit": maximum,
        "p_window_seconds": window_seconds,
    })
    row = result[0] if isinstance(result, list) and result else result
    if not isinstance(row, dict):
        raise RuntimeError("The security quota service returned an invalid response.")
    return bool(row.get("allowed")), max(1, int(row.get("retry_after_seconds", 1) or 1))


class Handler(BaseHTTPRequestHandler):
    def _set_headers(self, code=200, content_type="application/json", extra_headers: Dict[str, str] = None):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        origin = string_value(self.headers.get("Origin", ""))
        if origin and is_trusted_browser_origin(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS, GET")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        for key, value in (extra_headers or {}).items():
            if value is not None:
                self.send_header(key, value)
        self.end_headers()

    def _write_json(self, code: int, payload: Any, extra_headers: Dict[str, str] = None):
        self._set_headers(code, "application/json", extra_headers=extra_headers)
        self.wfile.write(json.dumps(payload).encode("utf-8"))

    def _read_json_body(self) -> Dict[str, Any]:
        try:
            length = int(self.headers.get("content-length", "0"))
        except Exception:
            length = 0
        if length < 0 or length > 262144:
            raise OverflowError("Request body is too large.")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            return json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            return {}

    def _handle_admin_get(self, parsed) -> bool:
        if parsed.path not in ("/admin", "/api/admin"):
            return False
        params = parse_qs(parsed.query or "")
        action = string_value((params.get("action") or [""])[0]).lower()
        if action == "data":
            email = get_authenticated_admin_email(self.headers)
            if not email:
                self._write_json(401, {"error": "Admin session required."})
                return True
            self._write_json(200, build_admin_data())
            return True
        authenticated_email = get_authenticated_admin_email(self.headers)
        self._write_json(200, {
            "authenticated": bool(authenticated_email),
            "config": {
                "admin_configured": admin_configured(),
                "service_role_configured": bool(SUPABASE_SERVICE_ROLE_KEY),
                **({"admin_email": authenticated_email} if authenticated_email else {}),
            }
        })
        return True

    def _handle_admin_post(self, payload: Dict[str, Any]) -> bool:
        parsed = urlparse(self.path)
        if parsed.path not in ("/admin", "/api/admin"):
            return False
        action = string_value(payload.get("action")).lower()
        if action == "login":
            if not admin_configured():
                self._write_json(503, {"error": "Admin login is not configured on this server."})
                return True
            email = string_value(payload.get("email")).lower()
            password = string_value(payload.get("password"))
            rate_subject = hashlib.sha256(
                f"{self.client_address[0]}|{email}".encode("utf-8")
            ).hexdigest()
            try:
                allowed, retry_after = consume_local_security_rate_limit("admin-login", rate_subject, 5, 900)
            except Exception:
                log.exception("Admin login rate limiter unavailable")
                self._write_json(503, {"error": "Admin login protection is temporarily unavailable."})
                return True
            if not allowed:
                self._write_json(429, {"error": "Too many login attempts. Try again later."}, {
                    "Retry-After": str(retry_after),
                })
                return True
            if email != ADMIN_EMAIL or not verify_admin_password(password):
                self._write_json(401, {"error": "Invalid admin credentials."})
                return True
            token = create_admin_session_token(email)
            self._write_json(200, {
                "ok": True,
                "authenticated": True,
                "config": {
                    "admin_configured": True,
                    "service_role_configured": bool(SUPABASE_SERVICE_ROLE_KEY),
                    "admin_email": ADMIN_EMAIL,
                }
            }, extra_headers={"Set-Cookie": build_admin_cookie(token, self.headers)})
            return True
        if action == "logout":
            self._write_json(200, {"ok": True}, extra_headers={"Set-Cookie": build_admin_cookie("", self.headers, 0)})
            return True
        email = get_authenticated_admin_email(self.headers)
        if not email:
            self._write_json(401, {"error": "Admin session required."})
            return True
        if action == "approve":
            try:
                state = update_review_status("approve", string_value(payload.get("id")))
                self._write_json(200, {
                    "ok": True,
                    "generated": state.get("records", []),
                    "pending": len([item for item in state.get("records", []) if string_value(item.get("review_status")) == "pending"]),
                })
            except KeyError:
                self._write_json(404, {"error": "Generated question not found."})
            return True
        if action == "delete":
            try:
                state = update_review_status("delete", string_value(payload.get("id")))
                self._write_json(200, {
                    "ok": True,
                    "generated": state.get("records", []),
                    "pending": len([item for item in state.get("records", []) if string_value(item.get("review_status")) == "pending"]),
                })
            except KeyError:
                self._write_json(404, {"error": "Generated question not found."})
            return True
        if action == "approve_all":
            result = approve_all_generated_questions()
            state = result.get("state", {})
            self._write_json(200, {
                "ok": True,
                "changed": result.get("changed", 0),
                "generated": state.get("records", []),
                "pending": len([item for item in state.get("records", []) if string_value(item.get("review_status")) == "pending"]),
            })
            return True
        if action == "update_feedback":
            try:
                row = update_app_feedback_response(
                    string_value(payload.get("id")),
                    string_value(payload.get("status")),
                    string_value(payload.get("admin_response")),
                )
                self._write_json(200, {"ok": True, "feedback": row})
            except KeyError:
                self._write_json(404, {"error": "Feedback row not found."})
            except ValueError as exc:
                self._write_json(400, {"error": str(exc)})
            except RuntimeError as exc:
                self._write_json(503, {"error": str(exc)})
            return True
        self._write_json(400, {"error": "Unknown admin action."})
        return True

    def _handle_feedback_post(self, payload: Dict[str, Any]) -> bool:
        parsed = urlparse(self.path)
        if parsed.path not in ("/feedback", "/api/feedback"):
            return False
        action = string_value(payload.get("action")).lower()
        if action == "delete_resolved":
            try:
                deleted = delete_resolved_app_feedback_for_user(string_value(payload.get("id")), self.headers)
                self._write_json(200, {"ok": True, "deleted": deleted})
            except PermissionError as exc:
                self._write_json(401, {"error": str(exc)})
            except KeyError:
                self._write_json(404, {"error": "Feedback row not found."})
            except ValueError as exc:
                self._write_json(409 if "Only resolved" in str(exc) else 400, {"error": str(exc)})
            except RuntimeError as exc:
                self._write_json(503, {"error": str(exc)})
            return True
        if action == "reply_to_feedback":
            try:
                row = reply_to_app_feedback_for_user(
                    string_value(payload.get("id")),
                    string_value(payload.get("message")),
                    self.headers,
                )
                self._write_json(200, {"ok": True, "feedback": row})
            except PermissionError as exc:
                self._write_json(401, {"error": str(exc)})
            except KeyError:
                self._write_json(404, {"error": "Feedback row not found."})
            except ValueError as exc:
                self._write_json(409 if "Needs More Info" in str(exc) else 400, {"error": str(exc)})
            except RuntimeError as exc:
                self._write_json(503, {"error": str(exc)})
            return True
        self._write_json(400, {"error": "Unknown feedback action."})
        return True

    def do_OPTIONS(self):
        if not is_trusted_browser_origin(self.headers.get("Origin", "")):
            self._write_json(403, {"error": "Origin is not allowed."})
            return
        self._set_headers(204)

    def do_GET(self):
        if not is_trusted_browser_origin(self.headers.get("Origin", "")):
            self._write_json(403, {"error": "Origin is not allowed."})
            return
        parsed = urlparse(self.path)
        # Health check
        if parsed.path == "/health":
            self._write_json(200, {"ok": True})
            return
        if self._handle_admin_get(parsed):
            return

        # Static file serving from BASE_DIR
        rel = parsed.path.lstrip("/")
        if not rel:
            rel = "index.html"
        if not is_public_static_path(rel):
            self._write_json(404, {})
            return
        try:
            full = safe_join(BASE_DIR, rel)
        except ValueError:
            self._write_json(400, {"error": "bad path"})
            return

        if os.path.isdir(full):
            full = os.path.join(full, "index.html")

        if os.path.exists(full) and os.path.isfile(full):
            try:
                with open(full, "rb") as f:
                    data = f.read()
                self._set_headers(200, guess_type(full))
                self.wfile.write(data)
            except Exception:
                self._write_json(500, {"error": "read failed"})
        else:
            self._write_json(404, {})

    def do_POST(self):
        if not is_trusted_browser_origin(self.headers.get("Origin", "")):
            self._write_json(403, {"error": "Origin is not allowed."})
            return
        parsed = urlparse(self.path)
        if parsed.path not in (
            "/grade",
            "/api/grade",
            "/analytics-insights",
            "/api/analytics-insights",
            "/coach-chat",
            "/api/coach-chat",
            "/generate-questions",
            "/api/generate-questions",
            "/admin",
            "/api/admin",
            "/feedback",
            "/api/feedback",
        ):
            self._write_json(404, {})
            return
        try:
            payload = self._read_json_body()
        except OverflowError as exc:
            self._write_json(413, {"error": str(exc)})
            return
        if parsed.path in ("/admin", "/api/admin"):
            self._handle_admin_post(payload)
            return
        if parsed.path in ("/feedback", "/api/feedback"):
            self._handle_feedback_post(payload)
            return

        try:
            user_id = fetch_supabase_user_id_from_token(access_token_from_headers(self.headers))
            endpoint = parsed.path.rsplit("/", 1)[-1]
            maximum = {"grade": 180, "analytics-insights": 30, "coach-chat": 60, "generate-questions": 20}.get(endpoint, 20)
            allowed, retry_after = consume_local_security_rate_limit(f"ai:{endpoint}", user_id, maximum, 3600)
        except PermissionError as exc:
            self._write_json(401, {"error": str(exc)})
            return
        except Exception:
            log.exception("AI authentication or quota check failed")
            self._write_json(503, {"error": "AI access protection is temporarily unavailable."})
            return
        if not allowed:
            self._write_json(429, {"error": "AI request quota exceeded. Try again later."}, {
                "Retry-After": str(retry_after),
            })
            return

        if parsed.path in ("/grade", "/api/grade"):
            result = grade_with_deepseek(payload)
        elif parsed.path in ("/analytics-insights", "/api/analytics-insights"):
            result = analytics_insights_with_deepseek(payload)
        elif parsed.path in ("/coach-chat", "/api/coach-chat"):
            if payload.get("request_type") == "coach_preview":
                try:
                    preview_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "api", "_coach-preview.js")
                    completed = subprocess.run(
                        ["node", preview_path], input=json.dumps(payload),
                        capture_output=True, text=True, encoding="utf-8", timeout=25, check=True,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                    result = json.loads(completed.stdout)
                except (OSError, subprocess.SubprocessError, ValueError):
                    result = {"request_type": "coach_preview", "source": "fallback", "message": "", "quick_actions": []}
            else:
                result = coach_chat_with_deepseek(payload)
        else:
            result = generate_questions_with_deepseek(payload)
        self._write_json(200, result)


class NoFQDNHTTPServer(HTTPServer):
    """
    HTTPServer variant that avoids socket.getfqdn(host) during bind.
    Fixes UnicodeDecodeError on some Windows setups with non-UTF8 hostnames.
    Compatible with Python 3.7.
    """

    def server_bind(self):  # override to skip getfqdn
        self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.socket.bind(self.server_address)
        host, port = self.server_address[:2]
        # Avoid getfqdn; set a simple name
        self.server_name = "localhost"
        self.server_port = port


def run():
    server = NoFQDNHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"* Grader server listening on http://127.0.0.1:{PORT}")
    print("* Set DEEPSEEK_API_KEY env var to enable DeepSeek API grading")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run()
