import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { FerrostarCore } from '@stadiamaps/ferrostar-webcomponents';

const STYLE_URL = `${import.meta.env.BASE_URL}openfreemap-liberty.json`;
const VALHALLA_BASE_URL = import.meta.env.VITE_VALHALLA_URL || 'https://valhalla1.openstreetmap.de';
const VALHALLA_URL = getValhallaEndpoint(VALHALLA_BASE_URL);

function getValhallaEndpoint(value) {
  const endpoint = new URL(value);
  if (!endpoint.pathname || endpoint.pathname === '/') endpoint.pathname = '/route';
  return endpoint.toString().replace(/\/$/, '');
}

async function fetchValhalla(url, options) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Routing service returned HTTP ${response.status}.`);
    return response;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Route is taking too long to update.');
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function validPoint(point) {
  if (!point || point.latitude === null || point.longitude === null
    || point.latitude === undefined || point.longitude === undefined) return null;
  const latitude = Number(point.latitude);
  const longitude = Number(point.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  return { lat: latitude, lng: longitude };
}

function makeCourierMarker() {
  const element = document.createElement('div');
  element.className = 'tracking-courier-marker';
  element.innerHTML = '<span class="tracking-courier-marker__halo"></span><span class="tracking-courier-marker__arrow">▲</span>';
  return element;
}

function remainingCoordinates(route, courier) {
  if (!route?.geometry?.length || !courier) return [];

  // Start the displayed route at the closest point to the courier.
  let closestIndex = 0;
  let closestDistance = Infinity;
  for (let index = 0; index < route.geometry.length; index += 1) {
    const point = route.geometry[index];
    const distance = (point.lat - courier.lat) ** 2 + (point.lng - courier.lng) ** 2;
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  }
  const remaining = route.geometry.slice(closestIndex).map((point) => [point.lng, point.lat]);
  if (remaining.length > 1) remaining[0] = [courier.lng, courier.lat];
  return remaining;
}

function distanceMeters(a, b) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latDelta = radians(b.lat - a.lat);
  const lngDelta = radians(b.lng - a.lng);
  const haversine = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(lngDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function bearingDegrees(from, to) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const degrees = (radiansValue) => (radiansValue * 180) / Math.PI;
  const lat1 = radians(from.lat);
  const lat2 = radians(to.lat);
  const lngDelta = radians(to.lng - from.lng);
  const y = Math.sin(lngDelta) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lngDelta);
  return (degrees(Math.atan2(y, x)) + 360) % 360;
}

function setRouteLine(map, coordinates) {
  map.getSource('tracking-route')?.setData({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates },
    properties: {},
  });
}

function fitRouteOnMap(map, route, routeStart, destination) {
  const bounds = route.bbox
    ? new maplibregl.LngLatBounds(
      [route.bbox.sw.lng, route.bbox.sw.lat],
      [route.bbox.ne.lng, route.bbox.ne.lat]
    )
    : new maplibregl.LngLatBounds();

  if (!route.bbox) {
    route.geometry.forEach((point) => bounds.extend([point.lng, point.lat]));
  }
  if (bounds.isEmpty()) {
    bounds.extend([routeStart.lng, routeStart.lat]);
    bounds.extend([destination.lng, destination.lat]);
  }

  map.fitBounds(bounds, { padding: 55, maxZoom: 15, duration: 700 });
}

export default function TrackingRouteMap({ destination, courierLocation }) {
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const coreRef = useRef(null);
  const courierMarkerRef = useRef(null);
  const destinationMarkerRef = useRef(null);
  const destinationRef = useRef(null);
  const courierRef = useRef(null);
  const routeRef = useRef(null);
  const lastRoutePointRef = useRef(null);
  const previousCourierPointRef = useRef(null);
  const lastRouteAtRef = useRef(0);
  const requestActiveRef = useRef(false);
  const requestPendingRef = useRef(false);
  const mapLoadedRef = useRef(false);
  const userMovedMapRef = useRef(false);
  const hasFittedRef = useRef(false);
  const [routeStatus, setRouteStatus] = useState('');
  const [routeError, setRouteError] = useState('');
  const [mapLoaded, setMapLoaded] = useState(false);
  const [routeRefresh, setRouteRefresh] = useState(0);

  const destinationLatitude = destination?.latitude;
  const destinationLongitude = destination?.longitude;
  const courierLatitude = courierLocation?.latitude;
  const courierLongitude = courierLocation?.longitude;
  // Keep these points stable so GPS and destination changes control map updates.
  const destinationPoint = useMemo(
    () => validPoint({ latitude: destinationLatitude, longitude: destinationLongitude }),
    [destinationLatitude, destinationLongitude]
  );
  const courierPoint = useMemo(
    () => validPoint({ latitude: courierLatitude, longitude: courierLongitude }),
    [courierLatitude, courierLongitude]
  );
  const initialPointRef = useRef(courierPoint || destinationPoint);

  useEffect(() => {
    destinationRef.current = destinationPoint;
    courierRef.current = courierPoint;
    if (destinationMarkerRef.current && destinationPoint) {
      destinationMarkerRef.current.setLngLat([destinationPoint.lng, destinationPoint.lat]);
    }
  }, [destinationPoint, courierPoint]);

  // Create the map, route line, and markers once when the component appears.
  useEffect(() => {
    if (!mapElement.current) return undefined;
    const initialPoint = initialPointRef.current;
    const map = new maplibregl.Map({
      container: mapElement.current,
      style: STYLE_URL,
      center: initialPoint ? [initialPoint.lng, initialPoint.lat] : [-7.59, 33.57],
      zoom: initialPoint ? 13 : 2,
      attributionControl: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    mapRef.current = map;

    const core = new FerrostarCore();
    core.valhallaEndpointUrl = VALHALLA_URL;
    core.profile = 'auto';
    core.httpClient = fetchValhalla;
    coreRef.current = core;

    const onLoad = () => {
      mapLoadedRef.current = true;
      setMapLoaded(true);
      map.addSource('tracking-route', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'tracking-route-outline',
        type: 'line',
        source: 'tracking-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#092f55', 'line-width': 15 },
      });
      map.addLayer({
        id: 'tracking-route-line',
        type: 'line',
        source: 'tracking-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0878f9', 'line-width': 9 },
      });
      const currentDestination = destinationRef.current;
      if (currentDestination) {
        destinationMarkerRef.current = new maplibregl.Marker({ element: makePackageMarker(), anchor: 'center' })
          .setLngLat([currentDestination.lng, currentDestination.lat])
          .addTo(map);
      }
      const currentCourier = courierRef.current;
      if (currentCourier) {
        courierMarkerRef.current = new maplibregl.Marker({ element: makeCourierMarker(), anchor: 'center' })
          .setLngLat([currentCourier.lng, currentCourier.lat])
          .addTo(map);
      }
    };
    const onDrag = () => { userMovedMapRef.current = true; };
    map.once('load', onLoad);
    map.on('dragstart', onDrag);

    return () => {
      map.off('dragstart', onDrag);
      map.remove();
      mapRef.current = null;
      coreRef.current = null;
      courierMarkerRef.current = null;
      destinationMarkerRef.current = null;
      mapLoadedRef.current = false;
      setMapLoaded(false);
    };
  }, []);

  // Move the courier marker and remove the part of the route already travelled.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !courierPoint) return;
    courierRef.current = courierPoint;
    const previousCourierPoint = previousCourierPointRef.current;
    if (previousCourierPoint && distanceMeters(previousCourierPoint, courierPoint) > 4) {
      courierMarkerRef.current?.setRotation(bearingDegrees(previousCourierPoint, courierPoint));
    }
    previousCourierPointRef.current = courierPoint;
    if (!courierMarkerRef.current) {
      courierMarkerRef.current = new maplibregl.Marker({ element: makeCourierMarker(), anchor: 'center' })
        .setLngLat([courierPoint.lng, courierPoint.lat])
        .addTo(map);
    } else {
      courierMarkerRef.current.setLngLat([courierPoint.lng, courierPoint.lat]);
    }

    const routeCoordinates = remainingCoordinates(routeRef.current, courierPoint);
    if (routeCoordinates.length > 1) {
      setRouteLine(map, routeCoordinates);
    }
  }, [courierPoint]);

  // Avoid frequent route calls when GPS sends many small position updates.
  useEffect(() => {
    if (!destinationPoint || !courierPoint) {
      return undefined;
    }

    const lastPoint = lastRoutePointRef.current;
    const timeSinceLastRoute = Date.now() - lastRouteAtRef.current;
    if (lastPoint && timeSinceLastRoute < 15000 && distanceMeters(lastPoint, courierPoint) < 100) {
      return undefined;
    }
    if (requestActiveRef.current) {
      requestPendingRef.current = true;
      return undefined;
    }
    const map = mapRef.current;
    const core = coreRef.current;
    if (!map || !core || !mapLoadedRef.current) return undefined;

    requestActiveRef.current = true;
    requestPendingRef.current = false;
    setRouteStatus(routeRef.current ? 'Updating route…' : 'Finding route…');
    setRouteError('');
    const routeStart = courierPoint;

    (async () => {
      try {
        const routes = await core.getRoutes(
          {
            coordinates: routeStart,
            horizontalAccuracy: 25,
            courseOverGround: { degrees: 0 },
            timestamp: Date.now(),
            speed: null,
          },
          [{ coordinate: destinationPoint, kind: 'Break' }]
        );
        const route = routes[0];
        if (!route?.geometry?.length) throw new Error('No route was found for this delivery.');
        routeRef.current = route;
        lastRoutePointRef.current = routeStart;
        lastRouteAtRef.current = Date.now();
        const coordinates = remainingCoordinates(route, courierRef.current || routeStart);
        setRouteLine(map, coordinates);
        if (!userMovedMapRef.current || !hasFittedRef.current) {
          fitRouteOnMap(map, route, routeStart, destinationPoint);
          hasFittedRef.current = true;
        }
      } catch (error) {
        setRouteError(error?.message || 'Could not calculate the delivery route.');
      } finally {
        requestActiveRef.current = false;
        setRouteStatus('');
        if (requestPendingRef.current) {
          requestPendingRef.current = false;
          setRouteRefresh((value) => value + 1);
        }
      }
    })();

    return undefined;
  }, [destinationPoint, courierPoint, mapLoaded, routeRefresh]);

  return (
    <div className="tracking-route-map-wrap">
      <div className="tracking-route-map" ref={mapElement} />
      {!destinationPoint && <p className="tracking-map-coordinates">Package destination coordinates are unavailable.</p>}
      {destinationPoint && !courierPoint && (
        <p className="tracking-map-coordinates">Waiting for the courier’s live location.</p>
      )}
      {routeStatus && <p className="tracking-map-status" role="status">{routeStatus}</p>}
      {routeError && <p className="tracking-map-error" role="status">{routeError}</p>}
    </div>
  );
}

function makePackageMarker() {
  const element = document.createElement('div');
  element.className = 'tracking-package-marker';
  element.innerHTML = '<span></span>';
  return element;
}
