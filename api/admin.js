import { admin } from "../server/core.js";
import { store } from "../server/vercel-store.js";
export const POST = (request) => admin(request, store);
