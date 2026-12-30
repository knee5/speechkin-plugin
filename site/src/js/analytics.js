// Vercel Web Analytics counts page visits. Old links can hold private values in
// their query, so only plain campaign tags are kept.
const KEEP = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref"];
window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
window.va("beforeSend", event => {
  try {
    const url = new URL(event.url);
    const query = new URLSearchParams();
    for (const name of KEEP) {
      const value = url.searchParams.get(name);
      if (value && /^[\w.-]{1,64}$/.test(value)) query.set(name, value);
    }
    const kept = query.toString();
    return { ...event, url: url.origin + url.pathname + (kept && `?${kept}`) };
  } catch {
    return null;
  }
});
