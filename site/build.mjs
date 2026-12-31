// Writes the whole site to site/dist/. Run: node build.mjs
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import MarkdownIt from "markdown-it";

const SITE = import.meta.dirname;
const REPO = dirname(SITE);
const DIST = join(SITE, "dist");
const ORIGIN = "https://speechkin.com";
const GITHUB = "https://github.com/knee5/speechkin-plugin";
const UPDATED = "2026-12-30"; // The date for pages that are not guides, in the sitemap.

const read = (...path) => readFileSync(join(...path), "utf8");
const md = new MarkdownIt({ html: false, linkify: false, typographer: true });
const esc = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const json = data => JSON.stringify(data).replace(/</g, "\\u003c");
const check = (ok, message) => { if (!ok) throw new Error(message); };

function write(path, content) {
  mkdirSync(dirname(join(DIST, path)), { recursive: true });
  writeFileSync(join(DIST, path), content);
}

/* ---- The plugin: always the files of this repository ---- */

execFileSync(join(REPO, "build.sh"), { stdio: "inherit" });
rmSync(DIST, { recursive: true, force: true });
cpSync(join(REPO, "dist"), join(DIST, "downloads"), { recursive: true });
const skill = read(REPO, "skills/write-speech/SKILL.md");
write("downloads/SKILL.md", skill);

const readme = read(REPO, "README.md");
const install = readme.split("\n## Install\n")[1]?.split("\n## ")[0] ?? "";
const apps = ["ChatGPT", "Claude", "Gemini", "Grok"].map(name => {
  const match = install.match(new RegExp(`\\*\\*${name}\\*\\* · \`([\\w-]+\\.zip)\`\\n((?:\\d+\\. .+\\n?)+)`));
  check(match, `README.md has no install steps for ${name}`);
  check(readdirSync(join(DIST, "downloads")).includes(match[1]), `build.sh made no ${match[1]}`);
  return { name, id: name.toLowerCase(), file: match[1], steps: match[2].trim().split("\n").map(line => line.replace(/^\d+\. /, "")) };
});

/* ---- Page frame ---- */

for (const path of ["fonts", "js", "style.css", "icon.svg", "favicon.ico", "share.png", "apple-touch-icon.png"]) {
  cpSync(join(SITE, "src", path), join(DIST, path), { recursive: true });
}

const mark = `<svg viewBox="0 0 64 64" width="36" height="36" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#181b25"/><path d="M43 20c-3-3-7-5-12-5-7 0-12 4-12 10 0 7 6 9 12 11 5 2 8 3 8 7 0 3-3 5-8 5-5 0-9-2-12-5" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>`;

function page({ path, title, description, type = "website", index = true, data, script, nav = "", main }) {
  const url = ORIGIN + path;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">\n` : ""}${index ? `<link rel="canonical" href="${url}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Speechkin">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${ORIGIN}/share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Speechkin: You remember the moment. Speechkin helps you tell it.">
<meta name="twitter:card" content="summary_large_image">` : `<meta name="robots" content="noindex, nofollow">`}
<meta name="theme-color" content="#f6f5f2">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/fraunces-latin-600-normal.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="/style.css">
${data ? `<script type="application/ld+json">${json(data)}</script>\n` : ""}<script defer src="/js/analytics.js"></script>
<script defer src="/_vercel/insights/script.js"></script>
${script ? `<script type="module" src="/js/${script}"></script>\n` : ""}</head>
<body>
<a class="skip" href="#main">Skip to main content</a>
<header class="wide">
<a class="brand" href="/">${mark} Speechkin</a>
<nav aria-label="Main">${nav}<a href="/blog">Guides</a></nav>
</header>
<main id="main" tabindex="-1">
${main}
</main>
<footer class="wide">
<nav aria-label="Footer"><a href="/blog">Guides</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="${GITHUB}">GitHub</a></nav>
</footer>
</body>
</html>
`;
}

/* ---- Structured data ---- */

