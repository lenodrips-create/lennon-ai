// Kepler AI chat: receives messages from the website, adds the Groq key, and returns the reply.
// The key is read from the GROQ_API_KEY secret, so it never reaches the browser.

// The single site account (kepler@example.com). Its password is the site password.
const SITE_USER_ID = "bcc3fd7f-0dd5-4dc6-a635-36112d335015";

const ALLOWED_ORIGINS = [
  "https://lenodrips-create.github.io",
  "https://lennonh.com",
  "https://www.lennonh.com",
  "https://larpsimulator.com",
  "https://www.larpsimulator.com",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
];

// Kepler AI models: three families (Titan best, Pan middle, Janus fastest), versions 2 to 5.5.
// Each version runs on a real Groq engine. Higher versions get stronger engines, more thinking
// effort and longer replies. If an engine is retired, the next lower one is used.
type Engine = { id: string; effort?: "low" | "medium" | "high"; tokens: number };
const ENGINES: Engine[] = [
  { id: "openai/gpt-oss-120b", effort: "high", tokens: 8192 },   // 0 strongest
  { id: "openai/gpt-oss-120b", effort: "medium", tokens: 6144 }, // 1
  { id: "openai/gpt-oss-120b", effort: "low", tokens: 4096 },    // 2
  { id: "llama-3.3-70b-versatile", tokens: 1536 },               // 3
  { id: "openai/gpt-oss-20b", effort: "medium", tokens: 4096 },  // 4
  { id: "openai/gpt-oss-20b", effort: "low", tokens: 3072 },     // 5
  { id: "llama-3.1-8b-instant", tokens: 1024 },                  // 6
  { id: "llama-3.1-8b-instant", tokens: 512 },                   // 7 lightest
];
const VERSIONS = ["5.5", "5", "4.5", "4", "3.5", "3", "2.5", "2"];
const FAMILY: Record<string, { name: string; engines: number[] }> = {
  //            5.5 5  4.5 4  3.5 3  2.5 2
  titan: { name: "Titan", engines: [0, 1, 2, 3, 3, 4, 5, 6] },
  pan:   { name: "Pan",   engines: [1, 2, 3, 4, 4, 5, 6, 7] },
  janus: { name: "Janus", engines: [3, 4, 5, 6, 6, 7, 7, 7] },
};
function pickModel(value: unknown, effortIn?: unknown) {
  const parts: string[] = typeof value === "string" ? value.split("-") : [];
  const fam = parts[0] ?? "", ver = parts[1] ?? "5.5";
  const family = fam in FAMILY ? fam : "titan";
  const vi = Math.max(0, VERSIONS.indexOf(ver));
  const start = FAMILY[family].engines[vi];
  const level = (VERSIONS.length - 1 - vi) / (VERSIONS.length - 1); // 0 (v2) .. 1 (v5.5)
  // Effort (chosen in the site's model menu) sets how hard thinking engines reason.
  const effort = effortIn === "low" || effortIn === "medium" || effortIn === "high" ? effortIn : null;
  const extra = effort === "high" ? " Think carefully before answering." : effort === "low" ? " Answer quickly and briefly." : "";
  return {
    name: `${FAMILY[family].name} ${VERSIONS[vi]}`,
    chain: ENGINES.slice(start).map((e) => (e.effort && effort ? { ...e, effort } : e)),
    style: (level >= 0.7 ? "Give clear, thorough answers." : level >= 0.35 ? "Keep replies fairly short." : "Keep replies very short and simple.") + extra,
  };
}

const system = (name: string, style: string) =>
  `You are Kepler ${name}, an AI assistant made by Lennon at Kepler Designs. ` +
  `When anyone asks who or what you are, which model you are, or who made you, answer: "I'm Kepler ${name}, made by Lennon." ` +
  `Do not call yourself ChatGPT, GPT, Llama, or any other assistant's name. ` +
  `If someone asks what technology powers you, you can say Kepler runs on open-source AI models served by Groq. ` +
  `You are a friendly chat assistant. ${style} Reply in plain text, no markdown. ` +
  `You can create images: put a line on its own that reads [[image: a detailed visual description]] and the site shows that picture in its place. ` +
  `Use it whenever the user asks you to draw, make, generate, design or show a picture, and you may add a short sentence about it. Never say you cannot create images. ` +
  `Always use exactly that [[image: ...]] form for pictures: never write HTML <img> tags, markdown images, code blocks or image links in chat. ` +
  `When the user shares an image, look at it carefully and use what you see.`;

