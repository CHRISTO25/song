/* Two JSON files in a PRIVATE Vercel Blob store */
import { get, put } from "@vercel/blob";

export const store = {
  async read(name) {
    const r = await get(name, { access: "private", useCache: false });
    return r ? new Response(r.stream).json() : null;
  },
  async write(name, data) {
    await put(name, JSON.stringify(data), { access: "private", allowOverwrite: true, contentType: "application/json" });
  },
};
