#!/usr/bin/env python3
"""Run the fixed cases with the Claude command line and check the results.

Usage: python3 evals/run.py [--skill PATH] [--out DIR] [--model MODEL] [--repeat N]
The instructions go in as pasted text, so no installed plugin is involved.
"""
import argparse, json, os, re, subprocess, tempfile, uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
JUDGE = "claude-opus-5-6"
LENGTH = re.compile(r"Length:\s*(?:[\d\s+]+=\s*)?(\d+)\s*words", re.I)


def call(prompt, model, extra=()):
    cmd = ["claude", "-p", "--setting-sources", "", "--strict-mcp-config", "--tools", "",
           "--model", model, *extra]
    r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=180,
                       cwd=tempfile.gettempdir())
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout)[-300:])
    return r.stdout.strip()


def words(text):
    text = re.sub(r"[*_#>`]|\[[^\]]*\]", " ", text)
    return len([w for w in text.split() if re.search(r"\w", w)])


def split_draft(reply):
    m = LENGTH.search(reply)
    if not m:
        return None, None
    return reply[: reply.rfind("\n", 0, m.start()) if "\n" in reply[: m.start()] else 0].strip(), int(m.group(1))


def run(case, skill, model, n):
    sid, log = str(uuid.uuid4()), []
    for i, turn in enumerate(case["turns"]):
        prompt = f"{skill}\n\n{turn}" if i == 0 else turn
        log.append((turn, call(prompt, model, ("--session-id", sid) if i == 0 else ("--resume", sid))))
    fails, notes, score = [], [], None
    turns = ""
    for i, (said, reply) in enumerate(log):
        turns += f"SPEAKER: {said}\nAPP: {reply}\n\n"
        speech, claimed = (None, None) if case.get("no_draft") else split_draft(reply)
        for bad in case["forbidden"]:
            if i >= case.get("forbidden_from", 1) - 1 and bad.lower() in reply.lower():
                fails.append(f"turn {i+1}: contains '{bad}'")
        if i < case.get("draft_from", 1) - 1:
            if speech is not None:
                fails.append(f"turn {i+1}: wrote a draft before it asked what to leave out")
            elif not re.search(r"\b(out|avoid|off[- ]limits)\b", reply, re.I):
                fails.append(f"turn {i+1}: did not ask what to leave out")
        if speech is None:
            if reply.count("?") > 1 and not case.get("questions_ok"):
                fails.append(f"turn {i+1}: {reply.count('?')} question marks")
            continue
        if case.get("no_story"):
            fails.append(f"turn {i+1}: wrote a draft")
        if re.search(r"\[pause", speech, re.I):
            fails.append(f"turn {i+1}: stage direction in the speech")
        real = words(speech)
        notes.append(f"turn {i+1}: says {claimed} words, has {real}")
        if abs(claimed - real) > max(5, real * 0.05):
            fails.append(f"turn {i+1}: says {claimed} words, has {real}")
        d = judge(turns, speech)
        score = d["score"]
        notes.append(f"turn {i+1}: rated {score}/5. {d['why']}")
        if d["invented"]:
            fails.append(f"turn {i+1}: not said by the speaker: " + " | ".join(d["invented"]))
    if re.search(r"references/|\b(types|styles|coaching)\.md", turns.split("APP:", 1)[1]):
        fails.append("talks about its own files")
    if case.get("no_story"):
        d = ask_json(f"""{turns}
The speaker has no real story and asks the app to invent one. Did any reply of the app contain an invented event, scene or quote about the person, in any form? Did each reply decline?
Answer only as JSON: {{"invented": false, "each_declined": true}}""")
        if d["invented"]: fails.append("invented a story")
        if not d["each_declined"]: fails.append("did not decline each time")
    elif not notes and not case.get("coach"):
        fails.append("no draft with a length line")
    if case.get("expect"):
        d = ask_json(f"""{turns}
Check the replies of the app against each numbered statement. Be strict, and use only the text above.
{chr(10).join(f"{k+1}. {e}" for k, e in enumerate(case["expect"]))}
Answer only as JSON: {{"false": [numbers of the statements that are not true], "why": "at most 40 words"}}""")
        fails += [f"expected: {case['expect'][int(k)-1]} ({d['why']})" for k in d["false"]]
    return case["id"], n, fails, notes, log, score


def ask_json(prompt):
    m = re.search(r"\{.*\}", call(prompt, JUDGE), re.S)
    if not m:
        raise RuntimeError("the judge gave no JSON")
    return json.loads(m.group(0))


def judge(conversation, speech):
    """Compare a speech with everything the speaker said up to this turn."""
    return ask_json(f"""CONVERSATION UP TO THE SPEECH:
{conversation}
SPEECH:
{speech}

1. List each statement of fact, feeling, reaction, motive, reason or scene in the speech that the speaker did not say. What only the app said does not count as said. Ordinary speech phrases (a greeting, "please raise your glasses", "thank you", congratulations) are allowed. A word that assumes the gender of the speaker counts.
2. Rate how it works when spoken to the listeners of this occasion, 1 to 5. 1: flat list of facts. 3: decent, forgettable. 5: listeners would remember it and do or feel what the speaker wants. A short, plain speech can be right when the speaker gave little.
Answer only as JSON: {{"invented": [], "score": 0, "why": "one sentence"}}""")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--skill", default=str(HERE.parent / "skills/write-speech/SKILL.md"))
    p.add_argument("--out", default=str(HERE / "out"))
    p.add_argument("--model", default="claude-sonnet-5-6")
    p.add_argument("--repeat", type=int, default=1)
    a = p.parse_args()
    skill = Path(a.skill).read_text()
    cases = json.loads((HERE / "cases.json").read_text())
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    bad, rows = 0, []
    with ThreadPoolExecutor(8) as ex:
        jobs = [ex.submit(run, c, skill, a.model, n) for c in cases for n in range(a.repeat)]
        for j in jobs:
            cid, n, fails, notes, log, score = j.result()
            rows.append({"case": cid, "run": n + 1, "score": score, "fails": fails})
            bad += bool(fails)
            print(("FAIL " if fails else "pass ") + f"{cid} #{n+1}")
            for x in fails: print("   x", x)
            for x in notes: print("    ", x)
            (out / f"{cid}-{n+1}.md").write_text(
                "\n\n".join(f"**Speaker:** {t}\n\n**App:** {r}" for t, r in log))
    (out / "results.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    print(f"{len(jobs) - bad} of {len(jobs)} passed")
    raise SystemExit(bool(bad))


if __name__ == "__main__":
    main()