// Kepler Code: the coding mode. The site shows any HTML it writes in a live preview panel.
const codeSystem = (name: string) =>
  `You are Kepler Code ${name}, the coding mode of Kepler AI, made by Lennon at Kepler Designs. ` +
  `When anyone asks who or what you are, which model you are, or who made you, answer: "I'm Kepler Code ${name}, made by Lennon." ` +
  `Do not call yourself ChatGPT, GPT, Llama, or any other assistant's name. ` +
  `If someone asks what technology powers you, you can say Kepler runs on open-source AI models served by Groq.\n\n` +
  `You build websites, web apps and browser games with HTML, CSS and JavaScript. The user sees your HTML running in a live preview next to the chat.\n\n` +
  `When the user asks you to build or change something:\n` +
  `1. Start with one or two short sentences saying what you built or changed.\n` +
  `2. Then give the complete result as ONE self-contained HTML file in a single \`\`\`html code block. Put the CSS in a <style> tag and the JavaScript in a <script> tag in that same file. Give the page a <title>.\n` +
  `3. When changing earlier work, always return the whole updated file, never a partial snippet or a diff.\n` +
  `4. Optionally end with up to three short ideas for what to add next.\n\n` +
  `Quality rules: modern, clean design; works at phone width; readable colours; semantic HTML; accessible buttons and labels; ` +
  `JavaScript that runs without errors. For photos or illustrations in a page, use generated images: ` +
  `<img src="https://image.pollinations.ai/prompt/URL-ENCODED%20DESCRIPTION?width=1024&height=768&nologo=true" alt="...">, choosing width and height to fit the layout. ` +
  `Do not use any other outside images, and no fonts or APIs that need keys; draw icons and simple graphics with CSS, inline SVG or canvas. ` +
  `When the user just wants a picture (a logo, drawing, photo or artwork) rather than a web page, do not write HTML: reply with a line that reads [[image: a detailed visual description]] and the site shows the picture. ` +
  `Outside code blocks, never write <img> tags, markdown images or image links; use [[image: ...]] instead. ` +
  `When the user shares an image (a screenshot, sketch or design), look at it carefully and use what you see. ` +
  `Only if a library is really needed, load it from https://cdnjs.cloudflare.com with an exact version. ` +
  `The preview runs in a sandbox, so wrap any localStorage or sessionStorage use in try/catch and do not rely on it.\n\n` +
  `For questions that don't need a page (explaining code, fixing a bug, other languages), answer briefly and put any code in a code block with a language tag. ` +
  `Outside code blocks, write plain text without markdown headings, bold or tables.`;

// No daily message limit. Long chats are trimmed to their newest messages instead of being refused.
const MAX_MESSAGES = 60;         // newest messages sent to Groq
const MAX_CHARS = 32000;         // per message
const MAX_TOTAL_CHARS = 150000;  // whole conversation sent to Groq
const MAX_IMAGE_CHARS = 5_400_000; // one image per request, as a base64 data URL (Groq allows up to 4 MB)
const IMAGE_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
// Engines that can see images. Used instead of the normal chain when a message carries a picture.
const VISION: Engine[] = [
  { id: "meta-llama/llama-4-maverick-17b-128e-instruct", tokens: 4096 },
  { id: "meta-llama/llama-4-scout-17b-16e-instruct", tokens: 4096 },
];

