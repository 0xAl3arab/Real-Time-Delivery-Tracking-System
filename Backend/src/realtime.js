import { Server } from "socket.io";
import pool from "./config/db.js";

let io = null;

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:5173",
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    socket.on("tracking:subscribe", async ({ trackingNumber } = {}, acknowledge) => {
      try {
        const normalized = typeof trackingNumber === "string" ? trackingNumber.trim().toUpperCase() : "";
        if (!normalized) {
          acknowledge?.({ ok: false, error: "Tracking number is required" });
          return;
        }

        const { rows } = await pool.query(
          `SELECT p.id, p.tracking_number AS "trackingNumber",
                  p.assigned_to AS "courierId", dp.latitude, dp.longitude,
                  dp.last_location_at AS "lastLocationAt"
           FROM packages p
           LEFT JOIN delivery_profiles dp ON dp.user_id = p.assigned_to
           WHERE p.tracking_number = $1`,
          [normalized]
        );
        if (!rows[0]) {
          acknowledge?.({ ok: false, error: "Package not found" });
          return;
        }

        for (const room of [...socket.rooms]) {
          if (room.startsWith("tracking:")) socket.leave(room);
        }
        socket.join(`tracking:${normalized}`);

        acknowledge?.({
          ok: true,
          location: rows[0].latitude !== null && rows[0].longitude !== null
            ? {
                latitude: rows[0].latitude,
                longitude: rows[0].longitude,
                lastLocationAt: rows[0].lastLocationAt,
              }
            : null,
        });
      } catch (error) {
        acknowledge?.({ ok: false, error: "Unable to subscribe to tracking updates" });
      }
    });

    socket.on("tracking:unsubscribe", ({ trackingNumber } = {}) => {
      if (typeof trackingNumber === "string") {
        socket.leave(`tracking:${trackingNumber.trim().toUpperCase()}`);
      }
    });
  });

  return io;
}

export function publishPackageStatus(trackingNumber, packageStatus, updatedAt) {
  if (!io || !trackingNumber) return;
  io.to(`tracking:${trackingNumber}`).emit("tracking:status", {
    trackingNumber,
    status: packageStatus,
    updatedAt: updatedAt || new Date().toISOString(),
  });
}

export function publishCourierLocation(trackingNumbers, location) {
  if (!io) return;
  for (const trackingNumber of trackingNumbers) {
    if (!trackingNumber) continue;
    io.to(`tracking:${trackingNumber}`).emit("tracking:location", {
      trackingNumber,
      ...location,
    });
  }
}

export function getRealtimeServer() {
  return io;
}
