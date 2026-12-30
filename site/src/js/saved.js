import { readSavedWriting } from "./saved-writing.js";

const $ = id => document.getElementById(id);
const storage = { getItem: key => window.localStorage.getItem(key) };
let shown;
let queue;

function download(text, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function element(name, text, className) {
  const node = document.createElement(name);
  node.textContent = text; // Saved writing is text, never markup.
  if (className) node.className = className;
  return node;
}

// The text for "Copy" and "Download .txt": the speech, or the notes when there is no full speech.
function exportText({ sections }) {
  const main = sections.filter(section => !section.notesOnly);
  return main.map(section => main.length === 1 ? section.text : `${section.heading}\n${section.text}`).join("\n\n");
}

function show(result) {
  shown = result;
  $("notices").replaceChildren(...result.notices.map(notice => element("p", notice)));
  $("writing").replaceChildren(...result.sections.map(({ heading, text }) => {
    const section = document.createElement("section");
    section.append(element("h2", heading), element("div", text, "saved-text"));
    return section;
  }));
  $("text-actions").hidden = !exportText(result);
  $("text-note").hidden = !result.sections.some(section => section.private && !section.notesOnly);
  $("raw").hidden = result.raw === null;
  $("status").textContent = "";
  $("saved").hidden = false;
}

// Another tab, or the 30-day limit, can close writing that this page still shows.
// One read at a time, so a click always exports what the last read allows.
function refresh() {
  queue = queue.then(async () => {
    const next = await readSavedWriting(storage);
    // Keep the last copy on the page when another tab clears the row.
    if (next.state !== "none" && JSON.stringify(next) !== JSON.stringify(shown)) show(next);
  });
  return queue;
}

async function latest() {
  let last;
  do await (last = refresh()); while (last !== queue); // A change during the read asks for one more.
}

$("copy-text").addEventListener("click", async () => {
  await latest();
  const text = exportText(shown);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    $("status").textContent = "Copied.";
  } catch {
    $("status").textContent = "Select the text below and copy it, or download the text file.";
  }
});
$("download-text").addEventListener("click", async () => {
  await latest();
  const text = exportText(shown);
  if (text) download(text, "speechkin.txt");
});
$("download-raw").addEventListener("click", async () => {
  await latest();
  if (shown.raw !== null) download(shown.raw, "speechkin-saved-data.txt");
});

const first = await readSavedWriting(storage);
if (first.state === "none") location.replace("/");
else {
  show(first);
  queue = Promise.resolve();
  window.addEventListener("storage", refresh);
  window.addEventListener("pageshow", refresh); // The back button can bring back an old page.
}
