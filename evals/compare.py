#!/usr/bin/env python3
"""Blind choice between the speeches of two simulate.py runs.

Usage: python3 evals/compare.py DIR_A DIR_B
Each speech of A meets each speech of B for the same speaker. The order alternates, and the judge does not know the versions.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from pathlib import Path
from run import HERE, ask_json, split_draft


def speech(path):
    return split_draft(path.read_text().rsplit("**App:** ", 1)[1])[0]


def choose(job):
    pid, i, a, b = job
    x, y = (a, b) if i % 2 == 0 else (b, a)
    d = ask_json(f"""Two drafts of the same speech ({pid.replace('-', ' ')}), from the same speaker. You are a guest in the room.

FIRST:
{x}

SECOND:
{y}

Which one is the better speech when spoken aloud: natural, moving or funny, with a good opening and ending? Do not prefer length for itself.
Answer only as JSON: {{"better": "first" or "second" or "tie", "why": "at most 15 words"}}""")
    if d["better"] == "tie": return pid, "tie", d["why"]
    return pid, "A" if (d["better"] == "first") == (i % 2 == 0) else "B", d["why"]


a, b = Path(sys.argv[1]), Path(sys.argv[2])
jobs = []
for p in json.loads((HERE / "personas.json").read_text()):
    pa, pb = sorted(a.glob(p["id"] + "-*.md")), sorted(b.glob(p["id"] + "-*.md"))
    jobs += [(p["id"], i, speech(x), speech(y)) for i, (x, y) in enumerate(product(pa, pb))]
with ThreadPoolExecutor(12) as ex:
    res = list(ex.map(choose, jobs))
for pid in dict.fromkeys(r[0] for r in res):
    r = [x for x in res if x[0] == pid]
    print(pid, {k: sum(x[1] == k for x in r) for k in ("A", "B", "tie")})
    if "-v" in sys.argv:
        for x in r: print("   ", x[1], x[2])
print("total", {k: sum(x[1] == k for x in res) for k in ("A", "B", "tie")})
