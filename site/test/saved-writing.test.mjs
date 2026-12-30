import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { OVERLAY_PREFIX, POINTER_KEY, SESSION_KEY, readSavedWriting } from "../src/js/saved-writing.js";

const card = { id: "one", title: "The table", anecdote: "Tess brought two chairs.", trait: "Kind", theme: "Welcome" };
const boundary = { "off-limits": "divorce" };
const held = "We talked about the divorce.";

// Offers getItem only, so a write would throw and end as "unreadable".
async function read(session, rows = {}, now = undefined) {
  const raw = typeof session === "string" ? session : JSON.stringify(session);
  const stored = { [SESSION_KEY]: raw, ...rows };
  const result = await readSavedWriting({ getItem: key => stored[key] ?? null }, now);
  return { ...result, stored: raw, shown: JSON.stringify([result.sections, result.notices]) };
}

test("no saved row, or an empty one, is no saved writing", async () => {
  assert.equal((await readSavedWriting({ getItem: () => null })).state, "none");
  assert.equal((await read({})).state, "none");
});

test("a preview keeps its opening, answers and edited cards together", async () => {
  const result = await read({
    draftAccess: "preview", draftSealed: "sealed", draft: "Good evening.",
    answers: { first: "At the lake.", next: "We met in June.", ...boundary },
    storyCards: [{ ...card, speakerEdits: { anecdote: "Tess brought three chairs." } }, { ...card, id: "two", title: "Picnic" }],
  });
  assert.equal(result.state, "partial");
  assert.match(result.notices[0], /full draft cannot be opened here/);
  assert.deepEqual(result.sections.map(section => section.heading), ["Draft opening", "Your answers", "Your story cards"]);
  assert.ok(result.sections.every(section => !section.notesOnly));
  for (const line of ["At the lake.", "We met in June.", "three chairs", "Picnic"]) assert.ok(result.shown.includes(line), line);
  assert.doesNotMatch(result.shown, /sealed|divorce/);
});

for (const [name, session, notice] of [
  ["sealed draft", { draftSealed: "sealed" }, /full draft cannot be opened/],
  ["draft on a private topic", { draft: held, answers: boundary }, /draft was held back/],
  ["card on a private topic", { storyCards: [{ ...card, anecdote: held }], answers: boundary }, /story card is hidden/],
  ["card hidden earlier", { offLimitsQuarantine: { storyCards: [{ index: 0, card: { ...card, anecdote: held } }] } }, /story card is hidden/],
  ["damaged topics", { draft: held, answers: {}, engineState: { offLimits: "divorce" } }, /could not read/],
  ["another shape", "[]", /could not read/],
  ["cut text", '{"draft":', /could not read/],
]) {
  test(`unreadable, with the exact raw data: ${name}`, async () => {
    const result = await read(session);
    assert.equal(result.state, "unreadable");
    assert.match(result.notices.join(" "), notice);
    assert.equal(result.raw, result.stored);
    assert.ok(!result.shown.includes("divorce"));
  });
}

test("safe notes stay when the draft is held back", async () => {
  const result = await read({ draft: held, answers: { ...boundary, first: "Tess has a canoe.", second: held } });
  assert.equal(result.state, "partial");
  assert.match(result.shown, /canoe/);
  assert.doesNotMatch(result.shown, /divorce/);
});

test("topics match other forms of the word, names and related words", async () => {
  for (const [topic, text] of [
    ["please don't mention his ex Carla", "Carla's dog ate it."], ["his arrest", "The night he got arrested."],
    ["the divorce", "After they separated."], ["José", "Jose was there."], ["her ex-husband", "Her ex came too."], ["drinking", "We got drunk."],
  ]) {
    const result = await read({ answers: { "off-limits": topic, story: text } });
    assert.ok(!result.shown.includes(text), `${topic}: ${text}`);
  }
});

