import http from "node:http";
import "./config/env.js";
import app from "./app.js";
import { initDb } from "./config/db.js";
import { initRealtime } from "./realtime.js";

const PORT = Number(process.env.PORT) || 5001;

async function startServer() {
  await initDb();
  const httpServer = http.createServer(app);
  initRealtime(httpServer);
  httpServer.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`Port ${PORT} is already in use. Change PORT in the root .env or stop the process using it.`);
    } else {
      console.error("HTTP server error:", err);
    }
    process.exit(1);
  });
  httpServer.listen(PORT, () => {
    console.log(`Server running on port: ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
