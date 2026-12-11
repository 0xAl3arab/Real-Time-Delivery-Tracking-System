import "./config/env.js";
import app from "./app.js";
import { initDb } from "./config/db.js";

const PORT = process.env.PORT || 5000;

async function startServer() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`Server running on port: ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
