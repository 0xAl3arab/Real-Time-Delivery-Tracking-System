import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { FerrostarCore } from '@stadiamaps/ferrostar-webcomponents';

const STYLE_URL = `${import.meta.env.BASE_URL}openfreemap-liberty.json`;
const VALHALLA_BASE_URL = import.meta.env.VITE_VALHALLA_URL || 'https://valhalla1.openstreetmap.de';
const VALHALLA_URL = getValhallaEndpoint(VALHALLA_BASE_URL);
const WORLD_CENTER = [0, 20];

function getValhallaEndpoint(value) {
  const endpoint = new URL(value);
  if (!endpoint.pathname || endpoint.pathname === '/') endpoint.pathname = '/route';
  return endpoint.toString().replace(/\/$/, '');
}

function withTimeout(promise, timeoutMs, message) {
  let timeoutId;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timeoutId = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => window.clearTimeout(timeoutId));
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
    if (!response.ok) {
      throw new Error(`Valhalla returned HTTP ${response.status}. Check the routing URL and try again.`);
    }
    return response;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('Valhalla did not respond within 20 seconds. Try again shortly.');
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function formatRouteDistance(meters) {
  if (!Number.isFinite(meters)) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatRouteDuration(seconds) {
  if (!Number.isFinite(seconds)) return '';
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function makeCourierMarker() {
  const element = document.createElement('div');
  element.className = 'courier-live-marker';
  element.innerHTML = '<span class="courier-live-marker__halo"></span><span class="courier-live-marker__arrow">➤</span>';
  return element;
}

function styleCourierRoute(map) {
  if (map?.getLayer('route')) {
    map.setPaintProperty('route', 'line-color', '#526e7d');
    map.setPaintProperty('route', 'line-width', 10);
  }
  if (map?.getLayer('route-border')) {
    map.setPaintProperty('route-border', 'line-color', '#263c48');
    map.setPaintProperty('route-border', 'line-width', 17);
  }
}

function coordinateOf(location) {
  return location?.coordinates
    ? { lat: location.coordinates.lat, lng: location.coordinates.lng }
    : null;
}

function toFerrostarLocation(position) {
  if (!position || !Number.isFinite(position.latitude) || !Number.isFinite(position.longitude)) return null;
  return {
    coordinates: { lat: position.latitude, lng: position.longitude },
    horizontalAccuracy: Number.isFinite(position.accuracy) ? position.accuracy : 25,
    courseOverGround: { degrees: Math.floor(position.heading || 0) },
    timestamp: position.timestamp || Date.now(),
    speed: Number.isFinite(position.speed) && position.speed > 0 ? { value: position.speed } : null,
  };
}

// Ferrostar reads courier positions through this small browser-GPS bridge.
class CourierLocationProvider {
  constructor(initialPosition) {
    this.lastLocation = toFerrostarLocation(initialPosition);
    this.lastHeading = null;
    this.updateCallback = null;
  }

  start() {}

  stop() {}

  setPosition(position) {
    const location = toFerrostarLocation(position);
    if (!location) return;
    this.lastLocation = location;
    this.lastHeading = location.courseOverGround;
    this.updateCallback?.();
  }

  clearPosition() {
    this.lastLocation = null;
    this.lastHeading = null;
  }

  async getCurrentLocation() {
    if (!this.lastLocation) throw new Error('Waiting for your device’s GPS location.');
    return this.lastLocation;
  }
}

function isDeviating(state) {
  const deviation = state?.Navigating?.deviation;
  return Boolean(deviation && deviation !== 'NoDeviation');
}

function updateRemainingRoute(map, route, origin) {
  const routeSource = map?.getSource('route');
  if (!route?.geometry?.length || !origin || !routeSource) return;

  // Find the nearest route point, then hide the part the courier has passed.
  let closestIndex = 0;
  let closestDistance = Infinity;
  for (let index = 0; index < route.geometry.length; index += 1) {
    const point = route.geometry[index];
    const distance = (point.lat - origin.lat) ** 2 + (point.lng - origin.lng) ** 2;
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  }
  const remaining = route.geometry.slice(closestIndex).map((point) => [point.lng, point.lat]);
  if (remaining.length > 1) {
    remaining[0] = [origin.lng, origin.lat];
    routeSource.setData({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: remaining },
      properties: {},
    });
  }
}

function makeDestinationFeatures(destinations) {
  const features = [];

  for (const destination of destinations) {
    const latitude = Number(destination.latitude);
    const longitude = Number(destination.longitude);
    const validLatitude = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90;
    const validLongitude = Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
    if (!validLatitude || !validLongitude) continue;

    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: { id: destination.id, label: destination.label },
    });
  }

  return { type: 'FeatureCollection', features };
}

