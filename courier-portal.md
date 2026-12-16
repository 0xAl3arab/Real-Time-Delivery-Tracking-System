# Courier Portal: Files, Structure, and Data Flow

This guide explains the courier portal in simple terms: which files make it work, where its data comes from, and how an action travels from the screen to the backend and database.

## 1. What the courier portal does

The courier portal is the page at `/courier`. A delivery courier can:

- See the current delivery run and the packages assigned to it.
- Confirm package pickup before starting the run.
- Start and finish the run when the backend rules allow it.
- Select a package and view its route on the map.
- Mark a package delivered or report a failure with a reason.
- Share GPS location while a run is active.
- View delivery attempt history.

The dispatcher prepares runs in the admin portal. The courier sees the run, chooses which package to deliver next, and records the result.

## 2. File hierarchy

```text
Frontend/
  src/
    App.jsx                              Route and page access setup
    pages/
      CourierPortal.jsx                  Courier screen and user actions
    components/
      ProtectedRoute.jsx                 Requires a signed-in courier account
      CourierRouteMap.jsx                Map, route, guidance, GPS marker
      Pagination.jsx                     Previous/next page buttons
    context/
      AuthContext.jsx                    Current user, login, logout
    api/
      client.js                          Shared HTTP request helper
      courierApi.js                      Courier API functions and GPS transport
    realtime.js                          Shared Socket.IO client connection
    index.css                            Courier portal styling
  public/
    openfreemap-liberty.json             Map style file

Backend/
  src/
    server.js                            Starts HTTP server and Socket.IO
    app.js                               Express setup and API route mounting
    middleware/
      authMiddleware.js                  Checks login and user role
    config/
      db.js                              PostgreSQL pool and transactions
    db/
      schema.sql                         Tables and relationships
    modules/courier/
      courier.routes.js                  Courier API endpoints and protection
      courier.controller.js              Reads request, calls service, sends response
      courier.validation.js              Validates courier request data
      courier.service.js                 Courier rules and database queries
    realtime.js                          Socket events, room updates, GPS receiver
```

## 3. How the page is reached and protected

`Frontend/src/App.jsx` connects the `/courier` URL to the portal and wraps it in `ProtectedRoute`:

```jsx
<Route
  path="/courier"
  element={
    <ProtectedRoute allowedRoles={['DELIVERY']}>
      <CourierPortal />
    </ProtectedRoute>
  }
/>
```

`ProtectedRoute.jsx` reads the current user from `AuthContext`. While the session is loading it shows a loading message. If there is no user, or the user's role is not `DELIVERY`, it redirects to login.

`AuthContext.jsx` gets the existing session from the backend when the app starts. The shared HTTP client sends the login cookie with requests:

```js
fetch(`/api${path}`, {
  ...options,
  credentials: options.credentials ?? 'include',
});
```

This is where the courier name shown in the portal comes from: `CourierPortal.jsx` calls `useAuth()` and reads `user.name`.

## 4. The courier page loads its data

The main component is `Frontend/src/pages/CourierPortal.jsx`. Its `loadData` function requests three things at the same time:

```js
const [packageData, historyData, runData] = await Promise.all([
  getMyPackages(),
  getMyHistory(),
  getMyRun(),
]);

setPackages(packageData.packages);
setHistory(historyData.attempts);
setCurrentRun(runData.run);
```

The page calls `loadData` when it first opens and then every 30 seconds. The Refresh button calls it again manually. This regular refresh is HTTP polling for page data; it is separate from the live GPS socket updates.

The source functions are in `Frontend/src/api/courierApi.js`. The shared `apiRequest` helper in `Frontend/src/api/client.js` adds `/api`, includes cookies, parses JSON, and throws an error if the response is not successful.

The data path is:

```text
CourierPortal.jsx
  -> courierApi.js
  -> client.js fetches /api/...
  -> courier.routes.js checks courier login and role
  -> courier.controller.js calls courier.service.js
  -> courier.service.js queries PostgreSQL
  -> JSON response returns to CourierPortal.jsx
```

