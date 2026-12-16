# How the Delivery Ops Application Works

This guide explains the main parts of the application and how they connect: browser pages, backend requests, PostgreSQL, authentication, maps, sockets, rate limiting and CSV export. It focuses on the common patterns used throughout the project.

## 1. The application in one picture

```text
User in browser
  -> React page and components
  -> API helper sends HTTP request with login cookie
  -> Express route checks access and validates input
  -> Controller calls a service
  -> Service reads or updates PostgreSQL
  -> Controller returns JSON or a file
  -> React updates what the user sees

For live events:
Browser <-> Socket.IO <-> Express backend <-> PostgreSQL
```

The browser does not connect to PostgreSQL directly. Requests pass through the backend, which checks permissions and applies the application's rules before changing data.

## 2. Main folders and files

```text
Frontend/src/
  App.jsx                         Maps URLs to pages and sets page titles
  pages/                          Admin, courier, login and public tracking screens
  components/                     Reusable UI, maps, pagination and access guard
  api/client.js                   Shared HTTP request helper
  api/*Api.js                     Functions for calling each backend feature
  context/AuthContext.jsx         Current login session and user actions
  realtime.js                     Shared Socket.IO client
  index.css                       Shared visual styles

Backend/src/
  server.js                       Loads config, database schema, HTTP and sockets
  app.js                           Express middleware and route mounting
  config/db.js                    PostgreSQL connection pool and transaction helper
  db/schema.sql                   Tables, columns and relationships
  middleware/                     Login, role and error checks
  modules/                        Feature folders, each with routes/controller/service
  realtime.js                     Socket.IO events, authentication and tracking rooms
```

Feature modules include `auth`, `shops`, `couriers`, `packages`, `assignments`, `courier`, `dashboard` and `tracking`.

## 3. Starting the backend and connecting to PostgreSQL

`Backend/src/server.js` is the startup file. It loads environment settings, initializes the database schema, creates the HTTP server, attaches Socket.IO and starts listening:

```js
async function startServer() {
  await initDb();
  const httpServer = http.createServer(app);
  initRealtime(httpServer);
  httpServer.listen(PORT, () => {
    console.log(`Server running on port: ${PORT}`);
  });
}
```

Environment loading lives in `Backend/src/config/env.js`. It reads the root `.env`, checks required values and maps the PostgreSQL variable names to the backend's `DB_*` names when needed. The `.env` contains secrets and local settings, so it should not be committed or pasted into a presentation.

`Backend/src/config/db.js` creates a PostgreSQL `Pool`. A pool keeps reusable database connections available to the backend. Most service functions call `pool.query(...)` to run SQL. At startup, `initDb()` reads and executes `Backend/src/db/schema.sql`, which creates or updates the tables.

For multi-step changes, the helper `withTransaction` acquires one client and executes `BEGIN`, the requested work, then `COMMIT`. If a step fails, it executes `ROLLBACK`. This prevents partially completed operations such as a run being created while its packages were not attached.

Main tables:

- `users`: administrator and courier accounts.
- `delivery_profiles`: courier settings and latest GPS position.
- `shops`: package senders.
- `packages`: recipient, tracking number, status, price, assigned courier and run.
- `trips`: delivery runs and their state.
- `delivery_attempts`: each delivered or failed attempt, including time and run link.

## 4. How a browser request reaches the database

The shared frontend function in `Frontend/src/api/client.js` sends requests and includes cookies:

```js
export async function apiRequest(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: options.credentials ?? 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(getErrorMessage(data));
  return data;
}
```

The corresponding backend flow is:

```text
Express route -> controller -> service -> PostgreSQL
```

- **Route** chooses the handler and attaches middleware such as authentication, role checks or rate limits.
- **Controller** reads the URL, query parameters and request body. It validates input and chooses the response format.
- **Service** contains the domain rules and SQL queries.
- **Database** persists the result and returns rows.

For example, `GET /api/courier/me/packages` is mounted in `app.js`, protected in `courier.routes.js`, handled by `courier.controller.js`, and loaded by `listCourierPackages` in `courier.service.js`.

The backend also exposes `GET /health`. It runs `SELECT 1` and reports whether PostgreSQL can be reached.

## 5. Authentication and access control

The login service compares the submitted password with the stored bcrypt hash. When credentials are valid, it signs a JWT:

```js
const token = jwt.sign(
  { id: user.id, role: user.role },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
);
```

The auth controller stores that token in an HTTP-only cookie. The browser includes it on later HTTP requests because `apiRequest` uses `credentials: 'include'`.

`requireAuth` reads and verifies the token, loads the user and sets `req.user`. `requireRole("ADMIN")` or `requireRole("DELIVERY")` then checks whether the current user can use that route. For example, assignment and dashboard routes require an administrator; courier routes require a delivery account.

The frontend has a related check. `AuthContext` loads the current session and stores the user in React state. `ProtectedRoute` redirects users who are logged out or have the wrong role. The frontend check controls navigation and display; the backend middleware is the security boundary.

## 6. Business modules and the delivery lifecycle

### Package and shop management

An administrator creates a shop and its packages. A package includes the tracking number, recipient contact, address, city, optional map coordinates, status and amount to collect. Package routes and services validate input and persist the data.

### Courier assignment and runs

Assignment first connects packages to a courier. The administrator then prepares a run by grouping selected packages into a delivery session. A courier can have at most one planned or active run. Each package stores its run ID and stop order.

