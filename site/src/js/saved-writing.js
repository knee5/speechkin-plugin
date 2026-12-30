// Reads writing that the earlier website left in this browser.
// It only ever calls getItem: nothing here may change or clear a stored byte.

export const SESSION_KEY = "speechkin:v0-session";
export const POINTER_KEY = "speechkin:v0-draft-overlay-pointer";
export const OVERLAY_PREFIX = "speechkin:v0-draft-overlay-op:";

// The earlier website put this sentence in place of a hidden answer.
const REDACTED = "This part was removed after you set a boundary.";

// The earlier website promised to keep writing for 30 days, and closed a row with a damaged date.
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const isExpired = (createdAt, now) => createdAt !== undefined
  && (!Number.isFinite(createdAt) || createdAt > now + CLOCK_SKEW_MS || now - createdAt >= RETENTION_MS);

const DRAFT_FIELDS = [
  "draft", "draftTitle", "draftProvider", "draftQuotesUsed", "draftProvenance", "draftVariants",
  "selectedDraftDirection", "draftDegraded", "draftFailedDirections", "draftUnsupportedClaims",
  "draftOffLimitsMatches", "draftOffLimitsCardIds", "draftOffLimitsCardMatches", "draftFallbackReason",
  "draftGroundingVerified", "draftAccess", "draftSealed",
];

const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const hasText = value => typeof value === "string" && value.trim() !== "";

// Damage in the topics must stop the page, because it could show a private one.
function strictList(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error("Invalid list");
  return value;
}

/* ---- Topics the speaker marked as off-limits ---- */

// Words that say nothing about a topic.
const FILLER_WORDS = new Set((
  "a an and any anything are about all also as at avoid be been being bit but by can cannot could did do does don dont " +
  "down else ever every everything fine for from get go good got had has have he her hers him his how i if in into is it its " +
  "joke jokes just keep know leave let like limit limits lot made make maybe me mention mentioned mentioning more much " +
  "my never nice no none nope not nothing of off ok okay on one only or other our out over part please prefer probably " +
  "really refer s say saying she should skip so some something speak speech still stories story stuff t talk talking than " +
  "that the their them then there these they thing things think this those time times to toast too topic topics touch up " +
  "us use used very want was we wedding were what when where which who whole why will with without would yes you your first last"
).split(" "));

// Words that are part of a plain "no" more often than they name a topic, but can also be a name: Hope, Work.
const AMBIGUOUS_WORDS = new Set((
  "above absolutely actually after again against already although always am another around away back because before below between " +
  "both bring brought ca cannot come comes completely consider course days during each either enough even except feel few find " +
  "further glad guess happy here hers herself himself honest honestly hope idea itself kind least less long lots many may might mind " +
  "must myself nah need needs neither new next now obviously often old open other ought ours ourselves people person perhaps pretty private " +
  "problem put quite rather real right same see seem sensitive since somebody someone sorry still such sure take tell thank thanks think thought " +
  "though through totally true try under until upon useful using wants way well while whom whose wo wonderful whatever whenever wherever whoever anybody anyone anywhere nobody nowhere somewhere words work works worry write wrong yeah yet yourself"
).split(" "));

// An answer with one of these is a "no", unless another word names a topic.
const NO_TOPIC = /\b(?:no|nope|nah|none|not|nothing|nobody|never|na|fine|good|ok|okay|all|any|anything|everything|whatever|sure|thanks?|yes|yeah)\b/;

// The most common private topics, in the other words people use for them.
const RELATED = [
  "divorce divorced split separated separation ex exwife exhusband annulled",
  "death died die dies dead dying passed funeral grave",
  "drinking drink drinks drank drunk alcohol alcoholic booze rehab sober",
  "drugs drug addiction addict addicted overdose rehab",
  "illness ill sick cancer disease diagnosis hospital chemo",
  "affair cheated cheating unfaithful",
  "arrest arrested jail prison police",
  "miscarriage infertility ivf pregnancy",
  "ex exgirlfriend exboyfriend exwife exhusband",
].map(line => new Set(line.split(" ").map(stem)));

