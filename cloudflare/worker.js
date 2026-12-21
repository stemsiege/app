// StemSiege page checker (Cloudflare Worker) — lets the WEB version label EASY DOWNLOADs.
// GET /check?url=<result page>  →  { ease: "easy"|"extra", pack: bool, links: [{kind, label, url}] }
// It only reads the page as text and reports the download links it finds. It never downloads packs.
// Generated from grab.js (the desktop app's link finder): keep the two in step.

// GRAB (desktop app only): open a search result's page, find a direct sample-pack download
// (a .zip on the page, Dropbox, Google Drive or Mediafire), download it and hand it to OPEN A PACK.
// Pages are only read as text. Nothing downloaded is ever run: only .zip files are kept, and the
// pack opener extracts audio/MIDI only.

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MAX_BYTES = 3 * 1024 ** 3; // 3 GB
const KINDS = { zip: 4, dropbox: 3, drive: 2, mediafire: 2 };

function decodeHtml(s) {
  return s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&#47;/g, "/").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

// Pull every link out of a page (href/src attributes, plus bare URLs in text like Reddit posts).
function extractUrls(text, base) {
  const out = new Set();
  const add = (u) => {
    try {
      u = decodeHtml(u.trim()).replace(/[)\].,;!'"]+$/, "");
      const abs = new URL(u, base);
      if (/^https?:$/.test(abs.protocol)) out.add(abs.toString());
    } catch {}
  };
  for (const m of text.matchAll(/(?:href|data-href|data-url|src)\s*=\s*["']([^"'<>]+)["']/gi)) add(m[1]);
  for (const m of text.matchAll(/https?:\\?\/\\?\/[^\s"'<>\\)\]]+/gi)) add(m[0].replace(/\\\//g, "/"));
  return [...out];
}

// Turn a link into something directly downloadable, or null if it isn't a pack link we can fetch.
function classify(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const name = decodeURIComponent(u.pathname.split("/").pop() || "");

  if (/(^|\.)dropbox(usercontent)?\.com$/.test(host) && /^\/(s|scl\/fi|sh)\//.test(u.pathname)) {
    if (/^\/sh\//.test(u.pathname)) return null; // shared folders aren't a single file
    u.searchParams.set("dl", "1");
    return { kind: "dropbox", url: u.toString(), label: name || "Dropbox file", page: url };
  }
  if (host === "drive.google.com" || host === "docs.google.com" || host === "drive.usercontent.google.com") {
    if (/\/folders\//.test(u.pathname)) return null; // whole folders can't be grabbed as one file
    const id = (u.pathname.match(/\/file\/d\/([\w-]{10,})/) || [])[1] || u.searchParams.get("id");
    if (!id) return null;
    return { kind: "drive", url: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, label: "Google Drive file", page: url };
  }
  if (/(^|\.)mediafire\.com$/.test(host) && /^\/(file|file_premium|download)\//.test(u.pathname)) {
    const label = decodeURIComponent(u.pathname.split("/")[3] || "Mediafire file");
    return { kind: "mediafire", url, label, page: url, needsResolve: true };
  }
  if (/\.zip$/i.test(u.pathname)) return { kind: "zip", url: u.toString(), label: name, page: url };
  return null;
}

// Any link to where packs are shared (even ones GRAB can't fetch itself, like folders or mega).
const PACK_HOST = /^(?:[\w-]+\.)*(?:drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com|dropbox\.com|dropboxusercontent\.com|db\.tt|mediafire\.com|mega\.nz|mega\.io|we\.tl|wetransfer\.com|gofile\.io|pixeldrain\.com|1drv\.ms|onedrive\.live\.com|box\.com|gumroad\.com|payhip\.com|ko-fi\.com|bandcamp\.com|sellfy\.com|krakenfiles\.com|workupload\.com|filetransfer\.io|terabox\.com)$/i;
function hasPackLink(text, base) {
  return extractUrls(text, base).some((url) => {
    try {
      const u = new URL(url);
      if (/\.(zip|rar|7z)$/i.test(u.pathname)) return true;
      return PACK_HOST.test(u.hostname) && u.pathname.length > 1;
    } catch { return false; }
  });
}

function findDownloads(text, base) {
  const seen = new Map();
  for (const url of extractUrls(text, base)) {
    const c = classify(url);
    if (!c) continue;
    const key = c.url.replace(/[?&](dl|rlkey|e|st)=[^&]*/g, "");
    if (!seen.has(key)) seen.set(key, c);
  }
  return [...seen.values()].sort((a, b) => KINDS[b.kind] - KINDS[a.kind]);
}

// Links on the same site that look like "download" pages, to check one level deeper.
function downloadPageLinks(text, base) {
  const host = new URL(base).hostname;
  const out = [];
  for (const m of text.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    const href = decodeHtml(m[1]), label = m[2].replace(/<[^>]+>/g, " ").trim();
    if (!/download|free\s*pack|get\s*(it|the\s*pack)/i.test(href + " " + label)) continue;
    try {
      const u = new URL(href, base);
      if (u.hostname === host && u.toString() !== base && !out.includes(u.toString())) out.push(u.toString());
    } catch {}
  }
  return out.slice(0, 3);
}

function makeGrabber({ fetch }) {
  const get = (url, opts = {}) => fetch(url, { redirect: "follow", ...opts, headers: { "user-agent": UA, "accept-language": "en-GB,en;q=0.9", ...(opts.headers || {}) } });

  async function pageText(url) {
    const u = new URL(url);
    // Reddit: read the post + comments as JSON (links are often in the comments).
    if (/(^|\.)reddit\.com$/.test(u.hostname) && /\/comments\//.test(u.pathname)) {
      for (const host of ["www.reddit.com", "old.reddit.com"]) {
        try {
          const r = await get(`https://${host}${u.pathname.replace(/\/$/, "")}.json?raw_json=1&limit=200`, { headers: { accept: "application/json" } });
          if (r.ok) return JSON.stringify(await r.json());
        } catch {}
      }
    }
    const r = await get(url, { headers: { accept: "text/html,application/xhtml+xml" } });
    if (!r.ok) throw new Error(`That page answered ${r.status}`);
    return await r.text();
  }

  // Look through a result page (and up to 3 "download" pages on the same site) for pack links.
  async function find(url) {
    const text = await pageText(url);
    let links = findDownloads(text, url);
    if (!links.length) {
      for (const sub of downloadPageLinks(text, url)) {
        try { links = findDownloads(await pageText(sub), sub); } catch {}
        if (links.length) break;
      }
    }
    return links.slice(0, 8);
  }

  // Like find(), and also says whether the page shares a pack link anywhere (used to vet Reddit posts).
  async function inspect(url) {
    const text = await pageText(url);
    const pack = hasPackLink(text, url);
    let links = findDownloads(text, url);
    if (!links.length && !/reddit\.com/.test(url)) {
      for (const sub of downloadPageLinks(text, url)) {
        try { links = findDownloads(await pageText(sub), sub); } catch {}
        if (links.length) break;
      }
    }
    return { links: links.slice(0, 8), pack: pack || links.length > 0 };
  }

  async function resolve(link) {
    if (link.kind !== "mediafire") return link.url;
    const html = await (await get(link.url)).text();
    const m = html.match(/href\s*=\s*["'](https?:\/\/download\d*\.mediafire\.com\/[^"']+)["']/i) || html.match(/id="downloadButton"[^>]*href="([^"]+)"/i);
    if (!m) throw new Error("Mediafire didn't give a download link (it may need a captcha).");
    return decodeHtml(m[1]);
  }

  function fileName(res, url, fallback) {
    const cd = res.headers.get("content-disposition") || "";
    const m = cd.match(/filename\*=(?:UTF-8'')?([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
    let n = m ? decodeURIComponent(m[1].trim()) : decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
    if (!/\.zip$/i.test(n)) n = (fallback || n || "pack").replace(/\.[a-z0-9]{1,5}$/i, "") + ".zip";
    return n.replace(/[\\/:*?"<>|]/g, "_").slice(0, 150);
  }

  // Download a link to `dir`. Keeps it only if it really is a zip.
  async function download(link, dir, { fs, path, onProgress } = {}) {
    let url = await resolve(link);
    let res = await get(url);
    // Google Drive's "can't scan this file for viruses" page: follow its download form.
    if (link.kind === "drive" && /text\/html/i.test(res.headers.get("content-type") || "")) {
      const html = await res.text();
      const form = html.match(/<form[^>]+id="download-form"[^>]+action="([^"]+)"[\s\S]*?<\/form>/i);
      if (!form) throw new Error("Google Drive wants you to sign in or the file is private.");
      const params = new URLSearchParams();
      for (const i of form[0].matchAll(/<input[^>]+name="([^"]+)"[^>]+value="([^"]*)"/gi)) params.set(i[1], decodeHtml(i[2]));
      url = decodeHtml(form[1]) + "?" + params.toString();
      res = await get(url);
    }
    if (!res.ok) throw new Error(`The download answered ${res.status}`);
    const type = res.headers.get("content-type") || "";
    if (/text\/html/i.test(type)) throw new Error("That link leads to a web page, not a file. Open the page to download it.");
    const total = +res.headers.get("content-length") || 0;
    if (total > MAX_BYTES) throw new Error("That pack is over 3 GB.");

    fs.mkdirSync(dir, { recursive: true });
    let target = path.join(dir, fileName(res, url, link.label));
    for (let i = 2; fs.existsSync(target); i++) target = target.replace(/( \(\d+\))?\.zip$/i, ` (${i}).zip`);
    const part = target + ".part";
    const fd = fs.openSync(part, "w");
    let got = 0, head = null;
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!head) {
          head = Buffer.from(value.slice(0, 4));
          if (!(head[0] === 0x50 && head[1] === 0x4b)) throw new Error("That file isn't a .zip (RAR/7z and other files aren't supported).");
        }
        got += value.length;
        if (got > MAX_BYTES) throw new Error("That pack is over 3 GB.");
        fs.writeSync(fd, Buffer.from(value));
        onProgress?.(got, total);
      }
    } catch (e) {
      fs.closeSync(fd);
      try { fs.unlinkSync(part); } catch {}
      throw e;
    }
    fs.closeSync(fd);
    if (!got) { try { fs.unlinkSync(part); } catch {} throw new Error("The download was empty."); }
    fs.renameSync(part, target);
    return target;
  }

  return { find, inspect, download };
}




const ALLOWED_ORIGINS = ["https://stemsiege.github.io"];
const grabber = makeGrabber({ fetch: (url, opts) => fetch(url, opts) });

function cors(origin) {
  return {
    "access-control-allow-origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "access-control-allow-methods": "GET, OPTIONS",
    "vary": "origin",
  };
}
const json = (obj, origin, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", ...cors(origin), ...extra } });

// ---------- "online now" ----------
// Each open StemSiege (web or desktop) pings every 2 minutes with an anonymous random id while it's
// in view. One Durable Object keeps the ids seen in the last 5 minutes; their count is "online now".
// No names, IPs or anything personal are stored, and nothing is kept once an id goes quiet.
const PRESENCE_WINDOW = 5 * 60 * 1000;
export class Presence {
  constructor(state, env) { this.seen = new Map(); }
  async fetch(request) {
    const u = new URL(request.url), now = Date.now();
    for (const [id, t] of this.seen) if (now - t > PRESENCE_WINDOW) this.seen.delete(id);
    const id = u.searchParams.get("id") || "";
    const valid = /^[a-z0-9]{8,40}$/i.test(id);
    if (u.pathname === "/ping" && valid) this.seen.set(id, now);
    if (u.pathname === "/bye" && valid) this.seen.delete(id);
    return new Response(JSON.stringify({ online: this.seen.size }), { headers: { "content-type": "application/json" } });
  }
}
const OPEN_CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "content-type" };

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("origin") || "";
    const u = new URL(request.url);
    // ACAPELLAS: ccMixter's search (/ccm) and its audio files (/ccm-file), which browsers can't
    // fetch directly. Only ccMixter is reachable through here.
    if (u.pathname === "/ccm" || u.pathname === "/ccm-file") {
      if (request.method === "OPTIONS") return new Response(null, { headers: OPEN_CORS });
      if (u.pathname === "/ccm") {
        const q = new URL("https://ccmixter.org/api/query");
        q.searchParams.set("f", "json");
        for (const k of ["search", "tags", "reqtags", "sort", "ord", "limit", "offset", "lic", "type", "dataview", "sinced"]) {
          const v = u.searchParams.get(k);
          if (v != null && v.length < 200) q.searchParams.set(k, v);
        }
        const key = new Request("https://stemsiege-ccm/v1?" + q.searchParams.toString());
        const hit = await caches.default.match(key);
        if (hit) return new Response(await hit.text(), { headers: { "content-type": "application/json", ...OPEN_CORS, "x-cache": "hit" } });
        // ccMixter's server is slow and often answers "bad gateway": try up to 3 times, and keep
        // good answers for a day so repeat searches are instant.
        let r, body = "";
        for (let tries = 0; tries < 3; tries++) {
          r = await fetch(q.toString(), { headers: { "user-agent": "StemSiege (stemsiege.github.io)" } });
          body = await r.text();
          if (r.ok && body.trim().startsWith("[")) break;
        }
        const good = r.ok && body.trim().startsWith("[");
        if (good) ctx.waitUntil(caches.default.put(key, new Response(body, { headers: { "content-type": "application/json", "cache-control": "max-age=86400" } })));
        return new Response(good ? body : JSON.stringify({ error: "ccMixter didn't answer (" + r.status + ")" }), { status: good ? 200 : 502, headers: { "content-type": "application/json", ...OPEN_CORS } });
      }
      let f;
      try { f = new URL(u.searchParams.get("u") || ""); } catch { return new Response("Bad url", { status: 400, headers: OPEN_CORS }); }
      if (!/^https?:$/.test(f.protocol) || !/(^|\.)ccmixter\.org$/i.test(f.hostname)) return new Response("Not allowed", { status: 403, headers: OPEN_CORS });
      f.protocol = "https:";
      const r = await fetch(f.toString(), { headers: { "user-agent": "StemSiege (stemsiege.github.io)" } });
      const h = new Headers(OPEN_CORS);
      for (const k of ["content-type", "content-length"]) if (r.headers.get(k)) h.set(k, r.headers.get(k));
      h.set("cache-control", "public, max-age=86400");
      return new Response(r.body, { status: r.status, headers: h });
    }
    // /ping, /bye, /online: open to the desktop app too (its pages don't have a web origin)
    if (["/ping", "/bye", "/online"].includes(u.pathname)) {
      if (request.method === "OPTIONS") return new Response(null, { headers: OPEN_CORS });
      if (!env.PRESENCE) return new Response(JSON.stringify({ online: 0 }), { headers: { "content-type": "application/json", ...OPEN_CORS } });
      const stub = env.PRESENCE.get(env.PRESENCE.idFromName("global"));
      const r = await stub.fetch(new Request("https://presence" + u.pathname + u.search));
      return new Response(await r.text(), { headers: { "content-type": "application/json", "cache-control": "no-store", ...OPEN_CORS } });
    }
    if (request.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
    if (u.pathname !== "/check") return json({ ok: true, service: "stemsiege-check" }, origin);
    const target = u.searchParams.get("url") || "";
    let t;
    try { t = new URL(target); } catch { return json({ error: "Bad url" }, origin, 400); }
    if (!/^https?:$/.test(t.protocol)) return json({ error: "Bad url" }, origin, 400);

    // Cache each page's answer for 6 hours so popular results are instant and cheap.
    const cache = caches.default;
    const key = new Request("https://stemsiege-check/v1?u=" + encodeURIComponent(t.toString()));
    const hit = await cache.match(key);
    if (hit) { const body = await hit.text(); return new Response(body, { headers: { "content-type": "application/json", ...cors(origin), "x-cache": "hit" } }); }

    try {
      const { links, pack } = await grabber.inspect(t.toString());
      const out = { ease: links.length ? "easy" : "extra", pack, links: links.map((l) => ({ kind: l.kind, label: l.label, url: l.kind === "mediafire" ? l.page : l.url })) };
      ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "max-age=21600" } })));
      return json(out, origin);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, origin, 502);
    }
  },
};