The courier confirms pickup and starts the run. The backend checks all packages are picked up, changes the run to `ACTIVE` and changes its packages to `IN_TRANSIT`. Once all packages are resolved, the courier can finish the run. The backend uses a transaction for operations that update the run and several packages together.

### Package outcomes

For an active run, the courier can mark a package `DELIVERED` or report it `FAILED` with a reason. The backend verifies package ownership and allowed status transitions. It records each delivery outcome in `delivery_attempts`. Failed packages can be retried in the same active run or returned to the depot for reassignment.

## 7. CSV export

The admin history export shows a typical file-download flow:

1. The frontend opens the dashboard history export URL with selected filters.
2. `dashboard.routes.js` requires an authenticated administrator.
3. `dashboard.controller.js` validates the filter query and calls `exportDeliveryHistoryCsv`.
4. `dashboard.service.js` queries packages, shops and couriers and formats the rows as CSV.
5. The controller sets `Content-Type: text/csv` and `Content-Disposition: attachment` and sends the CSV text.
6. The browser downloads it as `delivery-history.csv`.

The service quotes CSV fields and doubles quotation marks inside values. This protects commas, quotes and line breaks in names or addresses from breaking the file's columns. The export contains tracking number, shop, courier, customer, phone, city, COD amount, status and update time.

The relevant files are `Backend/src/modules/dashboard/dashboard.routes.js`, `dashboard.controller.js`, `dashboard.service.js` and the export URL helper in `Frontend/src/api/dashboardApi.js`.

## 8. Maps and route calculation

The courier map and public tracking map both use MapLibre GL JS with the project's OpenFreeMap style file at `Frontend/public/openfreemap-liberty.json`.

The courier map has an additional navigation flow:

- `CourierPortal.jsx` gets the destination coordinates from the selected package.
- `CourierRouteMap.jsx` renders the map and courier marker.
- The component provides live GPS locations to Ferrostar.
- Ferrostar requests a driving route from Valhalla using `VITE_VALHALLA_URL`, with a public default if the variable is not set.
- The map displays the route, next instruction, remaining distance and time. It follows the courier and can reroute if the courier deviates.

The public tracking map receives a package destination and courier position. It displays a route for the viewer, but it does not expose the courier's turn-by-turn navigation controls. Map tiles and routing rely on internet services, so they can be affected by connectivity or provider availability.

## 9. Socket.IO and live updates

Socket.IO is attached to the same HTTP server as Express. The frontend creates one shared socket in `Frontend/src/realtime.js`. It uses `VITE_SOCKET_URL`, sends cookies with `withCredentials: true`, and connects automatically.

The courier portal gets GPS updates from `navigator.geolocation.watchPosition`. It sends each position to the backend using the `courier:location` socket event. If the socket is down or times out, `courierApi.js` falls back to `PUT /api/courier/location`.

The backend authenticates courier GPS events, validates coordinates and saves the latest position to `delivery_profiles`. It finds that courier's packages in transit and sends `tracking:location` events to rooms named `tracking:<tracking number>`.

The public tracking page emits `tracking:subscribe` to join a package room. The backend creates/joins the room with `socket.join(...)`, sends the initial saved position as an acknowledgement, then sends later positions and `tracking:status` updates to the room. On page cleanup, the tracking client emits `tracking:unsubscribe` and leaves the room.

Rooms are groups of connected sockets. The backend chooses the room name and joins the tracking page. The courier does not join a tracking room to send GPS; the server forwards the GPS update to the relevant package rooms.

For detailed event snippets and room behavior, see [sockets.md](sockets.md). For the courier screen's own code flow, see [courier-portal.md](courier-portal.md).

## 10. Public tracking rate limit

The route `GET /api/tracking/:trackingNumber` is public, so it is guarded with `express-rate-limit` in `Backend/src/modules/tracking/tracking.routes.js`:

```js
const trackingLookupLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});
```

This configuration permits up to 20 searches per client within one minute. The limit is enforced by the backend, not just by a browser counter, so directly calling the API does not bypass the rule. When the limit is exceeded, the route sends a message asking the user to wait. If the backend is deployed as multiple instances, a shared rate-limit store is needed for one common counter across all instances.

## 11. Common terms

- **HTTP request**: A browser asks the backend for data or requests a change. It normally gets one response.
- **Socket event**: A named message sent over an open connection. The server can send it later when something changes.
- **Room**: A server-side group of sockets that should receive the same event, such as clients tracking one package.
- **JWT**: A signed token that carries a user's identity and role. This project stores it in an HTTP-only cookie.
- **Service**: Backend module that applies a business rule and queries the database.
- **Controller**: Backend function that connects an HTTP request to a service and formats the response.
- **Transaction**: A group of database changes that all commit together or all roll back.
- **COD**: Cash on Delivery, the amount that the courier may collect from the customer.

## 12. Limits and careful claims

- GPS needs browser permission, a suitable device and a working network.
- Maps and routes depend on external tile and routing services.
- The current project does not state a measured maximum number of users. Do not claim a user capacity without load testing.
- The rate limiter is configured in the backend, but distributed deployments need shared state across server instances.
- The current realtime events focus on courier location and package tracking; not every admin screen has push notifications for every change.
- Local development credentials and secrets must not be included in a presentation or committed to the repository.