const organization = { "@type": "Organization", "@id": `${ORIGIN}/#organization`, name: "Speechkin", url: `${ORIGIN}/`, logo: `${ORIGIN}/icon.svg` };
const graph = (...nodes) => ({ "@context": "https://schema.org", "@graph": nodes });
const questions = faq => faq.map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } }));

/* ---- Home ---- */

// The words come straight from the published test run, never from a copy.
const run = read(REPO, "examples/birthday.md");
const turns = run.split(/\*\*(?:Speaker|App):\*\* /).slice(1).map(turn => turn.trim());
const asked = turns.findIndex(turn => turn.endsWith("What happened when you found out it was cake?"));
const example = [["The memory", turns[asked - 1]], ["Speechkin asks", turns[asked]], ["The detail", turns[asked + 1]]];
const [, draft, time] = turns.at(-1).match(/^([\s\S]+?)\n\nLength: .* = \d+ words, (about \d+ seconds)/) ?? [];
check(asked > 0 && draft, "examples/birthday.md has another shape");

const homeDescription = "Speechkin is a free plugin for the AI app you already use. It interviews you, writes your speech from your own words, and helps you practice it. For any speech, from a wedding toast to a keynote.";

write("index.html", page({
  path: "/",
  title: "Speechkin | Free speech writing plugin for your AI app",
  description: homeDescription,
  script: "home.js",
  nav: `<a id="saved-link" href="/saved">Saved writing</a>`,
  data: graph(
    organization,
    { "@type": "WebSite", "@id": `${ORIGIN}/#website`, name: "Speechkin", url: `${ORIGIN}/`, inLanguage: "en-US", publisher: { "@id": organization["@id"] } },
    { "@type": "WebApplication", name: "Speechkin", url: `${ORIGIN}/`, applicationCategory: "LifestyleApplication", operatingSystem: "Web", isAccessibleForFree: true, description: homeDescription, publisher: { "@id": organization["@id"] } },
  ),
  main: `<div class="wide hero" id="plugin">
<section>
<h1>You remember the moment. <em>Speechkin helps you tell it.</em></h1>
<p class="lead">Free instructions for ChatGPT, Claude, Gemini or Grok. They interview you, one question at a time, write your speech from your own words, and help you practice it. For a toast, a eulogy, a pitch, a keynote or any other speech.</p>
<div class="copy">
<button type="button" id="copy" class="button">Copy the instructions</button>
<p id="copy-status" role="status">Paste them into a new chat in ChatGPT, Claude, Gemini or Grok and press Send. You install nothing.</p>
<textarea id="copy-fallback" readonly hidden rows="6" aria-label="Speechkin instructions"></textarea>
<noscript><p><a href="/downloads/SKILL.md">Open the instructions as text</a></p></noscript>
<p class="phone-only"><a href="#install">Steps to install it on a computer</a></p>
</div>
</section>
<section id="install">
<h2>Add it to your AI app</h2>
<fieldset class="apps">
<legend class="hidden">Choose your AI app</legend>
${apps.map((app, i) => `<input type="radio" name="app" id="app-${app.id}" class="hidden"${i ? "" : " checked"}><label for="app-${app.id}">${app.name}</label>`).join("\n")}
<div class="panels">
${apps.map(app => `<div class="panel" id="panel-${app.id}">
<a class="button" href="/downloads/${app.file}" download>Download for ${app.name}</a>
<ol>
${app.steps.map(step => `<li>${md.renderInline(step)}</li>`).join("\n")}
</ol>
</div>`).join("\n")}
</div>
</fieldset>
<p class="small">The upload needs a computer and a plan that includes plugins or skills. If you do not see that menu, use Copy the instructions instead.</p>
</section>
</div>

<section class="wide proof" aria-labelledby="example">
<div>
<h2 id="example">One question found the best lines</h2>
<p class="small">Invented speaker, real test run. Some turns are left out. <a href="${GITHUB}/blob/main/examples/birthday.md">Read the full conversation</a></p>
<dl class="chat">
${example.map(([label, text]) => `<div${label === "Speechkin asks" ? ` class="app"` : ""}><dt>${label}</dt><dd>${esc(text)}</dd></div>`).join("\n")}
</dl>
</div>
<figure>
<figcaption>The finished draft <span>${time[0].toUpperCase()}${time.slice(1)}</span></figcaption>
<blockquote>
${draft.split("\n\n").map(p => `<p>${esc(p)}</p>`).join("\n")}
</blockquote>
</figure>
</section>

<section class="wide points" aria-label="How it works">
<div><h2>It asks until it finds the good part</h2><p>One question at a time. For a big talk, ask it to go deep.</p></div>
<div><h2>It works from what you tell it</h2><p>It is told to invent nothing and to leave out the topics you name. An AI app can still make mistakes, so check each name, date and quote.</p></div>
<div><h2>It helps you practice</h2><p>It marks the pauses and the words to stress, fits the length to your own pace, and gives feedback on a practice run. If your app cannot hear or see it, you get a way to check it yourself.</p></div>
</section>

<div class="founder">
<p>I built Speechkin when my own toast was coming up, at my sister's wedding. It is the tool I needed and could not find.</p>
<p><em>Clevin</em></p>
</div>
<script type="application/json" id="skill">${json(skill)}</script>`,
}));

