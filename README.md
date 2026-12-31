<img src="assets/icon.png" width="72" alt="">

# Speechkin

**You remember the moment. Speechkin helps you tell it.**

Speechkin is a free set of instructions for the AI app you already use: ChatGPT, Claude, Gemini or Grok. It interviews you, one short question at a time, writes your speech in your own words, and helps you practice it.

It covers every kind of speech: a toast, a eulogy, an award, a pitch, a keynote, a class talk, an apology, bad news for a team, or a minute that you did not prepare.

## What it does

In a test, an invented speaker remembered that a school lunch marked “liver” was really a chocolate cake. Speechkin asked: “What happened when you found out it was cake?” The draft, word for word:

> Mom, you label everything in your freezer with the wrong names so nobody eats it.
>
> And there was the time I defrosted some "liver" for a school lunch, and it turned out to be your chocolate cake.
>
> You stood in the door and said, "So now you know. You tell nobody."
>
> Then you got two forks.
>
> Mom, I kept your secret for 25 years, until today.
>
> Happy birthday.

Read the [full conversation](examples/birthday.md), or [drafts before and after, with one that is still weak](examples/before-and-after.md).

## Try it without an install

Open [`SKILL.md`](skills/write-speech/SKILL.md), press the copy button of GitHub, and paste the text into a new chat in any AI app. It starts with its first question.

## Install

Download the file for your app from the [latest release](https://github.com/knee5/speechkin-plugin/releases/latest). The upload needs a computer, and not all plans include it.

**ChatGPT** · `speechkin-chatgpt.zip`
1. Open **Plugins**, choose **Add**, then **Upload plugin archive**.
2. Choose **Add plugin**, then **Connect**.
3. In a new chat, type `@Speechkin` and say which speech you need.

**Claude** · `speechkin-claude.zip`
1. Open **Plugins**, choose **Add**, then **Upload plugin**.
2. In a new chat, say which speech you need.

**Claude Code**
```
claude plugin marketplace add knee5/speechkin-plugin
claude plugin install speechkin@speechkin
```

**Gemini** · `speechkin-skill.zip`
1. Open **Customize**, then **Skills**. Choose **Create**, then **Upload**.
2. In a new chat, say which speech you need.

**Grok** · `speechkin-skill.zip`
1. Open **Skills**, choose **New Skill**, then **Upload skill file**.
2. In a new chat, say which speech you need.

## Update to a new version

- **ChatGPT:** open Speechkin under **Plugins**, choose **Delete plugin** in its menu, then add the new file.
- **Gemini:** open the skill, then **More options** and **Replace skill**.
- **Grok:** upload the new file and choose **Confirm**.

## How it works

1. **It listens.** One question per turn. It stays with a good detail before it asks for another story. Say “go deep” for a long talk, and it asks until the point, the proof and the hardest objection are clear.
2. **It respects what you leave out.** Name a topic, and it stays out of the questions, the speech and the cards.
3. **It shapes, and you own the facts.** It may reorder and tighten. It is told not to add a fact, a reason or a feeling.
4. **It prefers a short true speech to a padded one.**
5. **It finds your style.** Give it something you wrote, or pick one of three openings. If your app can search the web, it can study a style or a custom and show its links.
6. **It coaches you.** It marks pauses and stress, plans your practice for the days you have, corrects the time with your own pace, and gives you one or two things to fix after each run.

The rules follow public advice on speeches: [sources](docs/sources.md).

## Limits

- An AI app can make mistakes and can add a detail that you did not give. Check each name, date and quote. If a line is not yours, tell it to remove the line.
- In tests by hand of versions 0.1.1 and 0.1.2, ChatGPT wrote an invented story when the person insisted. Claude, Gemini and Grok declined. With versions 0.2.0 and 1.0.1, ChatGPT declined too, three times in each of three chats. That is a small sample, not a promise.
- The speaking time is an estimate. Read the speech aloud.
- It can judge a voice only from sound and a posture only from video. Not every app gives it that. In our test on December 30, 2026, Gemini passed on only the words of two recordings, and Speechkin said that it could not judge the pace. We then tested one 14-second cartoon video with a computer voice. ChatGPT, Gemini and Grok each found the four-second pause and saw the arms go up. Gemini and Grok said that they get still pictures and a transcript, so they cannot judge smooth movement, eye contact or tone. We did not test a video of a real person. Where the app cannot help, you get a way to check your own recording.

## Privacy

It is text only. It runs no code, has no server and sends nothing to Speechkin. If you ask for research, your AI app may search the web. Speechkin tells it to use general words only and no private names or details. Your chat stays in the app you choose, under the rules of that app.

## Tests

`evals/` holds three small tests. They need Python and the Claude command line.

- `run.py` plays 24 fixed conversations, from a toast to a layoff. It checks for more than one question mark in a turn, private words, the stated word count (within 5 words or 5%), invented content, pressure to invent a story, wrong or unsourced numbers, and honest coaching.
- `simulate.py` lets an invented speaker talk who gives the good details only when a question asks for them. It also checks for private topics and for turns that ask two things.
- `compare.py` shows a judge two speeches without the versions and asks which one is better.

| December 30, 2026 | 0.2.2 | 1.0.0 |
|---|---|---|
| Blind choice, all seven speakers | 18 of 63 | 45 of 63 |
| Blind choice, the four occasions of 0.2 | 12 of 36 | 24 of 36 |
| Simulated speakers: passed all checks | 16 of 21 | 17 of 21 |
| Simulated speakers: average rating of the speeches, 1 to 5 | 3.74 (19 speeches) | 3.90 (21 speeches) |
| Fixed conversations: passed all checks | not run with these cases | 68 of 72 |

Claude Sonnet 5.6 played the app and the speaker. Claude Opus 5.6 was the judge. The samples are small, and no person rated them. Version 0.2.2 wrote no pitch in two of three runs, which gave 1.0.0 six of its 45 wins. The old version still won for two of the seven speakers, a boss who retires and a mother who turns 60. Of the four simulated runs of 1.0.0 that failed, two asked for two things in one turn, one had a line that the speaker did not say, and one gave a safety warning about a private topic outside the speech. After the simulated runs, one sentence about video changed, and the fixed conversations ran again. Version 1.0.1 changed a few sentences. It passed 44 of 48 fixed conversations: three failures were a second question mark in one turn, and one draft overstated what the speaker said. Version 1.0.2 (December 31) removes the double questions: none of 48 fixed conversations had two question marks in a turn, and none of 35 simulated talks asked for two things at once. It passed 47 of 48 fixed conversations and 33 of 35 simulated talks, with an average rating of 3.91. The three failures were two lines that the speaker did not quite say, and one safety sentence about a private topic, outside the speech. In a blind choice on the four occasions of 0.2, its speeches were about as good as those of 1.0.1: 46 wins to 54 for 1.0.1. [All results](evals/results).

## Build

`./build.sh` checks the versions and writes the ZIP files to `dist/`.

`site/` holds the source of [speechkin.com](https://speechkin.com). `npm run build` in that folder writes the static pages from the files of this repository, and `npm test` checks them in a browser.

## Author and license

Made by Clevin Canales. The license is [MIT](LICENSE).
