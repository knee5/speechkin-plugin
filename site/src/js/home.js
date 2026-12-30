const skill = JSON.parse(document.getElementById("skill").textContent);
const status = document.getElementById("copy-status");
const fallback = document.getElementById("copy-fallback");

document.getElementById("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(skill);
    status.textContent = "Copied. Paste it into a new chat, press Send, and it asks its first question.";
  } catch {
    fallback.value = skill;
    fallback.hidden = false;
    fallback.focus();
    fallback.select();
    status.textContent = "Copy the selected text, paste it into a new chat, and press Send.";
  }
});

async function showSavedLink() {
  try {
    // Loaded apart from the copy button, so an old browser can still copy.
    const { readSavedWriting } = await import("./saved-writing.js");
    const { state } = await readSavedWriting({ getItem: key => window.localStorage.getItem(key) });
    document.getElementById("saved-link").classList.toggle("show", state !== "none" && state !== "expired");
  } catch { /* No link when the browser blocks storage. */ }
}
let queue = showSavedLink();
window.addEventListener("storage", () => { queue = queue.then(showSavedLink); });
