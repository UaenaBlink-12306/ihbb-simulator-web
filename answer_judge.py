"""Offline answer-line rules used by the Python development server.

The browser and Vercel use lib/answer-judge.js. Both implementations run the
same bank regression fixtures to keep local and hosted rulings consistent.
"""
import re
import unicodedata

DIRECTIVE = re.compile(r"^(?:accept|also accept|also|or|prompt|anti-prompt|do not|don't|reject|be lenient|pronounced|pronunciation)\b", re.I)
ACCEPT = re.compile(r"^(?:also accept|accept|also|or)\s+", re.I)
QUALIFIED = re.compile(r"\b(?:before|after|until|unless|only if|if mentioned|for .+|in place of|equivalents?|descriptions?|but|prompt|reject|do not|any answer)\b", re.I)


def clean(value):
    return " ".join(str(value or "").split())


def normalize(value):
    value = "".join(c for c in unicodedata.normalize("NFKD", clean(value)) if not unicodedata.category(c).startswith("M"))
    return clean("".join(c if c.isalnum() else " " for c in value.lower()))


def parse_answer(raw, aliases=None, previous_instructions=None):
    alternatives = []
    rules = [clean(i) for i in previous_instructions if clean(i)] if isinstance(previous_instructions, list) else []

    def add_rule(text, legacy_alias=False):
        for part in re.split(r"\s*;\s*|,\s*(?=(?:accept|prompt|do not|reject)\b)", text, flags=re.I):
            clause = clean(part)
            if not clause:
                continue
            if ACCEPT.match(clause) and not QUALIFIED.search(clause):
                alternatives.extend(re.split(r"\s+or\s+", ACCEPT.sub("", clause), flags=re.I))
            elif legacy_alias and not DIRECTIVE.match(clause) and not QUALIFIED.search(clause):
                alternatives.append(clause)
            else:
                rules.append(clause)

    def read_line(value):
        def replace(match):
            content = clean(match.group(1) or match.group(2))
            if not DIRECTIVE.match(content):
                return match.group(0)
            add_rule(content)
            return " "
        return clean(re.sub(r"\(([^()]*)\)|\[([^\[\]]*)\]", replace, clean(value)))

    answer = read_line(raw)
    for alias in aliases if isinstance(aliases, list) else []:
        add_rule(read_line(alias), True)
    alternatives = [clean(a).strip('“”"') for a in alternatives]
    return answer, list(dict.fromkeys(a for a in alternatives if a and a != answer)), list(dict.fromkeys(rules))


def judge_answer(user_answer, expected, aliases=None, instructions=None):
    answer, alternatives, rules = parse_answer(expected, aliases, instructions)
    submitted = normalize(user_answer)

    def result(correct, reason):
        return {"status": "pending" if correct is None else "correct" if correct else "incorrect",
                "correct": correct, "reason": reason, "source": "local"}

    if submitted in ("", "idk", "i don t know", "i have no idea", "just not attempting to answer"):
        return result(False, "No answer attempted.")
    if submitted in (normalize(s) for s in [answer, *alternatives]):
        return result(True, "Matches the official answer or an accepted alternative.")
    given = re.fullmatch(r"(.+) (\d+|[ivxlcdm]+)", submitted)
    required = re.fullmatch(r"(.+) (\d+|[ivxlcdm]+)", normalize(answer))
    if given and required and given[1] == required[1] and given[2].isdigit() == required[2].isdigit():
        return result(False, "The number differs from the official answer.")
    return result(None, "This wording needs a ruling.")