function stem(word) {
  const base = word.length > 4 ? word.replace(/(?:ing|ied|ies|ed|es|e|s|y)$/, "") : word.replace(/^(..+)s$/, "$1");
  return base.replace(/([bcdfghjklmnpqrstvwxz])\1$/, "$1");
}

const plain = text => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/n[’']t\b/g, " not").replace(/[’'](?:s|m|re|ve|ll|d)\b/g, "").replace(/\bex[- ](?=\p{L})/gu, "ex ");
const words = text => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];

const isFiller = word => FILLER_WORDS.has(word) || /^[a-z]$/.test(word);
const isDistinctive = word => !isFiller(word) && !AMBIGUOUS_WORDS.has(word);
const topicKey = topic => words(topic).join(" ");

/** The topics as saved, without the ones the speaker allowed again. */
function topicsOf(session) {
  const allowed = new Set(strictList(session.offLimitsAllowed).map(topicKey));
  const active = topics => strictList(topics).filter(topic => topicKey(topic) && !allowed.has(topicKey(topic)));
  const answer = session.answers?.["off-limits"];
  if (answer != null && typeof answer !== "string") throw new Error("Invalid topic");
  const resolution = session.offLimitsResolution;
  const resolved = resolution && answer !== undefined && resolution.answer === answer;
  // A free answer can be a plain "no". A topic that the earlier website recorded never is.
  const saidNo = NO_TOPIC.test(plain(answer ?? ""));
  const free = resolved ? [] : (answer ?? "").split(/[,;\n]|\band\b|\bor\b/i)
    .filter(topic => words(topic).some(word => isDistinctive(word) || (!saidNo && !isFiller(word))));
  return { topics: [...(resolved ? active(resolution.topics) : []), ...active(free), ...active(session.engineState?.offLimits)], active };
}

// One word of a topic is enough to hide a text. That can hide too much, and
// the notices say so, but it does not show a private name.
function makeMatcher(topics, honoreeName) {
  const known = new Set(words(typeof honoreeName === "string" ? honoreeName : ""));
  const stems = new Set();
  const uncased = [];
  const phrases = [];
  for (const topic of topics) {
    const all = words(topic);
    // "Hope Alvarez" counts for both names, "how he always drinks" only for the drinks.
    const names = new Set((topic.match(/\p{Lu}[\p{L}\p{M}]*/gu) ?? []).flatMap(words));
    const distinctive = all.filter(isDistinctive);
    const telling = all.filter(word => isDistinctive(word) || (!isFiller(word) && (!distinctive.length || names.has(word))));
    if (!telling.length) phrases.push(` ${all.join(" ")} `);
    for (const word of telling) {
      if (known.has(word)) continue;
      stems.add(stem(word));
      if (/[^\p{Script=Latin}\p{N}]/u.test(word)) uncased.push(word);
    }
  }
  for (const group of RELATED) if ([...stems].some(word => group.has(word))) group.forEach(word => stems.add(word));
  return text => {
    const all = words(text);
    return all.some(word => stems.has(stem(word)))
      || uncased.some(word => plain(text).includes(word))
      || phrases.some(phrase => ` ${all.join(" ")} `.includes(phrase));
  };
}

/* ---- The latest draft, which can sit in a second row ---- */

