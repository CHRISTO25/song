/* Makes /api work during `npm run dev`. Data is saved in the .data folder on your computer. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { admin, getSong } from "./server/core.js";

const store = {
  async read(name) {
    try { return JSON.parse(await readFile(`.data/${name}`, "utf8")); }
    catch (e) { if (e.code === "ENOENT") return null; throw e; }
  },
  async write(name, data) {
    await mkdir(".data", { recursive: true });
    await writeFile(`.data/${name}`, JSON.stringify(data, null, 2));
  },
};

export default function devApi() {
  return {
    name: "dev-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url.split("?")[0];
        if (path !== "/api/song" && path !== "/api/admin") return next();
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const request = new Request("http://localhost" + req.url, {
          method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined,
        });
        const r = path === "/api/song" ? await getSong(store) : await admin(request, store);
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await r.text());
      });
    },
  };
}
