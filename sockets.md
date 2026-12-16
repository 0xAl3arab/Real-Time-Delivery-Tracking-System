# How Socket.IO Works in This Application

This guide explains the actual socket code and the order in which it runs. In this project, Socket.IO is used for two things:

1. Receiving the courier's GPS coordinates.
2. Sending package location and status changes to people tracking that package.

## 1. Start the socket server

The HTTP server is created from Express, then Socket.IO is attached to that same server.

`Backend/src/server.js`

```js
const httpServer = http.createServer(app);
initRealtime(httpServer);
httpServer.listen(PORT, () => {
  console.log(`Server running on port: ${PORT}`);
});
```

`Backend/src/realtime.js`

```js
io = new Server(httpServer, {
  cors: {
    origin: allowedSocketOrigins(),
    credentials: true,
  },
});

io.on("connection", (socket) => {
  // The server listens for socket events here.
});
```

`connection` is a built-in Socket.IO event. It runs when a browser establishes a socket connection. The server gives that connection a `socket` object. The socket has its own automatically assigned ID and can join or leave rooms.

## 2. Create the frontend socket connection

`Frontend/src/realtime.js`

```js
const socketUrl = import.meta.env.VITE_SOCKET_URL || "http://127.0.0.1:5000";

export const trackingSocket = io(socketUrl, {
  transports: ["websocket", "polling"],
  withCredentials: true,
  autoConnect: true,
});
```

- `VITE_SOCKET_URL` chooses the backend address. If it is missing, the local backend URL is used.
- `autoConnect: true` connects when this module is loaded.
- `transports` allows WebSocket, with polling as another transport option.
- `withCredentials: true` lets the browser include cookies in the socket handshake. The backend uses the login cookie to authenticate courier GPS updates.
- Room membership and broadcasts are Socket.IO features. They do not depend on `withCredentials`. The cookie is for identifying/authorizing the courier, not for creating rooms.

After login, the app can reconnect the socket so the new session cookie is used:

```js
export function reconnectTrackingSocketWithSession() {
  trackingSocket.disconnect();
  trackingSocket.connect();
}
```

## 3. The room: who names it and who joins it?

The backend creates a tracking room when it receives the `tracking:subscribe` event. The room name is built from the normalized tracking number:

```js
const normalized = trackingNumber.trim().toUpperCase();
socket.join(`tracking:${normalized}`);
```

For example, package `DLV-A8088F01` uses the room:

```text
tracking:DLV-A8088F01
```

The **backend chooses the room name and adds the tracking page's socket to it**. The frontend does not call `join` directly. Any connected tracking page that subscribes to the same tracking number joins the same room. A room is a delivery group for socket connections; it is not a database table and it does not store package data.

The courier does **not** join a package tracking room to send GPS. The courier sends GPS to the server; the server then broadcasts that position to each in-transit package room assigned to that courier.

## 4. Courier sends a GPS position

The browser asks for GPS updates in `Frontend/src/pages/CourierPortal.jsx` using `navigator.geolocation.watchPosition`. When a position arrives, the page calls:

```js
sendCourierLocation(latitude, longitude);
```

That helper is in `Frontend/src/api/courierApi.js`:

```js
export function sendCourierLocation(latitude, longitude) {
  if (!trackingSocket.connected) {
    return updateCourierLocation(latitude, longitude)
      .then((location) => ({ location, transport: "http" }));
  }

  return new Promise((resolve) => {
    trackingSocket.timeout(5000).emit(
      "courier:location",
      { latitude, longitude },
      (timeoutError, response) => {
        if (!timeoutError && response?.ok) {
          resolve({ location: response.location, transport: "socket" });
          return;
        }

        updateCourierLocation(latitude, longitude)
          .then((location) => resolve({ location, transport: "http" }))
          .catch((error) => resolve({ error }));
      }
    );
  });
}
```

The event sent to the backend is:

```text
courier:location
```

Its data looks like:

```js
{ latitude: 33.5731, longitude: -7.5898 }
```

The final callback is an **acknowledgement**. The server calls it with a success or error result. If the socket is disconnected, or the acknowledgement does not arrive within five seconds, the helper sends the same location through the HTTP endpoint instead.

## 5. Backend checks and saves the GPS position

`Backend/src/realtime.js` handles the courier event:

```js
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

  const location = await updateCourierLocation(courier.id, { latitude, longitude });
  acknowledge?.({ ok: true, location });
});
```

