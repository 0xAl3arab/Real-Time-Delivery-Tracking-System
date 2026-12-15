# Customer Tracking Portal

## Files used by the customer tracking portal

### Frontend

- `Frontend/src/main.jsx`
- `Frontend/src/App.jsx`
- `Frontend/src/pages/TrackingPage.jsx`
- `Frontend/src/components/TrackingRouteMap.jsx`
- `Frontend/src/components/BrandMark.jsx`
- `Frontend/src/api/courierApi.js`
- `Frontend/src/api/client.js`
- `Frontend/src/realtime.js`
- `Frontend/src/index.css`
- `Frontend/public/openfreemap-liberty.json`
- `Frontend/vite.config.js`
- `Frontend/package.json`

### Backend

- `Backend/src/server.js`
- `Backend/src/app.js`
- `Backend/src/modules/tracking/tracking.routes.js`
- `Backend/src/modules/tracking/tracking.controller.js`
- `Backend/src/modules/tracking/tracking.validation.js`
- `Backend/src/modules/tracking/tracking.service.js`
- `Backend/src/realtime.js`
- `Backend/src/modules/courier/courier.routes.js`
- `Backend/src/modules/courier/courier.controller.js`
- `Backend/src/modules/courier/courier.service.js`
- `Backend/src/modules/packages/packages.service.js`
- `Backend/src/config/db.js`
- `Backend/src/middleware/errorHandler.js`
- `Backend/src/utils/validation.js`
- `Backend/src/db/schema.sql`

## What the portal does

The customer opens `/track`, enters a package tracking number, and sees the package status, delivery activity, destination, and—while the package is in transit—the courier's live location and route.

## Architecture

```mermaid
flowchart TD
    Browser[Customer browser]
    Page[TrackingPage.jsx]
    Api[Frontend apiRequest]
    Vite[Vite /api proxy in development]
    Route[Tracking route and rate limiter]
    Controller[Tracking controller]
    Validation[Tracking number validation]
    Service[Public tracking service]
    DB[(PostgreSQL)]

    Page -->|trackPackage(number)| Api
    Api -->|GET /api/tracking/:trackingNumber| Vite
    Vite --> Route
    Route --> Controller
    Controller --> Validation
    Controller --> Service
    Service -->|package, shop, courier location, attempts| DB
    Service --> Controller
    Controller --> Api
    Api --> Page
```

The Vite proxy is used in development. In production, the frontend must be hosted or configured so `/api` reaches the backend.

## Package lookup, step by step

1. `TrackingPage.jsx` holds the tracking number in React state. Its form is controlled by that state, and submitting it calls `handleSubmit`.
2. `handleSubmit` calls `trackPackage` in `Frontend/src/api/courierApi.js`. Despite the filename, this function is used by the customer tracking page.
3. `trackPackage` URL-encodes the number and calls `apiRequest` in `Frontend/src/api/client.js`.
4. `apiRequest` sends `GET /api/tracking/{trackingNumber}`. In development, `Frontend/vite.config.js` proxies that path to the backend.
5. `Backend/src/app.js` mounts the tracking router at `/api/tracking`.
6. `tracking.routes.js` applies a limit of 20 tracking searches per minute, then calls the tracking controller.
7. `tracking.controller.js` validates the supplied number and calls `tracking.service.js`.
8. `tracking.service.js` normalizes the number to uppercase, looks up the package and shop, reads the courier location and delivery attempts, and returns a public tracking object. It does not include the customer's private phone number or full address.
9. The page displays the result. `TrackingRouteMap.jsx` receives the destination and current courier location as props.

## Live location and status updates

```mermaid
sequenceDiagram
    participant Courier as Courier browser
    participant Server as Backend Socket.IO
    participant DB as PostgreSQL
    participant Customer as Customer tracking page

    Customer->>Server: tracking:subscribe(tracking number)
    Server->>DB: Find package and current courier location
    Server-->>Customer: Acknowledge with current location, if in transit
    Server-->>Customer: Join tracking room for that number
    Courier->>Server: courier:location(latitude, longitude)
    Server->>DB: Save courier location and timestamp
    Server-->>Customer: tracking:location(latitude, longitude, timestamp)
    Server-->>Customer: tracking:status when package status changes
```

