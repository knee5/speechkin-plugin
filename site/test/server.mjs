// Serves dist/ with the redirects and headers of vercel.json, for local use and tests.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const site = join(import.meta.dirname, "..");
const config = JSON.parse(await readFile(join(site, "vercel.json"), "utf8"));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff": "font/woff", ".zip": "application/zip", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain", ".xml": "application/xml" };
const pattern = source => new RegExp(`^${source.replace(/\/:\w+\*/g, "(?:/.*)?").replace(/:\w+/g, "[^/]+")}$`);

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const redirect = config.redirects.find(rule => pattern(rule.source).test(url.pathname));
  if (redirect) return response.writeHead(redirect.permanent ? 308 : 307, { location: redirect.destination + url.search }).end();
  for (const rule of config.headers) if (pattern(rule.source).test(url.pathname)) rule.headers.forEach(({ key, value }) => response.setHeader(key, value));
  const path = normalize(url.pathname === "/" ? "/index.html" : extname(url.pathname) ? url.pathname : `${url.pathname}.html`);
  try {
    const body = await readFile(join(site, "dist", path));
    response.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch {
    response.writeHead(404, { "content-type": types[".html"] }).end(await readFile(join(site, "dist/404.html")));
  }
}).listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