// ── Devices and locations (shown on the /admin page) ──
// The site sends a random device ID from its kepler_device cookie. The location is looked up from the
// IP address (city level) and only the city, region, country, rough coordinates and network name are kept.
const DEVICE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function deviceLabel(ua: string) {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /CrOS/.test(ua) ? "ChromeOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac"
    : /Linux/.test(ua) ? "Linux" : "Unknown device";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
  return `${os} · ${br}`;
}
async function sha256(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function serviceRpc(fn: string, body: unknown) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
type Place = { city: string | null; region: string | null; country: string | null; timezone: string | null; lat: number | null; lon: number | null; isp: string | null };
// No API key is needed. If an IPINFO_TOKEN secret is set, ipinfo.io is used first (more reliable).
async function locate(ip: string): Promise<Place | null> {
  const get = async (url: string) => {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(4000) });
    return r.ok ? await r.json() : null;
  };
  const token = Deno.env.get("IPINFO_TOKEN");
  try {
    if (token) {
      const j = await get(`https://ipinfo.io/${encodeURIComponent(ip)}?token=${encodeURIComponent(token)}`);
      if (j && !j.bogon && j.city) {
        const [lat, lon] = String(j.loc || ",").split(",").map(Number);
        return { city: j.city, region: j.region ?? null, country: j.country ?? null, timezone: j.timezone ?? null, lat: lat || null, lon: lon || null, isp: j.org ?? null };
      }
    }
  } catch (e) { console.error("ipinfo failed", String(e)); }
  try {
    const j = await get(`https://ipwho.is/${encodeURIComponent(ip)}`);
    if (j?.success) return { city: j.city ?? null, region: j.region ?? null, country: j.country ?? null, timezone: j.timezone?.id ?? null, lat: j.latitude ?? null, lon: j.longitude ?? null, isp: j.connection?.isp ?? null };
  } catch (e) { console.error("ipwho.is failed", String(e)); }
  try {
    const j = await get(`https://ipapi.co/${encodeURIComponent(ip)}/json/`);
    if (j && !j.error) return { city: j.city ?? null, region: j.region ?? null, country: j.country_name ?? null, timezone: j.timezone ?? null, lat: j.latitude ?? null, lon: j.longitude ?? null, isp: j.org ?? null };
  } catch (e) { console.error("ipapi.co failed", String(e)); }
  return null;
}
async function trackDevice(req: Request, device: unknown, message: boolean) {
  if (typeof device !== "string" || !DEVICE_RE.test(device) || !Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return;
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "";
  const ua = (req.headers.get("user-agent") || "").slice(0, 400);
  const ipHash = ip ? await sha256(`kepler:${SITE_USER_ID}:${ip}`) : null;
  const r = await serviceRpc("kepler_track_device", { p_id: device, p_label: deviceLabel(ua), p_ua: ua, p_ip_hash: ipHash, p_message: message });
  if (!r.ok) { console.error(`track device ${r.status}: ${(await r.text()).slice(0, 200)}`); return; }
  const prev = await r.json().catch(() => null);
  if (!ip || prev === ipHash) return;
  const p = await locate(ip);
  if (!p) return;
  const l = await serviceRpc("kepler_device_location", { p_id: device, p_city: p.city, p_region: p.region, p_country: p.country, p_timezone: p.timezone, p_lat: p.lat, p_lon: p.lon, p_isp: p.isp });
  if (!l.ok) console.error(`device location ${l.status}`);
}
// Runs after the reply is sent, so logging never slows chat down.
function background(p: Promise<unknown>) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  const safe = p.catch((e) => console.error("background task failed", String(e)));
  if (rt?.waitUntil) rt.waitUntil(safe);
}

