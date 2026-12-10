import "./config/env.js";
import app from "./app.js";
import prisma from "./config/db.js";

const PORT = process.env.PORT || 5000;

async function startServer() {
  await prisma.$connect();
  app.listen(PORT, () => {
    console.log(`Server running on port: ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
