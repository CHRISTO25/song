import React, { useState } from "react";

const toText = (lyrics = []) =>
  lyrics.map((l) => `${Math.floor(l.time / 60)}:${(l.time % 60).toFixed(2).padStart(5, "0")} ${l.text}`).join("\n");

export default function Admin({ song, onClose, onSaved }) {
  const [password, setPassword] = useState("");
  const [authed, setAuthed] = useState(false);
  const [tab, setTab] = useState("song");
  const [form, setForm] = useState({ youtubeUrl: "", title: "", artist: "", lyrics: "" });
  const [notes, setNotes] = useState([]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const call = async (body) => {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-password": encodeURIComponent(password) },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !(d.ok || d.song || d.notes)) throw new Error(d.error || "The server is not set up yet. See SETUP.md.");
      return d;
    } catch (e) { setMsg(e.message); return null; }
    finally { setBusy(false); }
  };

  const login = async (e) => { e.preventDefault(); if (await call({ action: "login" })) setAuthed(true); };
  const done = async (e) => {
    e.preventDefault();
    const d = await call({ action: "setSong", ...form });
    if (d) onSaved(d.song);
  };
  const openNotes = async () => { setTab("notes"); const d = await call({ action: "listNotes" }); if (d) setNotes(d.notes); };
  const addNote = async (e) => {
    e.preventDefault();
    const d = await call({ action: "addNote", text: note });
    if (d) { setNotes(d.notes); setNote(""); }
  };
  const removeNote = async (id) => {
    if (!window.confirm("Delete this message?")) return;
    const d = await call({ action: "deleteNote", id });
    if (d) setNotes(d.notes);
  };
  const field = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <div className="admin" role="dialog" aria-modal="true" aria-label="Admin panel" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="abox">
        <div className="dh">
          <h2>{authed ? "Admin panel" : "Admin login"}</h2>
          <span className="sp" />
          <button type="button" className="chip" onClick={onClose}>{authed ? "Log out" : "Close"}</button>
        </div>

        {!authed ? (
          <form onSubmit={login}>
            <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required /></label>
            <button className="go" disabled={busy}>{busy ? "Checking..." : "Enter"}</button>
          </form>
        ) : (
          <>
            <div className="tabs">
              <button type="button" className="chip" aria-pressed={tab === "song"} onClick={() => { setTab("song"); setMsg(""); }}>Song</button>
              <button type="button" className="chip" aria-pressed={tab === "notes"} onClick={openNotes}>Private messages</button>
            </div>

            {tab === "song" ? (
              <form onSubmit={done}>
                <p className="now">Now set: <b>{song.title || "No title"}</b></p>
                <label>New YouTube link<input type="url" placeholder="https://youtu.be/..." {...field("youtubeUrl")} required /></label>
                <label>Title (optional)<input {...field("title")} placeholder="Taken from YouTube if empty" /></label>
                <label>Artist (optional)<input {...field("artist")} placeholder="Taken from YouTube if empty" /></label>
                <label>Lyrics with times (optional)<textarea rows="6" {...field("lyrics")} placeholder={"0:12 First line\n0:18.5 Second line"} /></label>
                {song.lyrics?.length > 0 && (
                  <button type="button" className="chip" onClick={() => setForm({ youtubeUrl: song.youtubeUrl, title: song.title, artist: song.artist, lyrics: toText(song.lyrics) })}>
                    Edit the current song
                  </button>
                )}
                <button className="go" disabled={busy}>{busy ? "Saving..." : "Done"}</button>
              </form>
            ) : (
              <>
                <form onSubmit={addNote}>
                  <label>New message<textarea rows="3" maxLength="5000" value={note} onChange={(e) => setNote(e.target.value)} required /></label>
                  <button className="go" disabled={busy}>{busy ? "Please wait..." : "Save message"}</button>
                </form>
                <ul>
                  {notes.map((n) => (
                    <li key={n.id}>
                      <p>{n.text}</p>
                      <time>{new Date(n.at).toLocaleString()}</time>
                      <button type="button" className="chip" onClick={() => removeNote(n.id)}>Delete</button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
        <p role="alert" className="err">{msg}</p>
      </div>
    </div>
  );
}