- The customer page creates the shared Socket.IO connection in `Frontend/src/realtime.js`.
- When a package is loaded, `TrackingPage.jsx` subscribes to its tracking room and listens for `tracking:location` and `tracking:status` events. When the page changes packages or closes, it removes the listeners and unsubscribes.
- The courier sends GPS updates through the `courier:location` socket event. The backend also has an HTTP location endpoint for courier updates.
- `courier.service.js` saves the location in `delivery_profiles`. It broadcasts that location only to tracking rooms for packages assigned to that courier with status `IN_TRANSIT`.
- Package status changes are broadcast through `publishPackageStatus` in `Backend/src/realtime.js`.
- The database tables involved are `packages`, `shops`, `delivery_profiles`, and `delivery_attempts`, defined in `Backend/src/db/schema.sql`.

## Map and route

1. `TrackingPage.jsx` passes `destination` and `courierLocation` to `TrackingRouteMap.jsx`.
2. `TrackingRouteMap.jsx` draws the customer map with MapLibre GL JS and loads the editable OpenFreeMap Liberty style from `Frontend/public/openfreemap-liberty.json`.
3. It asks Valhalla for a route from the courier's latest coordinates to the package destination. The URL is read from `VITE_VALHALLA_URL`; when it is not set, the component uses `https://valhalla1.openstreetmap.de`.
4. The route is rendered as GeoJSON with a dark outline and a brighter line. Separate map markers show the courier and the package destination.
5. As live coordinates arrive, the courier marker moves and the already-travelled part of the displayed line is shortened. The component limits route requests so small, frequent GPS changes do not all trigger a new request.
6. The map includes map attribution. The customer page shows map status or an error if location or routing data is unavailable; it does not provide turn-by-turn spoken or left/right instructions.

## What each backend layer is responsible for

| Layer | Files | Responsibility |
| --- | --- | --- |
| Route | `tracking.routes.js` | Matches the URL and applies the public tracking rate limit. |
| Controller | `tracking.controller.js` | Connects the HTTP request to validation and the service, then sends the response. |
| Validation | `tracking.validation.js`, `utils/validation.js` | Checks the tracking number and creates standard client errors. |
| Service | `tracking.service.js` | Reads the tracking data from PostgreSQL and shapes the public response. |
| Realtime | `realtime.js`, `courier.service.js` | Accepts courier GPS updates and broadcasts live status/location events. |
| Database | `config/db.js`, `db/schema.sql` | Creates the PostgreSQL pool, initializes the schema, and defines stored data. |

## Code patterns in this part of the app

- **React component:** a function such as `TrackingPage` returns the visible page. `TrackingRouteMap` is another component used inside it.
- **State:** `useState` stores values that change, such as the search text, result, loading state, and live location. Changing state makes React update the page.
- **Effect:** `useEffect` connects to external systems. Here it registers and removes Socket.IO listeners when the page or tracking number changes.
- **Props:** values passed from one component to another. `TrackingPage` passes the destination and courier location to `TrackingRouteMap`.
- **Arrow function:** `event => setTrackingNumber(event.target.value)` is a short function passed as a callback, in this case to the input's `onChange` event.
- **`async`/`await`:** lets `handleSubmit` wait for the HTTP lookup and handle success or failure in a readable sequence.
- **REST request:** `GET /api/tracking/:trackingNumber` asks the backend for the current tracking snapshot.
- **WebSocket event:** Socket.IO keeps a connection open so the server can send later changes without the page repeatedly asking for them.
- **Tracking room:** the backend groups a viewer with updates for a particular tracking number. The server only joins the requested room after checking that the package exists.
- **Controller/service pattern:** the controller handles the HTTP request; the service owns the database lookup and response data. The route applies request-level rules such as rate limiting.
- **Parameterized SQL:** database values are supplied separately, for example with `$1`, instead of being joined into SQL text. This prevents the tracking number from becoming executable SQL.
- **GeoJSON:** a standard JSON format for map features. The route line uses a `LineString`, while map markers use point coordinates.
- **Environment variable:** `VITE_VALHALLA_URL` configures the routing server without hard-coding a single server into the route request logic.

## Readability review

The customer tracking page and backend tracking module are already separated into clear responsibilities, and their main request flow is straightforward to follow. I did not find an unused function in the customer tracking page or tracking service during this review.

The hardest file in this flow is `TrackingRouteMap.jsx`. MapLibre is an imperative map library, so the component must coordinate map creation, cleanup, markers, route requests, live GPS changes, and rerouting. Those details make it longer than a normal React page. I left it unchanged because rewriting that lifecycle could affect the route display or the live map behavior. `trackPackage` is located in `courierApi.js`, which is a naming mismatch, but I left it there to avoid moving files or changing the import structure.