async function sha256(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function parseRecord(raw) {
  try {
    const value = JSON.parse(raw ?? "null");
    return isRecord(value) && value.version === 1 ? value : null;
  } catch {
    return null;
  }
}

function readRows(storage) {
  const raw = storage.getItem(SESSION_KEY);
  const pointer = raw === null ? null : parseRecord(storage.getItem(POINTER_KEY));
  const id = pointer?.operationId;
  const overlayRaw = typeof id === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(id)
    ? storage.getItem(OVERLAY_PREFIX + id) : null;
  return { raw, pointer, overlayRaw };
}

async function currentOverlay(session, { raw, pointer, overlayRaw }) {
  const overlay = parseRecord(overlayRaw);
  if (!pointer || !overlay || !hasText(session.sessionRevision) || !Number.isFinite(session.createdAt)) return null;
  const identity = `v1:${session.sessionRevision}:${session.createdAt}:${await sha256(raw)}`;
  const matches = pointer.baseIdentity === identity && overlay.baseIdentity === identity
    && overlay.operationId === pointer.operationId && overlay.overlayRevision === pointer.overlayRevision
    && overlay.baseCreatedAt === session.createdAt
    && isRecord(overlay.fields) && hasText(overlay.fields.draft);
  return matches ? overlay : null;
}

/* ---- The page content ---- */

/**
 * @returns {Promise<{state: "none"|"readable"|"partial"|"unreadable"|"expired",
 *   sections: {heading: string, text: string, private?: boolean, notesOnly?: boolean}[], notices: string[], raw: string|null}>}
 */
export async function readSavedWriting(storage, now = Date.now()) {
  let raw = null;
  try {
    // Read every row before the first wait, so another tab cannot mix two versions.
    const rows = readRows(storage);
    raw = rows.raw;
    if (raw === null) return { state: "none", sections: [], notices: [], raw };
    const base = JSON.parse(raw);
    if (!isRecord(base)) throw new Error("Invalid session");
    if (isExpired(base.createdAt, now)) {
      return {
        state: "expired", sections: [], raw: null,
        notices: ["This writing is past the 30 days that the earlier website kept it, so it stays closed. This page has not changed or deleted your stored data."],
      };
    }
    const overlay = await currentOverlay(base, rows);
    if (!overlay) return describe(base, [], raw);
    const session = { ...base };
    for (const name of DRAFT_FIELDS) {
      delete session[name];
      if (overlay.fields[name] !== undefined) session[name] = overlay.fields[name];
    }
    const inherited = strictList(overlay.inheritedSourceQuarantine?.cardIds);
    return describe(session, inherited, `${raw}\n\n--- Saved draft overlay ---\n${rows.overlayRaw}`);
  } catch {
    return {
      state: "unreadable", sections: [], raw,
      notices: ["This browser could not read the saved data. Your stored data has not been changed."],
    };
  }
}

function describe(session, inheritedCardIds, raw) {
  const sections = [];
  const notices = [];
  let damaged = false;
  const list = value => {
    if (value == null) return [];
    if (!Array.isArray(value)) { damaged = true; return []; }
    const records = value.filter(isRecord);
    if (records.length !== value.length) damaged = true;
    return records;
  };

  const answersById = session.answers ?? {};
  if (!isRecord(answersById)) throw new Error("Invalid answers");
  const { topics, active } = topicsOf(session);
  const isPrivate = makeMatcher(topics, session.context?.honoreeName);

  // Never show the hidden originals. Only count them.
  const hidden = session.offLimitsQuarantine ?? {};
  const cards = list(session.storyCards);
  const activeIds = new Set(cards.map(card => card.id));
  const hiddenCards = new Set(list(hidden.storyCards).map(entry => entry.card?.id).filter(id => !activeIds.has(id)));
  const hiddenAnswers = new Set(list(hidden.transcript).map(entry => entry.turn?.utterance).filter(hasText));

  // A recorded finding counts until the speaker allows each of its topics again.
  const foundCards = (ids, matches) => {
    const findings = strictList(matches);
    const allowed = id => findings.some(match => match.cardId === id)
      && !findings.some(match => match.cardId === id && active(match.topics).length);
    return [...strictList(ids).filter(id => !allowed(id)), ...findings.filter(match => active(match.topics).length).map(match => match.cardId)];
  };
  for (const id of [...inheritedCardIds, ...foundCards(session.draftOffLimitsCardIds, session.draftOffLimitsCardMatches)]) hiddenCards.add(id);

  // The cards come first, because a draft from a hidden card is private too.
  const text = value => {
    if (value != null && typeof value !== "string") damaged = true;
    return hasText(value) ? value : "";
  };
  const cardTexts = [];
  for (const card of cards) {
    const edits = card.speakerEdits;
    const cardText = [card.title, edits?.anecdote ?? card.anecdote, edits?.trait ?? card.trait, edits?.theme ?? card.theme]
      .map(text).filter(Boolean).join("\n");
    // The words before an edit can be the source of a draft.
    if (isPrivate([cardText, card.anecdote, card.trait, card.theme, ...strictList(card.rawQuotes)].filter(hasText).join("\n"))) hiddenCards.add(card.id);
    if (cardText && card.status !== "discarded" && !hiddenCards.has(card.id)) cardTexts.push(cardText);
  }

  const held = (speech, matches, provenance, quotes, ownCards = []) => {
    const isHidden = id => hiddenCards.has(id) || ownCards.includes(id);
    return isPrivate(speech) || active(matches).length > 0
      || strictList(provenance).some(entry => strictList(entry.cardIds).some(isHidden))
      || strictList(quotes).some(quote => isHidden(quote.cardId));
  };

  const preview = session.draftAccess === "preview";
  let heldBack = false;
  let draft = "";
  if (text(session.draft)) {
    if (held(session.draft, session.draftOffLimitsMatches, session.draftProvenance, session.draftQuotesUsed)) heldBack = true;
    else draft = session.draft;
  }
  if (preview || (!session.draft && session.draftSealed)) notices.push("The full draft cannot be opened here.");
  if (draft) sections.push({ heading: preview ? "Draft opening" : "Your draft", text: draft });
  for (const variant of list(session.draftVariants)) {
    if (!hasText(variant.speech) || variant.speech === session.draft) continue;
    if (held(variant.speech, variant.offLimitsMatches, variant.provenance, variant.quotesUsed,
      foundCards(variant.offLimitsCardIds, variant.offLimitsCardMatches))) { heldBack = true; continue; }
    const label = hasText(variant.label) && !isPrivate(variant.label) ? variant.label : "Another draft";
    sections.push({ heading: label, text: variant.speech });
  }
  if (heldBack) notices.push("A draft was held back because it may name a topic you marked as off-limits.");

  // Below a full speech, the notes are shown but stay out of its text download.
  const notesOnly = !preview && Boolean(draft);
  const answers = [
    ...Object.entries(answersById).filter(([id]) => id !== "off-limits").map(([, answer]) => answer),
    ...list(session.transcript).filter(turn => turn.role === "speaker" && turn.phase !== "SAFETY").map(turn => turn.utterance),
    ...list(session.addedStories).map(story => story.answer),
  ].map(text).filter(Boolean);
  const visible = answers.filter(answer => answer !== REDACTED && !hiddenAnswers.has(answer) && !isPrivate(answer));
  if (visible.length !== answers.length) notices.push("Some answers are hidden to respect your off-limits topics.");
  if (visible.length) sections.push({ notesOnly, private: true, heading: "Your answers", text: [...new Set(visible)].join("\n\n") });

  if (cardTexts.length) sections.push({ notesOnly, private: true, heading: "Your story cards", text: cardTexts.join("\n\n") });
  if (hiddenCards.size) notices.push(hiddenCards.size === 1 ? "One story card is hidden." : `${hiddenCards.size} story cards are hidden.`);
  if (damaged) notices.push("Part of the saved data could not be read. The raw file below has all of it.");

  if (topics.length && sections.length) {
    notices.push("You marked topics as off-limits. This page finds them by their words and can miss one, so read the text before you share it.");
  }

  const state = !sections.length ? (notices.length ? "unreadable" : "none") : notices.length ? "partial" : "readable";
  return { state, sections, notices, raw };
}
