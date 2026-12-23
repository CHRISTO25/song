import { getSong } from "../server/core.js";
import { store } from "../server/vercel-store.js";
export const GET = () => getSong(store);
