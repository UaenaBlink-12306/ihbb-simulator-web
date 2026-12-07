"""Build the versioned quick-start sample from the published IHBB question bank."""
import hashlib
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / "questions.json").read_bytes()
bank = json.loads(source)
grouped = {qid for group in bank.get("bowlThirdQuarterGroups", []) for qid in group["questionIds"]}
regions = defaultdict(list)
for item in bank["items"]:
    if item["id"] not in grouped:
        regions[item["meta"]["category"]].append(item)

# Spread each region's sample across the archive. Exclude questions needing a shared prompt.
sample = []
for items in regions.values():
    count = min(10, len(items))
    sample.extend(items[i * len(items) // count] for i in range(count))
starter = {
    "version": hashlib.sha256(source).hexdigest()[:16],
    "id": bank["id"], "name": bank["name"], "total": len(bank["items"]), "items": sample,
}
(ROOT / "questions-start.json").write_text(json.dumps(starter, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
