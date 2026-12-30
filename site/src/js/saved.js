import { readSavedWriting } from "./saved-writing.js";

const $ = id => document.getElementById(id);
const storage = { getItem: key => window.localStorage.getItem(key) };
let shown;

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
  $("raw").hidden = result.raw === null;
  $("status").textContent = "";
  $("saved").hidden = false;
}

$("copy-text").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(exportText(shown));
    $("status").textContent = "Copied.";
  } catch {
    $("status").textContent = "Select the text below and copy it, or download the text file.";
  }
});
$("download-text").addEventListener("click", () => download(exportText(shown), "speechkin.txt"));
$("download-raw").addEventListener("click", () => download(shown.raw, "speechkin-saved-data.txt"));

const first = await readSavedWriting(storage);
if (first.state === "none") location.replace("/");
else {
  show(first);
  window.addEventListener("storage", async () => {
    const next = await readSavedWriting(storage);
    // Another tab can clear or damage the row while the reader still copies from it.
    if (next.state !== "none" && next.state !== "unreadable") show(next);
  });
}
