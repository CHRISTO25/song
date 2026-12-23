import { getSong } from "../../server/core.js";
import { store } from "../../server/netlify-store.js";
export default () => getSong(store);
export const config = { path: "/api/song" };