test("a plain no is not a topic", async () => {
  for (const answer of [
    "No", "Nope.", "Nothing, use everything.", "No, I'm good", "Nothing comes to mind", "we’re fine", "I am not sure", "I don't think so",
    "Not that I can think of", "No, it's all fine, thanks!", "Can't think of anything", "Everything's okay to use", "You can use whatever you like", "n/a", "Whatever comes up is fine", "Nah, all good", "No boundaries", "All clear", "Open book", "Fair game", "Doesn't matter", "No limits!", "No boundaries.", "All clear!", "N/A.", "Doesn't matter.",
  ]) {
    const result = await read({ draft: "I'm Dan's best man, and I don't mind.", answers: { "off-limits": answer, story: "We're sure it's a lake." } });
    assert.equal(result.state, "readable", answer);
  }
  assert.doesNotMatch((await read({ draft: held, answers: { "off-limits": "Nothing about the divorce, please" } })).shown, /divorce/);
  assert.doesNotMatch((await read({ draft: "Then Jo came.", answers: { "off-limits": "don't mention Jo" } })).shown, /Then Jo/);
});

test("hidden sources and earlier findings hold a draft back", async () => {
  const base = { answers: boundary, draft: "A blue canoe." };
  assert.match((await read({ ...base, draftOffLimitsMatches: ["divorce"] })).shown, /held back/);
  assert.match((await read({ ...base, storyCards: [card], draftOffLimitsCardIds: ["one"], draftProvenance: [{ paragraph: 1, cardIds: ["one"] }] })).shown, /held back/);
});

for (const draft of [undefined, "My chosen speech."]) {
  test(`all saved styles are shown beside ${draft}`, async () => {
    const result = await read({ draft, answers: null, draftVariants: [{ label: "Warm", speech: "A blue canoe." }, { label: "Light", speech: "Two paddles." }] });
    assert.equal(result.state, "readable");
    assert.deepEqual(result.sections.map(section => section.text), [draft, "A blue canoe.", "Two paddles."].filter(Boolean));
  });
}

test("notes below a full speech stay out of its download", async () => {
  const { sections } = await read({ draft: "My full speech.", answers: { first: "At the lake." }, storyCards: [card] });
  assert.deepEqual(sections.map(({ heading, notesOnly }) => [heading, Boolean(notesOnly)]), [["Your draft", false], ["Your answers", true], ["Your story cards", true]]);
});

const CREATED = Date.now() - 1000;
function withOverlay(draft, revision = "v1") {
  const raw = JSON.stringify({ sessionRevision: "v1", createdAt: CREATED, answers: boundary, draft: "Original." }) + "\r\n";
  const baseIdentity = `v1:${revision}:${CREATED}:${createHash("sha256").update(raw).digest("hex")}`;
  const link = { version: 1, baseIdentity, operationId: "latest", overlayRevision: "revision" };
  const overlay = JSON.stringify({ ...link, baseCreatedAt: CREATED, fields: { draft }, clearRehearsal: true }, null, 2);
  return { raw, overlay, rows: { [POINTER_KEY]: JSON.stringify(link), [OVERLAY_PREFIX + "latest"]: overlay } };
}

test("the latest draft comes from its own row, and the raw file has both", async () => {
  const { raw, overlay, rows } = withOverlay("The newer speech.");
  const result = await read(raw, rows);
  assert.equal(result.sections[0].text, "The newer speech.");
  assert.equal(result.raw, `${raw}\n\n--- Saved draft overlay ---\n${overlay}`);
  const privateDraft = withOverlay(held);
  assert.doesNotMatch((await read(privateDraft.raw, privateDraft.rows)).shown, /divorce|Original/);
});

test("a stale newer row does not replace the saved draft", async () => {
  const { raw, rows } = withOverlay("Stale.", "v0");
  const result = await read(raw, rows);
  assert.equal(result.sections[0].text, "Original.");
  assert.equal(result.raw, raw);
});

/* ---- The 30-day limit of the earlier website ---- */

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