/* ---- Guides ---- */

const guides = readdirSync(join(SITE, "content/guides")).filter(name => name.endsWith(".md")).map(name => {
  const [, head, body] = read(SITE, "content/guides", name).match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/) ?? [];
  check(head, `${name} has no front matter`);
  const guide = JSON.parse(head);
  check(`${guide.slug}.md` === name, `${name} has another slug`);
  for (const field of ["title", "meta_description", "created"]) check(guide[field], `${name} has no ${field}`);
  return { ...guide, faq: guide.faq ?? [], html: md.render(body.replace(`# ${guide.title}\n`, "")) };
}).sort((a, b) => b.created.localeCompare(a.created) || a.slug.localeCompare(b.slug));

const day = date => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
const faqList = faq => `<dl class="faq">\n${faq.map(({ question, answer }) => `<div><dt>${esc(question)}</dt><dd>${esc(answer)}</dd></div>`).join("\n")}\n</dl>`;

write("blog.html", page({
  path: "/blog",
  title: "Wedding speech guides | Free Speechkin plugin",
  description: "Find a story for your wedding toast and turn it into a speech with the free Speechkin plugin for your AI app.",
  main: `<div class="narrow">
<h1>Wedding speech guides</h1>
<p class="lead">Practical, human guides for finding the story, shaping the toast, and sounding like yourself at the mic.</p>
<ul class="guides">
${guides.map(guide => `<li><h2><a href="/blog/${guide.slug}">${esc(guide.title)}</a></h2><p>${esc(guide.meta_description)}</p></li>`).join("\n")}
</ul>
<p>Do you plan weddings? <a href="/for-planners">Send Speechkin to your speakers</a>.</p>
</div>`,
}));

