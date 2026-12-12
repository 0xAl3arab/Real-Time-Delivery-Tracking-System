import http from "node:http";
import "./config/env.js";
import app from "./app.js";
import { initDb } from "./config/db.js";
import { initRealtime } from "./realtime.js";

const PORT = process.env.PORT || 5000;

async function startServer() {
  await initDb();
  const httpServer = http.createServer(app);
  initRealtime(httpServer);
  httpServer.listen(PORT, () => {
    console.log(`Server running on port: ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
