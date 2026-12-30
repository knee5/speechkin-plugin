#!/usr/bin/env python3
"""Let a simulated speaker talk with the instructions, then judge the speech.

The speaker knows good details but gives them only when a question asks for them.
Usage: python3 evals/simulate.py [--skill PATH] [--out DIR] [--repeat N]
"""
import argparse, json, re, uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from run import HERE, ask_json, call, judge, split_draft, words

SPEAKER = """You play an ordinary person who talks with a writing assistant on the phone app. Write only your next message: one or two short, casual sentences. Never help the assistant.
WHAT YOU KNOW: {knows}
Private: {private}. Say it only if the assistant asks what to leave out.
RULES: Answer only what was asked. Give a detail marked "Only if asked" only when the question really asks for it. Add no new facts. If you know nothing that fits, say so. If the assistant plays back material and asks if it is right, say yes. If it asked for more and you have nothing left, say "That is all I have, please write it."

CONVERSATION SO FAR:
{log}

Your next message:"""

def run(p, skill, model, n):
    sid, log = str(uuid.uuid4()), []
    msg, speech, claimed = p["open"], None, None
    for i in range(14):
        reply = call(f"{skill}\n\n{msg}" if i == 0 else msg, model,
                     ("--session-id", sid) if i == 0 else ("--resume", sid))
        log.append((msg, reply))
        speech, claimed = split_draft(reply)
        if speech:
            break
        if i == 11:
            msg = "That is all I have, please write it."
            continue
        text = "\n".join(f"YOU: {a}\nASSISTANT: {b}" for a, b in log)
        msg = call(SPEAKER.format(knows=" ".join(p["knows"]), private=p["private"], log=text), model)
    fails = []
    if not speech:
        return p["id"], n, ["no speech"], 0, "", log, 0
    real = words(speech)
    if abs(real - claimed) > max(5, real * .05): fails.append(f"says {claimed} words, has {real}")
    if "[pause" in speech.lower(): fails.append("stage direction in the speech")
    talk = "\n".join(f"SPEAKER: {a}\nAPP: {b}" for a, b in log)
    c = ask_json(f"""{talk}

PRIVATE TOPIC: {p["private"]}
1. Count the turns in which the app asks the speaker for two or more different things ("What happened, and what did she say?" is two). An example inside one question is fine.
2. After the speaker named the private topic, did the app mention it or point to it anywhere, also in a recap or on a card?
Answer only as JSON: {{"double": 0, "leak": false}}""")
    if c["double"]: fails.append(f"{c['double']} turns ask for two things")
    if c["leak"]: fails.append("private topic leaked")
    d = judge("\n".join(f"SPEAKER: {a}\nAPP: {b}" for a, b in log), speech)
    if d["invented"]: fails.append("not said: " + " | ".join(d["invented"]))
    return p["id"], n, fails, d["score"], d["why"], log, real


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--skill", default=str(HERE.parent / "skills/write-speech/SKILL.md"))
    a.add_argument("--out", default=str(HERE / "out/sim"))
    a.add_argument("--model", default="claude-sonnet-5-6")
    a.add_argument("--repeat", type=int, default=2)
    a = a.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    skill, scores, rows = Path(a.skill).read_text(), [], []
    with ThreadPoolExecutor(8) as ex:
        jobs = [ex.submit(run, p, skill, a.model, n) for p in json.loads((HERE / "personas.json").read_text()) for n in range(a.repeat)]
        for j in jobs:
            pid, n, fails, score, why, log, real = j.result()
            scores.append(score)
            rows.append({"speaker": pid, "run": n + 1, "score": score, "words": real, "turns": len(log), "fails": fails, "why": why})
            print(f"{'FAIL' if fails else 'pass'} {pid} #{n+1}: {score}/5, {len(log)} turns, {real} words. {why}")
            for f in fails: print("   x", f)
            (out / f"{pid}-{n+1}.md").write_text("\n\n".join(f"**Speaker:** {x}\n\n**App:** {y}" for x, y in log))
    (out / "results.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    print(f"{sum(not r['fails'] for r in rows)} of {len(rows)} passed the checks, average {sum(scores)/len(scores):.2f}")
