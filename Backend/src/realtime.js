import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import pool from "./config/db.js";
import { updateCourierLocation } from "./modules/courier/courier.service.js";

let io = null;

function hasValidCoordinates(latitude, longitude) {
  const validLatitude = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90;
  const validLongitude = Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
  return validLatitude && validLongitude;
}

function getTrackingLocation(packageInfo) {
  if (packageInfo.status !== "IN_TRANSIT") return null;
  if (packageInfo.latitude === null || packageInfo.longitude === null) return null;

  return {
    latitude: packageInfo.latitude,
    longitude: packageInfo.longitude,
    lastLocationAt: packageInfo.lastLocationAt,
  };
}

function allowedSocketOrigins() {
  const configured = process.env.CLIENT_URL
    ? process.env.CLIENT_URL.split(",").map((origin) => origin.trim())
    : ["http://localhost:5173"];
  const origins = [];

  for (const origin of configured) {
    if (!origins.includes(origin)) {
      origins.push(origin);
    }

    try {
      const url = new URL(origin);
      if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
        url.hostname = url.hostname === "localhost" ? "127.0.0.1" : "localhost";
        if (!origins.includes(url.origin)) {
          origins.push(url.origin);
        }
      }
    } catch {
      // Keep malformed configured origins out of the CORS allowlist.
    }
  }
  return origins;
}

async function authenticateCourierSocket(socket) {
  if (socket.data.user?.role === "DELIVERY") return socket.data.user;
  const cookieHeader = socket.handshake.headers.cookie || "";
  const cookies = cookieHeader.split(";");
  let token = null;
  for (const cookie of cookies) {
    const trimmedCookie = cookie.trim();
    if (trimmedCookie.startsWith("token=")) {
      token = trimmedCookie.slice("token=".length);
      break;
    }
  }
  if (!token) return null;

  try {
    const payload = jwt.verify(decodeURIComponent(token), process.env.JWT_SECRET);
    const { rows } = await pool.query(
      `SELECT u.id, u.role, COALESCE(dp.is_active, TRUE) AS "isActive"
       FROM users u LEFT JOIN delivery_profiles dp ON dp.user_id = u.id
       WHERE u.id = $1`,
      [payload.id]
    );
    const user = rows[0];
    if (!user || !user.isActive || user.role !== "DELIVERY") return null;
    socket.data.user = user;
    return user;
  } catch {
    return null;
  }
}

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: allowedSocketOrigins(),
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    socket.on("courier:location", async ({ latitude, longitude } = {}, acknowledge) => {
      const courier = await authenticateCourierSocket(socket);
      if (!courier) {
        acknowledge?.({ ok: false, error: "Delivery courier access required" });
        return;
      }
      if (!hasValidCoordinates(latitude, longitude)) {
        acknowledge?.({ ok: false, error: "Invalid GPS coordinates" });
        return;
      }
      try {
        const location = await updateCourierLocation(courier.id, { latitude, longitude });
        acknowledge?.({ ok: true, location });
      } catch (error) {
        acknowledge?.({ ok: false, error: error.message || "Unable to save GPS location" });
      }
    });

    socket.on("tracking:subscribe", async ({ trackingNumber } = {}, acknowledge) => {
      try {
        const normalized = typeof trackingNumber === "string" ? trackingNumber.trim().toUpperCase() : "";
        if (!normalized) {
          acknowledge?.({ ok: false, error: "Tracking number is required" });
          return;
        }

        const { rows } = await pool.query(
          `SELECT p.id, p.tracking_number AS "trackingNumber", p.status,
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
          location: getTrackingLocation(rows[0]),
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
