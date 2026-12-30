# Speechkin

Speechkin helps you write a wedding toast, eulogy, retirement speech, or birthday speech in the AI chat app you already use. It asks you one short question at a time, listens to your memories, and shapes them into a speech in your own words. You also get an estimated speaking time and numbered cue cards.

It is free. It is one text file of instructions: [`skills/write-speech/SKILL.md`](skills/write-speech/SKILL.md). It runs no code, connects to no server, and sends nothing to Speechkin. Your chat stays in the app you choose, under the rules of that app.

## Install

Download the file for your app from the [latest release](https://github.com/knee5/speechkin-plugin/releases/latest).

| App | File | Steps |
|---|---|---|
| ChatGPT | `speechkin-chatgpt.zip` | Open **Plugins**. Choose **Add**, then **Upload plugin archive**. Choose **Add plugin**, then **Connect**. Start a new chat and type `@Speechkin`. |
| Claude | `speechkin-claude.zip` | Open **Plugins**. Choose **Add**, then **Upload plugin**. |
| Gemini | `speechkin-skill.zip` | Open **Customize**, then **Skills**. Choose **Create**, then **Upload**. |
| Grok | `speechkin-skill.zip` | Open **Skills**. Choose **New Skill**, then **Upload skill file**. |

In Claude Code:

```
claude plugin marketplace add knee5/speechkin-plugin
claude plugin install speechkin@speechkin
```

If your app or plan has no upload button, copy the text of [`SKILL.md`](skills/write-speech/SKILL.md) into a new chat as your first message.

## Use

Say what you need. For example: "Help me write a two-minute toast for my sister's wedding."

- Tell it what to leave out. It asks you about this before it uses a story.
- Read the speech aloud before the day. The speaking time is an estimate.
- Check every name, date and quote. An AI app can make mistakes, and it can add a detail that you did not give. If you see one, tell it to remove the line.

## Build the files

`./build.sh` writes the three ZIP files to `dist/`.

## License

[MIT](LICENSE)