for (const [name, createdAt] of [
  ["30 days old", NOW - 30 * DAY], ["a year old", NOW - 365 * DAY], ["from the future", NOW + DAY], ["with a damaged date", "yesterday"], ["with an empty date", null],
]) {
  test(`writing ${name} stays closed, also in the raw file`, async () => {
    const result = await read({ createdAt, draft: "A blue canoe.", answers: { first: "At the lake." } }, {}, NOW);
    assert.equal(result.state, "expired");
    assert.deepEqual([result.sections, result.raw], [[], null]);
    assert.match(result.notices.join(" "), /30 days/);
  });
}

test("writing inside the limit, or from before dates were saved, opens", async () => {
  for (const createdAt of [NOW - 30 * DAY + 1, NOW, undefined]) {
    assert.equal((await read({ createdAt, draft: "A blue canoe." }, {}, NOW)).state, "readable", String(createdAt));
  }
});

/* ---- Recorded privacy choices ---- */

const recorded = topic => [
  { engineState: { offLimits: [topic] } },
  { answers: { "off-limits": `Leave out ${topic}`, }, offLimitsResolution: { answer: `Leave out ${topic}`, intent: "boundary", topics: [topic] } },
];

test("a recorded topic counts, also when it is a common word", async () => {
  for (const [topic, text] of [
    ["Hope", "Hope danced all night."], ["Work", "He is always at work."], ["his work", "He hated his work."], ["Will", "Then Will arrived."],
    ["Hope Alvarez", "Hope danced all night."], ["the other one", "She chose the other one."], ["his kind words", "Such kind people."],
  ]) {
    for (const session of recorded(topic)) {
      const result = await read({ ...session, draft: text, answers: { ...session.answers, story: text }, storyCards: [{ ...card, anecdote: text }] });
      assert.equal(result.state, "unreadable", topic);
      assert.ok(!result.shown.includes(text), topic);
      assert.match(result.notices.join(" "), /draft was held back/);
    }
  }
});

test("a one-word answer is a topic, also when it is a common word", async () => {
  for (const topic of ["Hope", "Work.", "his work", "Hope and Carla"]) {
    const result = await read({ draft: "Hope left work early.", answers: { "off-limits": topic } });
    assert.match(result.shown, /held back/, topic);
  }
});

test("a recorded finding holds a draft back when no topic can be read", async () => {
  const draft = "A blue canoe.";
  const source = { draftProvenance: [{ paragraph: 1, cardIds: ["one"] }] };
  for (const finding of [
    { draftOffLimitsMatches: ["Hope"] },
    { ...source, draftOffLimitsCardIds: ["one"], draftOffLimitsCardMatches: [{ cardId: "one", topics: [], checkedTopics: [] }] },
    { ...source, draftOffLimitsCardIds: ["one"] },
    { ...source, draftOffLimitsCardMatches: [{ cardId: "one", topics: ["Hope"], checkedTopics: ["Hope"] }] },
  ]) {
    const result = await read({ draft, storyCards: [card], ...finding });
    assert.match(result.shown, /held back/, JSON.stringify(finding));
    assert.ok(!result.shown.includes(draft));
  }
});

test("a topic the speaker allowed again hides nothing", async () => {
  const result = await read({
    draft: "Hope danced.", engineState: { offLimits: ["Hope"] }, offLimitsAllowed: ["Hope"], draftOffLimitsMatches: ["Hope"],
    storyCards: [card], draftProvenance: [{ paragraph: 1, cardIds: ["one"] }], draftOffLimitsCardIds: ["one"],
    draftOffLimitsCardMatches: [{ cardId: "one", topics: ["Hope"], checkedTopics: ["Hope"] }],
  });
  assert.equal(result.state, "readable");
});

test("a draft from a card that this page hides is held back", async () => {
  const cards = { answers: boundary, storyCards: [{ ...card, anecdote: held }] };
  const uses = { provenance: [{ paragraph: 1, cardIds: ["one"] }] };
  const quotes = { quotesUsed: [{ cardId: "one", quote: "Two." }] };
  for (const session of [
    { draft: "A blue canoe.", draftProvenance: uses.provenance }, { draft: "A blue canoe.", draftQuotesUsed: quotes.quotesUsed },
    { draftVariants: [{ label: "Warm", speech: "A blue canoe.", ...uses }] }, { draftVariants: [{ label: "Warm", speech: "A blue canoe.", ...quotes }] },
  ]) assert.doesNotMatch((await read({ ...cards, ...session })).shown, /canoe/);
});

