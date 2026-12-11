import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import pool from "./config/db.js";
import { errorHandler } from "./middleware/errorHandler.js";
import assignmentsRoutes from "./modules/assignments/assignments.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import courierRoutes from "./modules/courier/courier.routes.js";
import couriersRoutes from "./modules/couriers/couriers.routes.js";
import dashboardRoutes from "./modules/dashboard/dashboard.routes.js";
import packagesRoutes from "./modules/packages/packages.routes.js";
import shopsRoutes from "./modules/shops/shops.routes.js";
import trackingRoutes from "./modules/tracking/tracking.routes.js";
import usersRoutes from "./modules/users/users.routes.js";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch {
    res.status(503).json({ status: "error", database: "disconnected" });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/courier", courierRoutes);
app.use("/api/couriers", couriersRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/shops", shopsRoutes);
app.use("/api/packages", packagesRoutes);
app.use("/api/assignments", assignmentsRoutes);
app.use("/api/tracking", trackingRoutes);

app.use(errorHandler);

export default app;