for (const guide of guides) {
  const url = `${ORIGIN}/blog/${guide.slug}`;
  const nodes = [
    {
      "@type": "Article", "@id": `${url}#article`, headline: guide.title, description: guide.meta_description,
      datePublished: guide.created, dateModified: guide.modified ?? guide.created, inLanguage: "en-US", mainEntityOfPage: url, url,
      image: `${ORIGIN}/share.png`, keywords: [guide.target_keyword, ...guide.secondary_keywords].join(", "),
      author: organization, publisher: organization,
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [["Speechkin", `${ORIGIN}/`], ["Guides", `${ORIGIN}/blog`], [guide.title, url]]
        .map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
    },
  ];
  if (guide.faq.length) nodes.push({ "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: questions(guide.faq) });
  write(`blog/${guide.slug}.html`, page({
    path: `/blog/${guide.slug}`, title: guide.title, description: guide.meta_description, type: "article", data: graph(...nodes),
    main: `<article class="narrow prose">
<p class="small"><time datetime="${guide.created}">${day(guide.created)}</time></p>
<h1>${esc(guide.title)}</h1>
<p class="lead">${esc(guide.meta_description)}</p>
${guide.html}
${guide.faq.length ? `<h2>Common questions</h2>\n${faqList(guide.faq)}` : ""}
<aside class="next"><p>You remember the moment. Speechkin helps you tell it.</p><a class="button" href="/">Get the free plugin</a></aside>
</article>`,
  }));
}

/* ---- Planners, legal, saved writing, 404 ---- */

const planners = JSON.parse(read(SITE, "content/planners.json"));
write("for-planners.html", page({
  path: "/for-planners", title: planners.title, description: planners.description,
  data: graph(
    { "@type": "WebSite", "@id": `${ORIGIN}/#website`, name: "Speechkin", url: `${ORIGIN}/` },
    {
      "@type": ["WebPage", "FAQPage"], "@id": `${ORIGIN}/for-planners#webpage`, url: `${ORIGIN}/for-planners`, name: planners.title,
      description: planners.description, inLanguage: "en-US", isPartOf: { "@id": `${ORIGIN}/#website` },
      audience: { "@type": "BusinessAudience", audienceType: "Wedding planners, officiants, and venues" }, mainEntity: questions(planners.faq),
    },
  ),
  main: `<article class="narrow prose">
<p class="small">For wedding planners, officiants, and venues</p>
<h1>A calm start for nervous wedding speakers.</h1>
<p class="lead">Send a best man, maid of honor, parent or friend the free Speechkin plugin. It helps them turn a memory of the couple into a toast in their own words.</p>
<p><a class="button" href="/">Get the free plugin</a></p>
<h2>The link to send</h2>
<p><a href="/">speechkin.com</a></p>
<h2>How to use it</h2>
<ol>
${planners.steps.map(step => `<li>${esc(step)}</li>`).join("\n")}
</ol>
<h2>Common questions</h2>
${faqList(planners.faq)}
<p>For anything else, email <a href="mailto:support@speechkin.com">support@speechkin.com</a>.</p>
</article>`,
}));

for (const [path, title, description] of [
  ["privacy", "Privacy Notice | Speechkin", "Where your speech stays and what this website records."],
  ["terms", "Terms | Speechkin", "Using the free Speechkin plugin and this website."],
]) {
  write(`${path}.html`, page({
    path: `/${path}`, title, description, main: `<article class="narrow prose">\n${read(SITE, "content", `${path}.html`)}</article>`,
  }));
}

write("saved.html", page({
  path: "/saved", title: "Saved writing | Speechkin", index: false, script: "saved.js",
  main: `<div class="narrow">
<h1>Your saved writing</h1>
<noscript><p>This page needs JavaScript to read the writing in this browser. Your stored data has not been changed.</p></noscript>
<div id="saved" hidden>
<div id="notices"></div>
<div id="text-actions" class="actions">
<button type="button" id="copy-text" class="button">Copy text</button>
<button type="button" id="download-text" class="button light">Download .txt</button>
</div>
<p id="text-note" class="small" hidden>The text includes your answers and story cards. Read it before you share it.</p>
<p id="status" class="small" role="status"></p>
<div id="writing"></div>
<section id="raw">
<h2>Original browser data</h2>
<p id="raw-note">This file may contain hidden stories and private details. Keep it private.</p>
<button type="button" id="download-raw" class="link" aria-describedby="raw-note">Download raw saved data</button>
</section>
</div>
</div>`,
}));

write("404.html", page({
  path: "/404", title: "Page not found | Speechkin", index: false,
  main: `<div class="narrow missing">
<p class="small">Page not found</p>
<h1>That page is not here.</h1>
<p class="lead">Speechkin is now a free plugin for the AI app you already use.</p>
<p><a class="button" href="/">Go to Speechkin</a></p>
</div>`,
}));

write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[["/", UPDATED], ["/blog", UPDATED], ["/for-planners", UPDATED], ...guides.map(guide => [`/blog/${guide.slug}`, guide.modified ?? guide.created])]
    .map(([path, date]) => `<url><loc>${ORIGIN}${path}</loc><lastmod>${date}</lastmod></url>`).join("\n")}
</urlset>
`);
console.log(`Built ${guides.length} guides and the site in site/dist/`);