test("each saved style keeps its own findings", async () => {
  for (const finding of [
    { offLimitsMatches: ["Hope"] }, { offLimitsCardIds: ["one"] }, { offLimitsCardMatches: [{ cardId: "one", topics: ["Hope"], checkedTopics: ["Hope"] }] },
  ]) {
    const variant = { label: "Warm", speech: "A blue canoe.", provenance: [{ paragraph: 1, cardIds: ["one"] }], ...finding };
    const result = await read({ draft: "Two paddles.", storyCards: [card], draftVariants: [variant] });
    assert.doesNotMatch(result.shown, /canoe/, JSON.stringify(finding));
    assert.match(result.shown, /held back/);
  }
});

test("an answer that the earlier website hid stays hidden", async () => {
  const text = "He left before the cake.";
  const result = await read({
    answers: { ...boundary, story: text }, draft: "A blue canoe.",
    offLimitsQuarantine: { transcript: [{ index: 0, turn: { role: "speaker", utterance: text }, topics: ["divorce"] }] },
  });
  assert.doesNotMatch(result.shown, /cake/);
  assert.match(result.shown, /Some answers are hidden/);
});

test("damaged writing is not taken for no writing", async () => {
  for (const session of [{ draft: 42 }, { draftVariants: [{ label: "Warm", speech: 42 }] }, { answers: { first: ["At the lake."] } }, { storyCards: [{ ...card, title: 1, anecdote: 2, trait: 3, theme: 4 }] }]) {
    const result = await read(session);
    assert.equal(result.state, "unreadable", JSON.stringify(session));
    assert.equal(result.raw, result.stored);
  }
});

test("a finding on one style closes its copies, its cards and all that uses them", async () => {
  const uses = { provenance: [{ paragraph: 1, cardIds: ["one"] }] };
  const copy = await read({ draft: "A blue canoe.", draftVariants: [{ label: "Warm", speech: "A blue canoe.", offLimitsMatches: ["Hope"] }] });
  assert.equal(copy.state, "unreadable");
  const shared = await read({
    storyCards: [{ id: "one", title: "The dock", anecdote: "She laughed." }], draft: "Two paddles.", draftProvenance: uses.provenance,
    draftVariants: [{ label: "Warm", speech: "A blue canoe.", ...uses, offLimitsCardIds: ["one"] }],
  });
  assert.equal(shared.state, "unreadable");
  assert.doesNotMatch(shared.shown, /paddles|canoe|dock/);
});

test("names count in a sentence with a no, and when they look like small words", async () => {
  for (const [answer, draft] of [
    ["Don't mention Hope", "Hope danced all night."], ["No work", "He is always at work."], ["Don", "Don brought the flowers."],
    ["Please leave out Will", "Then Will walked in."], ["Nothing. Except Don", "Don brought the flowers."],
    ["Don should not be mentioned", "Don arrived early."], ["Will should not be mentioned", "Will arrived early."], ["May should not be mentioned", "May arrived early."],
  ]) assert.match((await read({ draft, answers: { "off-limits": answer } })).shown, /held back/, answer);
  for (const [topic, draft] of [
    ["Uncle Don", "Don brought the flowers."], ["his ex Will", "Will walked in."], ["Don Alvarez", "Then Don sang."],
  ]) assert.match((await read({ draft, engineState: { offLimits: [topic] } })).shown, /held back/, topic);
  assert.equal((await read({ draft: "I will raise a glass.", engineState: { offLimits: ["his ex Will"] } })).sections.length, 1);
});

