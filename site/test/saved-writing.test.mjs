import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { OVERLAY_PREFIX, POINTER_KEY, SESSION_KEY, readSavedWriting } from "../src/js/saved-writing.js";

const card = { id: "one", title: "The table", anecdote: "Tess brought two chairs.", trait: "Kind", theme: "Welcome" };
const boundary = { "off-limits": "divorce" };
const held = "We talked about the divorce.";

// Offers getItem only, so a write would throw and end as "unreadable".
async function read(session, rows = {}) {
  const raw = typeof session === "string" ? session : JSON.stringify(session);
  const stored = { [SESSION_KEY]: raw, ...rows };
  const result = await readSavedWriting({ getItem: key => stored[key] ?? null });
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
    "Not that I can think of", "No, it's all fine, thanks!", "Can't think of anything", "Everything's okay to use", "You can use whatever you like", "n/a", "Whatever comes up is fine", "Nah, all good",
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

function withOverlay(draft, revision = "v1") {
  const raw = JSON.stringify({ sessionRevision: "v1", createdAt: 1, answers: boundary, draft: "Original." }) + "\r\n";
  const baseIdentity = `v1:${revision}:1:${createHash("sha256").update(raw).digest("hex")}`;
  const link = { version: 1, baseIdentity, operationId: "latest", overlayRevision: "revision" };
  const overlay = JSON.stringify({ ...link, baseCreatedAt: 1, fields: { draft }, clearRehearsal: true }, null, 2);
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