`authenticateCourierSocket` reads the login cookie, verifies its JWT and checks that the user is an active delivery courier. This authentication is required for sending GPS. The public tracking subscription below does not use this courier authentication.

`Backend/src/modules/courier/courier.service.js` saves the position in `delivery_profiles` and finds packages currently in transit for this courier:

```js
await pool.query(
  `UPDATE delivery_profiles
   SET latitude = $1, longitude = $2,
       last_location_at = CURRENT_TIMESTAMP,
       updated_at = CURRENT_TIMESTAMP
   WHERE user_id = $3
   RETURNING latitude, longitude, last_location_at AS "lastLocationAt"`,
  [latitude, longitude, courierId]
);

const { rows: packages } = await pool.query(
  `SELECT tracking_number AS "trackingNumber"
   FROM packages
   WHERE assigned_to = $1 AND status = 'IN_TRANSIT'`,
  [courierId]
);
```

After saving, the service calls `publishCourierLocation` for those tracking numbers. The GPS is not broadcast to every connected socket. It is sent to the room for each in-transit package assigned to this courier.

## 6. A customer subscribes to a package

`Frontend/src/pages/TrackingPage.jsx` listens for status and location events and emits a subscription when a package has been found:

```js
trackingSocket.emit(
  "tracking:subscribe",
  { trackingNumber: packageInfo.trackingNumber },
  (response) => {
    if (response?.ok && response.location) {
      setLiveLocation(response.location);
    }
  }
);

trackingSocket.on("tracking:status", onStatus);
trackingSocket.on("tracking:location", onLocation);
```

The backend receives `tracking:subscribe`, cleans and uppercases the tracking number, checks that the package exists, leaves any previous tracking room for this socket, and joins the matching room:

```js
for (const room of [...socket.rooms]) {
  if (room.startsWith("tracking:")) socket.leave(room);
}

socket.join(`tracking:${normalized}`);
```

It also queries the package status and the courier's last saved position. The acknowledgement returns an initial snapshot:

```js
acknowledge?.({
  ok: true,
  location: getTrackingLocation(rows[0]),
});
```

This initial snapshot is useful even before the next GPS event arrives. The normal HTTP tracking request also returns the last saved location as part of the package information. Socket.IO then keeps the page updated.

The tracking subscription is public: knowing a valid tracking number is enough to subscribe. It does not require the customer to log in. The backend only returns the public tracking data and shares a position when the package is in transit and coordinates are present.

## 7. Location and status broadcasts

The backend sends a location update to the package room with:

```js
io.to(`tracking:${trackingNumber}`).emit("tracking:location", {
  trackingNumber,
  ...location,
});
```

The receiving page's `onLocation` handler stores the latitude, longitude and timestamp in React state. The map reads that state and moves the courier marker.

Package status changes are sent to the same room:

```js
io.to(`tracking:${trackingNumber}`).emit("tracking:status", {
  trackingNumber,
  status: packageStatus,
  updatedAt,
});
```

The status publish function is called after relevant package and assignment updates. The tracking page's `onStatus` handler updates the displayed status. If the new status is no longer `IN_TRANSIT`, it clears the live location from the page.

## 8. Stop tracking and clean up

When the tracking page changes package or unmounts, it sends:

```js
trackingSocket.emit("tracking:unsubscribe", { trackingNumber });
```

The backend leaves the room:

```js
socket.leave(`tracking:${trackingNumber.trim().toUpperCase()}`);
```

The page also removes only its own event listeners with `trackingSocket.off(...)`. This prevents an old page subscription from continuing to update the interface.

## Event list

| Event | Direction | Purpose |
|---|---|---|
| `connection` | Socket.IO server event | A browser socket has connected. |
| `connect` / `disconnect` | Socket.IO client events | Update the page's connection indicator. |
| `courier:location` | Courier browser to backend | Send a courier's GPS position; requires an authenticated courier. |
| `tracking:subscribe` | Tracking page to backend | Join the room for one tracking number and request the initial location. |
| `tracking:unsubscribe` | Tracking page to backend | Leave the room for that tracking number. |
| `tracking:location` | Backend to tracking room | Send the latest courier coordinates to subscribers. |
| `tracking:status` | Backend to tracking room | Send a package status change to subscribers. |

## One-line summary

The courier sends GPS to the backend; the backend saves it and broadcasts it to the `tracking:<tracking number>` room; each tracking page in that room updates its map.