test("a topic about the honoree counts as a phrase", async () => {
  const session = { context: { honoreeName: "Maya and Jordan" }, engineState: { offLimits: ["Maya's first wedding"] } };
  assert.match((await read({ ...session, draft: "Remember Maya's first wedding in Reno." })).shown, /held back/);
  assert.match((await read({ ...session, draft: "Maya found a canoe." })).shown, /canoe/);
});

test("the people, senses, quotes and titles behind a text count too", async () => {
  const base = { engineState: { offLimits: ["Carla"] }, draft: "She laughed.", draftProvenance: [{ paragraph: 1, cardIds: ["one"] }] };
  for (const field of [{ people: ["Carla"] }, { sensory: ["Carla's scarf"] }, { rawQuotes: ["Carla said no"] }]) {
    const result = await read({ ...base, storyCards: [{ id: "one", title: "The dock", anecdote: "She laughed.", ...field }] });
    assert.doesNotMatch(result.shown, /dock|laughed/, JSON.stringify(field));
  }
  const divorce = { engineState: { offLimits: ["divorce"] } };
  assert.doesNotMatch((await read({ ...divorce, draftTitle: "After the divorce", draft: "That winter was hard." })).shown, /winter/);
  assert.doesNotMatch((await read({ ...divorce, draftVariants: [{ label: "Warm", title: "The divorce", speech: "That winter was hard." }] })).shown, /winter/);
});

test("a hidden card stays closed beside an active copy, and its words in an answer", async () => {
  const dock = { id: "one", title: "The dock", anecdote: "She laughed at the dock." };
  const result = await read({
    engineState: { offLimits: ["divorce"] }, storyCards: [dock], draft: "A blue canoe.", draftProvenance: [{ paragraph: 1, cardIds: ["one"] }],
    answers: { first: "That day she laughed at the dock, alone." },
    offLimitsQuarantine: { storyCards: [{ index: 0, card: dock, topics: ["divorce"], checkedTopics: ["divorce"] }] },
  });
  assert.equal(result.state, "unreadable");
  assert.doesNotMatch(result.shown, /dock|canoe/);
});

test("a damaged privacy record closes the page", async () => {
  for (const damage of [
    { offLimitsQuarantine: "damaged" }, { offLimitsQuarantine: { storyCards: "damaged" } }, { offLimitsQuarantine: { storyCards: [null] } }, { offLimitsQuarantine: { transcript: 7 } },
    { engineState: "damaged" }, { offLimitsAllowed: "Hope" }, { draftOffLimitsMatches: "Hope" }, { draftOffLimitsCardIds: 1 }, { draftProvenance: "one" }, { draftVariants: [{ speech: "Two.", offLimitsCardMatches: {} }] },
  ]) assert.equal((await read({ draft: "A blue canoe.", ...damage })).state, "unreadable", JSON.stringify(damage));
  const { raw, rows } = withOverlay("The newer speech.");
  const key = OVERLAY_PREFIX + "latest";
  const damaged = JSON.stringify({ ...JSON.parse(rows[key]), inheritedSourceQuarantine: "damaged" });
  assert.equal((await read(raw, { ...rows, [key]: damaged })).state, "unreadable");
});

test("a card with the words of a hidden card or answer closes its drafts too", async () => {
  const said = "He left before the cake.";
  for (const offLimitsQuarantine of [
    { storyCards: [{ index: 0, card: { id: "one", title: "Old", anecdote: said }, topics: ["divorce"] }] },
    { storyCards: [{ index: 0, card: { id: "one", title: "Old", anecdote: "x", speakerEdits: { anecdote: said } }, topics: ["divorce"] }] },
    { transcript: [{ index: 0, turn: { role: "speaker", utterance: said }, topics: ["divorce"] }] },
  ]) {
    const result = await read({
      engineState: { offLimits: ["divorce"] }, storyCards: [{ id: "two", title: "Party", anecdote: said }],
      offLimitsQuarantine, draft: "A blue canoe.", draftProvenance: [{ paragraph: 1, cardIds: ["two"] }],
    });
    assert.doesNotMatch(result.shown, /canoe|cake/);
  }
});
