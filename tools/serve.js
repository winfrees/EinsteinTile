/**
 * Dev server for the hot-seat app.
 *
 *   npm run serve   ->  http://localhost:5173/apps/web/index.html
 */

import { startServer } from "./server.js";

const port = Number(process.env.PORT ?? 5173);
const { url } = await startServer(process.cwd(), port);
console.log(`EinsteinTile: ${url}`);
