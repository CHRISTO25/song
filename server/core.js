/* Shared server logic for Vercel, Netlify and local dev. The password lives here, never in the browser bundle. */
import { createHash, timingSafeEqual } from "node:crypto";

const PASSWORD = process.env.ADMIN_PASSWORD || "chucky chakki 2625";

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });

/* spaces and capitals are ignored */
const hash = (s) => createHash("sha256").update(String(s).replace(/\s+/g, "").toLowerCase()).digest();

const videoIdOf = (url) => String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1];

/* "[01:23.45] words" or "1:23 words", one per line */
function parseLyrics(text) {
  const out = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const row = raw.trim();
    if (!row || /^\[[a-z]+:.*\]$/i.test(row)) return;
    const m = row.match(/^\[?(\d{1,3}):([0-5]?\d(?:\.\d+)?)\]?\s*(.*)$/);
    if (!m) throw new Error(`Lyrics line ${i + 1} needs a time, like 0:12 your words`);
    if (m[3]) out.push({ time: Number(m[1]) * 60 + Number(m[2]), text: m[3] });
  });
  return out.sort((a, b) => a.time - b.time);
}

async function youtubeInfo(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://youtu.be/${id}`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return {};
    const d = await r.json();
    return { title: d.title, artist: d.author_name };
  } catch { return {}; }
}

/* GET /api/song : public */
export async function getSong(store) {
  try {
    return json(await store.read("song.json"), 200, { "cache-control": "public, max-age=0, s-maxage=10" });
  } catch (e) {
    console.error(e);
    return json({ error: "Could not read the song. Check the storage setup." }, 500);
  }
}

/* POST /api/admin : password required for every action */
export async function admin(request, store) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  const given = request.headers.get("x-admin-password") || "";
  if (!timingSafeEqual(hash(decodeURIComponent(given)), hash(PASSWORD))) {
    await new Promise((r) => setTimeout(r, 800)); /* slows down guessing */
    return json({ error: "Wrong password" }, 401);
  }
  try {
    if (body.action === "login") return json({ ok: true });

    if (body.action === "setSong") {
      const videoId = videoIdOf(body.youtubeUrl);
      if (!videoId) return json({ error: "That is not a YouTube video link" }, 400);
      let lyrics;
      try { lyrics = parseLyrics(body.lyrics || ""); } catch (e) { return json({ error: e.message }, 400); }
      const old = await store.read("song.json");
      const same = old?.videoId === videoId ? old : null;
      const info = await youtubeInfo(videoId);
      const song = {
        youtubeUrl: String(body.youtubeUrl).trim(),
        videoId,
        title: String(body.title || "").trim() || same?.title || info.title || "",
        artist: String(body.artist || "").trim() || same?.artist || info.artist || "",
        lyrics: lyrics.length ? lyrics : same?.lyrics || [],
        updatedAt: Date.now(),
      };
      await store.write("song.json", song);
      return json({ song });
    }

    let notes = (await store.read("notes.json")) || [];
    if (body.action === "addNote") {
      const text = String(body.text || "").trim().slice(0, 5000);
      if (!text) return json({ error: "Write something first" }, 400);
      notes = [{ id: crypto.randomUUID(), text, at: Date.now() }, ...notes];
      await store.write("notes.json", notes);
    } else if (body.action === "deleteNote") {
      notes = notes.filter((n) => n.id !== body.id);
      await store.write("notes.json", notes);
    } else if (body.action !== "listNotes") {
      return json({ error: "Unknown action" }, 400);
    }
    return json({ notes });
  } catch (e) {
    console.error(e);
    return json({ error: "Could not save. Check the storage setup." }, 500);
  }
}