export default function CourierRouteMap({ destination, currentPosition, locationSharing = true, otherDestinations = [], onSelectDestination }) {
  const mapElement = useRef(null);
  const ferrostarElement = useRef(null);
  const mapRef = useRef(null);
  const mapLoadedRef = useRef(false);
  const markerRef = useRef(null);
  const originRef = useRef(null);
  const coreRef = useRef(null);
  const providerRef = useRef(null);
  const followRef = useRef(true);
  const destinationKeyRef = useRef('');
  const rerouteRef = useRef(false);
  const lastRerouteRef = useRef(0);
  const destinationPointRef = useRef(null);
  const initialPositionRef = useRef(currentPosition);
  const [origin, setOrigin] = useState(null);
  const [follow, setFollow] = useState(true);
  const [tripState, setTripState] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routePhase, setRoutePhase] = useState('');
  const [routeError, setRouteError] = useState('');
  const [locationMessage, setLocationMessage] = useState(() => (typeof navigator !== 'undefined' && !navigator.geolocation
    ? 'Location is unavailable in this browser.'
    : ''));
  const [arrived, setArrived] = useState(false);

  const destinationLatitude = destination?.latitude;
  const destinationLongitude = destination?.longitude;
  const destinationPoint = useMemo(() => (
    Number.isFinite(Number(destinationLatitude))
      && Number.isFinite(Number(destinationLongitude))
      ? { lat: Number(destinationLatitude), lng: Number(destinationLongitude) }
      : null
  ), [destinationLatitude, destinationLongitude]);
  const destinationKey = destinationPoint ? `${destination?.id}:${destinationPoint.lat}:${destinationPoint.lng}` : '';
  const hasCurrentPosition = Boolean(currentPosition);

  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  useEffect(() => {
    destinationPointRef.current = destinationPoint;
  }, [destinationPoint]);

  // Create the map once, then connect Ferrostar so it can draw and guide the route.
  useEffect(() => {
    if (!mapElement.current) return undefined;
    const initialDestination = destinationPointRef.current;
    const map = new maplibregl.Map({
      container: mapElement.current,
      style: STYLE_URL,
      center: initialDestination
        ? [initialDestination.lng, initialDestination.lat]
        : WORLD_CENTER,
      zoom: initialDestination ? 12 : 2,
      pitch: 0,
      attributionControl: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    mapRef.current = map;

    const ferrostarMap = ferrostarElement.current;
    if (ferrostarMap) {
      ferrostarMap.map = map;
      ferrostarMap.geolocateOnLoad = false;
      ferrostarMap.addGeolocateControl = false;
      ferrostarMap.showNavigationUI = false;
      ferrostarMap.showUserMarker = false;
    }
    const provider = new CourierLocationProvider(initialPositionRef.current);
    const core = new FerrostarCore();
    core.valhallaEndpointUrl = VALHALLA_URL;
    core.profile = 'auto';
    core.httpClient = fetchValhalla;
    core.locationProvider = provider;
    ferrostarMap?.linkWith(core, false);

    async function rerouteToRemainingStops(state) {
      const navigating = state?.Navigating;
      const location = navigating?.userLocation;
      const waypoints = navigating?.remainingWaypoints;

      if (!location || !waypoints?.length) {
        rerouteRef.current = false;
        return;
      }

      setRouteLoading(true);
      setRoutePhase('Off route — finding a new route…');

      try {
        const routes = await core.getRoutes(location, waypoints);
        const route = routes[0];
        if (!route) return;

        await core.stopNavigation();
        ferrostarMap.route = route;
        ferrostarMap.updateComplete.then(() => {
          const mapInstance = mapRef.current;
          styleCourierRoute(mapInstance);
          updateRemainingRoute(mapInstance, route, originRef.current);
          if (mapInstance?.getLayer('courier-destination-halo')) {
            mapInstance.moveLayer('courier-destination-halo');
          }
          if (mapInstance?.getLayer('courier-destination-dot')) {
            mapInstance.moveLayer('courier-destination-dot');
          }
        });

        core.startNavigation(route, navigationConfig);
        setRouteError('');
      } catch {
        setRouteError('Could not reroute. Checking again shortly.');
      } finally {
        rerouteRef.current = false;
        setRouteLoading(false);
        setRoutePhase('');
      }
    }

    core.onTripStateChange = (state) => {
      setTripState(state);
      const navigating = state?.Navigating;
      const current = coordinateOf(navigating?.snappedUserLocation || navigating?.userLocation);
      if (current) {
        originRef.current = current;
        setOrigin(current);
        setLocationMessage('Live GPS location received.');
      }
      setArrived(Boolean(state?.Complete));

      if (isDeviating(state) && !rerouteRef.current && Date.now() - lastRerouteRef.current > 12000) {
        rerouteRef.current = true;
        lastRerouteRef.current = Date.now();
        void rerouteToRemainingStops(state);
      }
    };
    coreRef.current = core;
    providerRef.current = provider;
    provider.updateCallback = () => {
      const current = coordinateOf(provider.lastLocation);
      if (!current) return;
      originRef.current = current;
      setOrigin(current);
      setLocationMessage('Live GPS location received.');
    };
    map.once('load', () => {
      mapLoadedRef.current = true;
      if (ferrostarMap) ferrostarMap.map = map;
      const current = originRef.current;
      if (current) {
        if (!markerRef.current) {
          markerRef.current = new maplibregl.Marker({ element: makeCourierMarker(), anchor: 'center' })
            .setLngLat([current.lng, current.lat])
            .addTo(map);
        }
        markerRef.current.setLngLat([current.lng, current.lat]);
      }
    });

    const stopFollowing = () => setFollow(false);
    map.on('dragstart', stopFollowing);
    return () => {
      const linkedMap = ferrostarMap;
      if (core.navigationSession) core.stopNavigation().catch(() => {});
      if (linkedMap?.stateProvider === core) {
        linkedMap.route = null;
        linkedMap.tripState = null;
        linkedMap.stateProvider = null;
        linkedMap.onStopNavigation = null;
        linkedMap.map = null;
      }
      provider.stop();
      map.off('dragstart', stopFollowing);
      map.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
      markerRef.current = null;
      coreRef.current = null;
      providerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!currentPosition || !Number.isFinite(currentPosition.latitude) || !Number.isFinite(currentPosition.longitude)) return;
    providerRef.current?.setPosition(currentPosition);
    const nextOrigin = { lat: currentPosition.latitude, lng: currentPosition.longitude };
    originRef.current = nextOrigin;
    setOrigin(nextOrigin);
    setLocationMessage('Live GPS location received.');
  }, [currentPosition]);

  useEffect(() => {
    if (locationSharing) return;
    originRef.current = null;
    providerRef.current?.clearPosition();
    setOrigin(null);
    setTripState(null);
    setLocationMessage('');
    setRouteError('');
    setRouteLoading(false);
    setRoutePhase('');
    setArrived(false);
    destinationKeyRef.current = '';
    markerRef.current?.remove();
    markerRef.current = null;
    coreRef.current?.stopNavigation().catch(() => {});
    const routeSource = mapRef.current?.getSource('route');
    routeSource?.setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: [] }, properties: {} });
  }, [locationSharing]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || origin || !destinationPoint) return;
    map.easeTo({ center: [destinationPoint.lng, destinationPoint.lat], zoom: 12, pitch: 0, bearing: 0, duration: 500 });
  }, [destinationPoint, origin]);

  // Ask Valhalla for a route when the stop or the live GPS position changes.
  useEffect(() => {
    let cancelled = false;
    if (!destinationPoint) return undefined;
    const core = coreRef.current;
    const provider = providerRef.current;
    const ferrostarMap = ferrostarElement.current;
    if (!core || !provider || !ferrostarMap) return undefined;
    if (!locationSharing) {
      setRouteLoading(false);
      setRoutePhase('');
      return undefined;
    }
    if (!hasCurrentPosition) {
      setRouteLoading(true);
      setRoutePhase('Waiting for live location data…');
      return undefined;
    }
    if (destinationKeyRef.current === destinationKey) return undefined;
    destinationKeyRef.current = destinationKey;
    let routeStarted = false;
    setRouteError('');
    setArrived(false);
    setRouteLoading(true);
    setRoutePhase('Getting your current location…');

    (async () => {
      try {
        const map = mapRef.current;
        if (map && !mapLoadedRef.current) {
          await new Promise((resolve) => map.once('load', resolve));
        }
        const location = await provider.getCurrentLocation();
        if (cancelled) return;
        const initialPoint = coordinateOf(location);
        if (initialPoint) {
          originRef.current = initialPoint;
          setOrigin(initialPoint);
          setLocationMessage('Live GPS location received.');
        }
        setRoutePhase('Asking Valhalla for the route…');
        const waypoints = [{ coordinate: destinationPoint, kind: 'Break' }];
        const routes = await withTimeout(
          core.getRoutes(location, waypoints),
          22000,
          'Valhalla is taking too long to calculate this route. Try again shortly.'
        );
        if (cancelled) return;
        const route = routes[0];
        if (!route) throw new Error('No route was found to the customer.');
        ferrostarMap.route = route;
        setRoutePhase('');
        ferrostarMap.updateComplete.then(() => {
          const mapInstance = mapRef.current;
          if (!mapInstance) return;
          styleCourierRoute(mapInstance);
          updateRemainingRoute(mapInstance, route, originRef.current);
          if (mapInstance.getLayer('courier-destination-halo')) mapInstance.moveLayer('courier-destination-halo');
          if (mapInstance.getLayer('courier-destination-dot')) mapInstance.moveLayer('courier-destination-dot');
        });
        core.startNavigation(route, navigationConfig);
        routeStarted = true;
      } catch (error) {
        if (!cancelled) setRouteError(error?.message || 'Could not calculate a route.');
      } finally {
        if (!cancelled) {
          setRouteLoading(false);
          setRoutePhase('');
        }
      }
    })();
    return () => {
      cancelled = true;
      if (!routeStarted && destinationKeyRef.current === destinationKey) destinationKeyRef.current = '';
    };
  }, [destinationKey, destinationPoint, hasCurrentPosition, locationSharing]);

  // Move the courier marker, shorten the visible route, and keep the camera following.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !Number.isFinite(origin?.lng) || !Number.isFinite(origin?.lat)) return;
    if (!markerRef.current) {
      markerRef.current = new maplibregl.Marker({ element: makeCourierMarker(), anchor: 'center' })
        .setLngLat([origin.lng, origin.lat])
        .addTo(map);
    }
    markerRef.current.setLngLat([origin.lng, origin.lat]);
    const navigationCourse = tripState?.Navigating?.userLocation?.courseOverGround?.degrees;
    const course = Number.isFinite(navigationCourse) ? navigationCourse : currentPosition?.heading;
    const marker = markerRef.current?.getElement().querySelector('.courier-live-marker__arrow');
    if (marker && Number.isFinite(course)) marker.style.transform = `rotate(${course - 90}deg)`;
    updateRemainingRoute(map, ferrostarElement.current?.route, origin);
    if (followRef.current) {
      map.easeTo({ center: [origin.lng, origin.lat], zoom: 17, bearing: Number.isFinite(course) ? course : map.getBearing(), pitch: 58, duration: 650 });
    }
  }, [origin, tripState, currentPosition]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !arrived || !destinationPoint) return undefined;
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 22, className: 'courier-arrival-popup' })
      .setLngLat([destinationPoint.lng, destinationPoint.lat])
      .setHTML('<strong>Arrived at customer</strong>')
      .addTo(map);
    return () => popup.remove();
  }, [arrived, destinationPoint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const destinationData = destinationPoint
      ? {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [destinationPoint.lng, destinationPoint.lat] },
        properties: {},
      }
      : { type: 'FeatureCollection', features: [] };
    map.getSource('courier-destination')?.setData(destinationData);
  }, [destinationPoint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const addDestination = () => {
      if (!map.getSource('courier-other-destinations')) {
        map.addSource('courier-other-destinations', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: 'courier-other-destination-points',
          type: 'circle',
          source: 'courier-other-destinations',
          paint: {
            'circle-radius': 8,
            'circle-color': '#8f7650',
            'circle-stroke-width': 2,
            'circle-stroke-color': '#fff',
          },
        });
      }
      map.getSource('courier-other-destinations')?.setData(
        makeDestinationFeatures(otherDestinations)
      );

      if (!map.getSource('courier-destination')) {
        map.addSource('courier-destination', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({ id: 'courier-destination-halo', type: 'circle', source: 'courier-destination', paint: { 'circle-radius': 12, 'circle-color': '#fbfbf9', 'circle-stroke-width': 3, 'circle-stroke-color': '#a45648' } });
        map.addLayer({ id: 'courier-destination-dot', type: 'circle', source: 'courier-destination', paint: { 'circle-radius': 5, 'circle-color': '#a45648' } });
      }
      const destinationData = destinationPoint
        ? {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [destinationPoint.lng, destinationPoint.lat] },
          properties: {},
        }
        : { type: 'FeatureCollection', features: [] };
      map.getSource('courier-destination')?.setData(destinationData);
    };
    if (map.isStyleLoaded()) addDestination();
    else map.once('load', addDestination);
    return () => map.off('load', addDestination);
  }, [destinationKey, destinationPoint, otherDestinations]);

  useEffect(() => {
    if (destinationPoint) return;

    destinationKeyRef.current = '';
    coreRef.current?.stopNavigation().catch(() => {});
    if (ferrostarElement.current) ferrostarElement.current.route = null;
    setRouteLoading(false);
    setRoutePhase('');
    setRouteError('');
    setArrived(false);
    mapRef.current?.getSource('route')?.setData({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [] },
      properties: {},
    });
  }, [destinationPoint]);

  const navigating = tripState?.Navigating;
  const visualInstruction = navigating?.visualInstruction;
  let nextTurn = 'Choose a package to route to';
  if (destinationPoint) {
    nextTurn = routeLoading ? 'Finding the best route…' : 'Head to the customer';
    const nextStepInstruction = navigating?.remainingSteps?.[0]?.instruction;
    if (nextStepInstruction) nextTurn = nextStepInstruction;
    if (visualInstruction?.primaryContent?.text) {
      nextTurn = visualInstruction.primaryContent.text;
    }
  }
  const progress = destinationPoint ? navigating?.progress : null;

  return (
    <div className="courier-route">
      {arrived ? (
        <p className="courier-route-arrived" role="status">You’ve arrived at the customer</p>
      ) : (
        <div className="courier-route-guidance" aria-live="polite">
          <strong className="courier-route-turn">{nextTurn}</strong>
          <div className="courier-route-summary">
            {progress && <>
              <span>{formatRouteDistance(progress.distanceRemaining)} remaining</span>
              <span>{formatRouteDuration(progress.durationRemaining)}</span>
              {formatRouteDistance(progress.distanceToNextManeuver) && <span>Turn in {formatRouteDistance(progress.distanceToNextManeuver)}</span>}
            </>}
          </div>
        </div>
      )}
      {routeLoading && <p className="courier-route-note" role="status">{routePhase}</p>}
      {routeError && <p className="courier-route-error" role="alert">{routeError}</p>}
      {!locationSharing && <p className="courier-route-note" role="status">No live location data now. GPS sharing is paused until a run starts.</p>}
      {locationSharing && !origin && !locationMessage && !routeError && (
        <p className="courier-route-note">Waiting for your device’s GPS location…</p>
      )}
      <div className="courier-route-map">
        <div className="courier-route-map-canvas" ref={mapElement} />
        <ferrostar-map ref={ferrostarElement} class="courier-ferrostar-map" aria-hidden="true" />
        <button
          type="button"
          className="courier-recenter"
          disabled={!origin}
          aria-label={origin ? 'Recenter on your live location' : 'Recenter is waiting for GPS'}
          onClick={() => {
            if (!origin) return;
            setFollow(true);
            const course = tripState?.Navigating?.userLocation?.courseOverGround?.degrees;
            mapRef.current?.easeTo({
              center: [origin.lng, origin.lat],
              zoom: 17,
              bearing: Number.isFinite(course) ? course : mapRef.current.getBearing(),
              pitch: 58,
              duration: 650,
            });
          }}
        >
          Recenter
        </button>
      </div>
      {locationMessage && <p className="courier-route-note">{locationMessage}</p>}
      {otherDestinations.length > 0 && (
        <div className="courier-route-stops" aria-label="Other run stops">
          {otherDestinations.map((stop) => (
            <button type="button" key={stop.id} onClick={() => onSelectDestination?.(stop.id)}>{stop.label || stop.customerName || 'Other stop'}</button>
          ))}
        </div>
      )}
    </div>
  );
}

const navigationConfig = {
  stepAdvanceCondition: { DistanceEntryExit: { minimumHorizontalAccuracy: 25, distanceToEndOfStep: 30, distanceAfterEndStep: 5, hasReachedEndOfCurrentStep: false } },
  arrivalStepAdvanceCondition: { DistanceToEndOfStep: { distance: 25, minimumHorizontalAccuracy: 25 } },
  routeDeviationTracking: { StaticThreshold: { minimumHorizontalAccuracy: 25, maxAcceptableDeviation: 25 } },
  snappedLocationCourseFiltering: 'Raw',
  waypointAdvance: { WaypointWithinRange: 35 },
};