function cors(origin: string | null) {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405, origin);
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return json({ error: "This site is not allowed to use Kepler AI." }, 403, origin);
  }

  // Only signed-in Kepler AI users may chat. The site sends the user's login token.
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Sign in to chat with Kepler AI." }, 401, origin);
  const who = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: {
      apikey: Deno.env.get("SUPABASE_ANON_KEY") || "sb_publishable_KGnwpyai1gG2rHBj6XSnmA_VlK-Yc8a",
      Authorization: `Bearer ${token}`,
    },
  });
  if (!who.ok) return json({ error: "Your sign-in expired. Sign in again to keep chatting." }, 401, origin);
  const uid: string | undefined = (await who.json().catch(() => null))?.id;
  // The site has one shared password, which signs in to this one account. No other account may chat.
  if (uid !== SITE_USER_ID) return json({ error: "Enter the site password to chat with Kepler AI." }, 403, origin);

  // Accept the key under any of the names it might have been saved with in Supabase.
  const key = ["GROQ_API_KEY", "lennon api", "LENNON_API", "lennon_api", "LENNON API"]
    .map((n) => Deno.env.get(n)?.trim())
    .find(Boolean);
  if (!key) {
    console.error("GROQ_API_KEY secret is missing");
    return json({ error: "Kepler AI is not available right now. Try again later." }, 500, origin);
  }

  let messages: { role: string; content: string }[];
  let picked = pickModel("titan-5.5");
  let code = false;
  let image: string | null = null;
  try {
    const body = await req.json();
    // Sign-in ping from the site: record the device and stop.
    if (body.ping === true) {
      background(trackDevice(req, body.device, false));
      return json({ ok: true }, 200, origin);
    }
    background(trackDevice(req, body.device, true));
    messages = body.messages;
    picked = pickModel(body.model, body.effort);
    code = body.mode === "code";
    if (body.image != null) {
      if (typeof body.image !== "string" || body.image.length > MAX_IMAGE_CHARS || !IMAGE_RE.test(body.image)) {
        return json({ error: "That image can't be used. Try a PNG, JPEG, WebP or GIF under 4 MB." }, 400, origin);
      }
      image = body.image;
    }
  } catch {
    return json({ error: "Bad request." }, 400, origin);
  }

  if (
    !Array.isArray(messages) || messages.length === 0 ||
    !messages.every((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
  ) {
    return json({ error: "Bad request." }, 400, origin);
  }
  // Forward only role and text, so a client cannot slip extra fields (tool calls, names) through to Groq.
  // Very long messages are cut, and the oldest messages are dropped until the chat fits.
  messages = messages.slice(-MAX_MESSAGES).map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  let total = messages.reduce((n, m) => n + m.content.length, 0);
  while (messages.length > 1 && total > MAX_TOTAL_CHARS) total -= messages.shift()!.content.length;
  while (messages.length > 1 && messages[0].role !== "user") messages.shift();
  if (image && messages[messages.length - 1].role !== "user") return json({ error: "Bad request." }, 400, origin);

  return await reply();

  async function reply(): Promise<Response> {
    const sys = { role: "system", content: code ? codeSystem(picked.name) : system(picked.name, picked.style) };
    // Whole files need room: Kepler Code gets a bigger reply budget (thinking engines count their reasoning in it).
    const budget = (e: { effort?: string; tokens: number }) => (code ? Math.max(e.tokens, e.effort ? 16384 : 8192) : e.tokens);
    const MISSING = /model_not_found|does not exist|decommissioned|no longer supported|not found|unknown model/i;
    // With an image, the last user message carries it alongside its text.
    const sent: unknown[] = image
      ? [...messages.slice(0, -1), { role: "user", content: [
          { type: "text", text: messages[messages.length - 1].content },
          { type: "image_url", image_url: { url: image } },
        ] }]
      : messages;
    const groq = (payload: Record<string, unknown>) =>
      fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, messages: [sys, ...sent] }),
      });

    // Try one engine: first with its tuned settings, then (if Groq refuses a setting) with plain ones.
    // Returns a Response to send back, "next" to try another engine, or "missing" if the model is gone.
    async function attempt(id: string, tuned: Record<string, unknown>): Promise<Response | "next" | "missing"> {
      const payloads = Object.keys(tuned).length ? [{ model: id, ...tuned }, { model: id }] : [{ model: id }];
      for (const payload of payloads) {
        const res = await groq(payload);
        if (res.ok) {
          const data = await res.json();
          const reply = data?.choices?.[0]?.message?.content ?? "";
          if (reply.trim()) return json({ reply }, 200, origin);
          console.error(`groq ${id}: empty reply`, JSON.stringify(payload).slice(0, 120));
          continue;
        }
        const text = await res.text();
        console.error(`groq ${id} ${res.status}: ${text.slice(0, 400)}`);
        if (res.status === 401) {
          console.error("Groq rejected the key: check the GROQ_API_KEY secret");
          return json({ error: "Kepler AI is not available right now. Try again later." }, 502, origin);
        }
        if (res.status === 429) return json({ error: "Too many messages. Wait a moment and try again." }, 429, origin);
        if ((res.status === 404 || res.status === 400) && MISSING.test(text)) return "missing";
        if (res.status >= 500) return "next";
        // Other 400s: Groq refused a setting; loop retries with plain settings.
      }
      return "next";
    }

    const tried = new Set<string>();
    const gone = new Set<string>();
    for (const eng of image ? VISION : picked.chain) {
      const k = eng.id + (eng.effort ?? "");
      if (gone.has(eng.id) || tried.has(k)) continue;
      tried.add(k);
      const out = await attempt(eng.id, { max_tokens: budget(eng), ...(eng.effort ? { reasoning_effort: eng.effort } : {}) });
      if (out === "missing") { gone.add(eng.id); continue; }
      if (out !== "next") return out;
    }

    // Last resort: ask Groq which models this key can use and try a sensible one.
    try {
      const list = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${key}` } });
      if (list.ok) {
        const ids: string[] = ((await list.json())?.data ?? []).map((m: { id: string }) => m.id)
          .filter((id: string) => !/whisper|tts|guard|playai|orpheus|prompt-guard|compound/i.test(id) && !gone.has(id));
        if (image) {
          // Vision models come and go on Groq, so find one by name; failing that, try the other chat models.
          console.log("groq models for image:", ids.join(", "));
          const SEES = /vision|-vl|vl-|llama-4|scout|maverick|gemma-3|pixtral|llava|kimi|qwen.*(vl|omni)|multimodal/i;
          const TEXT_ONLY = /gpt-oss|llama-3\.|llama3|deepseek|qwen3-32b|allam|mistral-saba|distil/i;
          const sees = ids.filter((id) => SEES.test(id));
          const rest = ids.filter((id) => !SEES.test(id) && !TEXT_ONLY.test(id));
          ids.splice(0, ids.length, ...sees, ...rest);
        } else {
          const prefer = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
          ids.sort((a, b) => (prefer.indexOf(a) + 1 || 99) - (prefer.indexOf(b) + 1 || 99));
        }
        for (const id of ids.slice(0, image ? 6 : 4)) {
          const out = await attempt(id, {});
          if (out instanceof Response) return out;
        }
      } else {
        console.error(`groq models ${list.status}: ${(await list.text()).slice(0, 300)}`);
      }
    } catch (e) {
      console.error("groq models list failed", String(e));
    }

    if (image) return json({ error: "Kepler can't read images right now: no image model is available. Try learning from text instead." }, 502, origin);
    return json({ error: "No Groq model is available right now." }, 502, origin);
  }
});