## 5. Courier API routes

`Backend/src/modules/courier/courier.routes.js` applies these checks to every courier endpoint:

```js
router.use(requireAuth, requireRole("DELIVERY"));
```

The route table is then declared:

```js
router.get("/me/packages", controller.listMyPackages);
router.patch("/packages/:id/status", controller.updatePackageStatus);
router.put("/location", controller.updateLocation);
router.get("/me/history", controller.listMyHistory);
router.post("/trips/start", controller.startRun);
router.get("/trips/me", controller.getMyRun);
router.post("/trips/end", controller.endRun);
```

Because `app.js` mounts these routes at `/api/courier`, the full paths include that prefix, for example `GET /api/courier/trips/me`.

| Page function | HTTP request | Backend service function |
|---|---|---|
| Load active packages | `GET /api/courier/me/packages` | `listCourierPackages` |
| Load current run | `GET /api/courier/trips/me` | `getCourierCurrentRun` |
| Load history | `GET /api/courier/me/history` | `listCourierHistory` |
| Change package status | `PATCH /api/courier/packages/:id/status` | `updatePackageStatus` |
| Start current run | `POST /api/courier/trips/start` | `startCourierRun` |
| Finish current run | `POST /api/courier/trips/end` | `endCourierRun` |
| Save GPS over HTTP fallback | `PUT /api/courier/location` | `updateCourierLocation` |

The controller takes the courier ID from the authenticated request (`req.user.id`). The client cannot choose another courier ID in the request body.

## 6. Where package and run details come from

`listCourierPackages` in `courier.service.js` reads active packages assigned to the signed-in courier. It joins the package to its shop so the portal can show shop details. It returns fields such as tracking number, recipient, phone, address, city, amount, status, run ID and stop order.

`getCourierCurrentRun` looks for this courier's latest run whose status is `PLANNED` or `ACTIVE`. It then loads all packages whose `trip_id` matches that run. This is why the current run panel can show both the run number/status and its package list.

The page combines those responses for display. For example, `packagesInCurrentRun` matches packages from the run response with the package list and attaches the current run ID. Other assigned packages are those whose `tripId` does not match the current run.

The run button is enabled only when the run is planned, contains packages and every package is picked up:

```js
const canStartRun = currentRun?.status === 'PLANNED'
  && currentRunPackages.length > 0
  && currentRunPackages.every((pkg) => pkg.status === 'PICKED_UP');
```

This check improves the interface, but the backend checks the same important rule again. The backend is authoritative; a user could bypass frontend button state by sending a request directly.

## 7. Starting and finishing a run

When the courier presses **Start deliveries**, `handleStartRun` calls `startRun()` from `courierApi.js`, then reloads the page data. The backend's `startCourierRun`:

1. Finds a planned run for this courier.
2. Loads its packages and verifies that each is `PICKED_UP`.
3. Changes the run to `ACTIVE`.
4. Changes those packages to `IN_TRANSIT`.
5. Publishes package status changes to tracking subscribers.

These related database updates run inside a transaction. If a validation fails, the transaction is rolled back and the run is not partially started.

The **Finish run** button calls `endRun()`. The backend checks that no package remains in an unresolved state such as `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT` or `FAILED`. Then it marks the run as `ENDED` and stores its end time.

## 8. Changing package status

The available actions depend on run and package status. In a planned run, an assigned package can be marked `PICKED_UP`. In an active run, a package in transit can be marked `DELIVERED` or reported as `FAILED`.

When the courier selects **Report failure**, the page opens a modal and requires a failure reason. Submitting it calls `updatePackageStatus(packageId, 'FAILED', failureReason)`.

The backend `updatePackageStatus` checks that:

- The package exists and belongs to the signed-in courier.
- The status transition is allowed.
- Pickup happens only in a planned run.
- Delivery outcomes happen only in an active run.

