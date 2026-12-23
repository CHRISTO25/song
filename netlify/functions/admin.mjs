import { admin } from "../../server/core.js";
import { store } from "../../server/netlify-store.js";
export default (request) => admin(request, store);
export const config = { path: "/api/admin", method: "POST" };
