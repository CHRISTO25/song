/* Two JSON files in Netlify Blobs (no setup needed) */
import { getStore } from "@netlify/blobs";

const blobs = () => getStore({ name: "candlelight", consistency: "strong" });
export const store = {
  read: (name) => blobs().get(name, { type: "json" }),
  write: (name, data) => blobs().setJSON(name, data),
};
