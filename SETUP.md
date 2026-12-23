# Setup (Vite project)

## 1. Copy the files into your project
Unzip into the project's main folder (the one with package.json). `src/App.jsx` replaces yours,
so keep a copy of the old one. Keep your `src/lyricsData.js`: it is the starting song.
If your App.jsx is not in `src/`, put App.jsx and Admin.jsx where it is.

## 2. Run it on your computer
In `vite.config.js`, add the import and add `devApi()` to plugins:

    import devApi from "./dev-api.js";
    export default defineConfig({ plugins: [react(), devApi()] });

Add `.data/` to `.gitignore`, then run `npm run dev`. Songs and messages are saved in `.data/`.

## 3. Put it online (pick one)

### Vercel
1. `npm install @vercel/blob`
2. Push to Git.
3. In the Vercel project: Storage > Create > Blob, choose **Private**, and connect it to this project.
4. Redeploy.

### Netlify
1. `npm install @netlify/blobs`
2. Push to Git. No storage setup is needed.

You push once. After that, change songs from the Admin button.

GitHub Pages cannot run this: it has no server to save the new link.

## Password
`chucky chakki 2625` (spaces and capital letters are ignored).
It is checked on the server, so visitors cannot read it in the page. It is written in `server/core.js`,
so if your Git repo is public, set an `ADMIN_PASSWORD` environment variable on your host with a new one.

## Good to know
- Other open devices get the new song within about 40 seconds.
- Lyrics are optional, one line each: `0:12 words`. A new song without them shows no lyrics.
- Some YouTube videos block playing on other sites. If so, use another upload of the song.
- Private messages are only sent to someone who has the password.