It updates the package in a database transaction. For `DELIVERED` or `FAILED`, it also inserts a row into `delivery_attempts`, including package ID, courier ID, run ID, result and failure reason. It then publishes the updated status to public tracking subscribers.

The courier reports a failure in this portal. The retry or return decision is handled outside this status form. A retry keeps the package in its original active run; a return clears its courier/run assignment so an administrator can assign it again.

## 9. GPS location: from browser to database and socket

The courier portal starts GPS sharing only while the current run is `ACTIVE`:

```js
if (currentRun?.status !== 'ACTIVE') {
  setCurrentPosition(null);
  return;
}

const watcher = navigator.geolocation.watchPosition(
  shareLocation,
  reportLocationError,
  { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
);
```

Each `shareLocation` callback updates local page state and calls `sendCourierLocation(latitude, longitude)`. That helper sends `courier:location` over Socket.IO. If the socket is unavailable or does not respond within five seconds, it uses `PUT /api/courier/location` as a fallback.

The backend socket handler authenticates the courier, checks latitude and longitude, and calls `updateCourierLocation`. That service:

1. Saves latitude, longitude and `last_location_at` in `delivery_profiles`.
2. Finds this courier's packages with status `IN_TRANSIT`.
3. Publishes a `tracking:location` update to each package's tracking room.

Therefore the courier's own map receives GPS in local React state, while customer tracking pages receive it through Socket.IO rooms. The backend also stores the latest position, so a later tracking request can show the last saved position as its initial value.

## 10. Map and route component

`Frontend/src/components/CourierRouteMap.jsx` owns the courier map. `CourierPortal.jsx` gives it these important props:

```jsx
<CourierRouteMap
  currentPosition={currentPosition}
  locationSharing
  destination={selectedPackage ? {
    id: selectedPackage.id,
    label: selectedPackage.customerName,
    ...selectedCoordinates,
  } : null}
  otherDestinations={mapDestinations}
  onSelectDestination={setSelectedPackageId}
/>
```

- `currentPosition` comes from the browser's GPS callback in `CourierPortal.jsx`.
- `destination` comes from the selected package's stored latitude and longitude.
- `otherDestinations` are other in-transit packages in the same run that have valid coordinates.
- `onSelectDestination` lets a stop button select a different package in the run.
- `locationSharing` tells the map whether live navigation is active.

The map component creates the MapLibre map using `public/openfreemap-liberty.json`. It creates a `FerrostarCore`, gives it the configured Valhalla URL (`VITE_VALHALLA_URL`, with a public default), and uses the live GPS position as its location provider. Ferrostar requests a route from Valhalla. The map displays the route line, courier marker and destination markers.

As the courier moves, the component updates the marker and route progress. Ferrostar supplies the next navigation instruction, remaining distance and duration. The map follows with bearing and pitch while follow mode is on. Dragging disables follow mode; the **Recenter** button turns it back on. When Ferrostar reports completion, the component displays the arrival message. If Ferrostar detects deviation from the route, the component requests a replacement route.

The **Navigate** link is constructed by `mapsDirectionsUrl` in `CourierPortal.jsx` and opens Google Maps with the destination. The customer call button uses a `tel:` link built from the package phone number.

## 11. Pagination and history

`Pagination.jsx` is a small reusable component. It displays the current page and calls `onPageChange(page - 1)` or `onPageChange(page + 1)` when the user presses the buttons.

In `CourierPortal.jsx`, the current run's packages and history are paginated in the browser. The page size is 10. The source arrays are sliced to produce the rows shown on the current page. History records come from `listCourierHistory`, which returns up to the latest 100 attempts for the signed-in courier.

## 12. Short end-to-end summary

```text
Admin prepares a run
  -> courier portal loads run and packages with HTTP
  -> courier picks up packages and starts the run
  -> browser GPS updates the courier page
  -> location is sent to backend by socket, with HTTP fallback
  -> backend validates and saves location
  -> backend broadcasts location to rooms for in-transit packages
  -> courier selects a package, navigates, and records a result
  -> backend validates status, stores the result, and refreshes public tracking
```
