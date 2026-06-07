import { useEffect, useRef } from "react";
import * as turf from "@turf/turf";
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap } from "maplibre-gl";
import type { BuildingSelection, Coordinate, MapViewport, MissionMode, Waypoint } from "../../types/mission";
import "maplibre-gl/dist/maplibre-gl.css";

type MapLibre3DMapProps = {
  mode: MissionMode;
  polygon: Coordinate[];
  facadeLine: Coordinate[];
  selectedBuildingFootprint: Coordinate[];
  selectedBuildingHeight: number;
  waypoints: Waypoint[];
  searchTarget: Coordinate | null;
  viewport: MapViewport;
  drawingEnabled: boolean;
  buildingSelectionEnabled: boolean;
  onPolygonChange: (polygon: Coordinate[]) => void;
  onFacadeLineChange: (line: Coordinate[]) => void;
  onSelectedBuildingChange: (selection: BuildingSelection) => void;
  onBuildingSelectionMiss: () => void;
  onViewportChange: (viewport: MapViewport) => void;
};

const emptyCollection = {
  type: "FeatureCollection",
  features: [],
} satisfies GeoJSON.FeatureCollection;

const toPosition = (point: Coordinate): [number, number] => [point.longitude, point.latitude];
const buildingQueryLayers = ["building-footprint-hit-area", "building", "building-top"];

function lineFeature(points: Coordinate[], colorRole: string): GeoJSON.FeatureCollection {
  if (points.length < 2) return emptyCollection;

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { colorRole },
        geometry: {
          type: "LineString",
          coordinates: points.map(toPosition),
        },
      },
    ],
  };
}

function polygonFeature(points: Coordinate[]): GeoJSON.FeatureCollection {
  if (points.length < 3) return emptyCollection;

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [[...points, points[0]].map(toPosition)],
        },
      },
    ],
  };
}

function offsetFootprint(points: Coordinate[], offsetMeters: number) {
  if (points.length < 3 || offsetMeters <= 0) return points;

  const center = points.reduce(
    (sum, point) => ({
      latitude: sum.latitude + point.latitude / points.length,
      longitude: sum.longitude + point.longitude / points.length,
    }),
    { latitude: 0, longitude: 0 },
  );
  const metersPerDegreeLatitude = 111_320;
  const metersPerDegreeLongitude = Math.max(1, 111_320 * Math.cos((center.latitude * Math.PI) / 180));

  return points.map((point) => {
    const x = (point.longitude - center.longitude) * metersPerDegreeLongitude;
    const y = (point.latitude - center.latitude) * metersPerDegreeLatitude;
    const distance = Math.hypot(x, y);
    if (distance < 0.01) return point;

    const scale = (distance + offsetMeters) / distance;
    return {
      latitude: center.latitude + (y * scale) / metersPerDegreeLatitude,
      longitude: center.longitude + (x * scale) / metersPerDegreeLongitude,
    };
  });
}

function selectedBuildingFeature(points: Coordinate[], height: number): GeoJSON.FeatureCollection {
  if (points.length < 3) return emptyCollection;

  const offsetPoints = offsetFootprint(points, 0.85);
  const shellHeight = Math.max(height + 0.8, 4);

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { height: shellHeight, base: 0 },
        geometry: {
          type: "Polygon",
          coordinates: [[...offsetPoints, offsetPoints[0]].map(toPosition)],
        },
      },
    ],
  };
}

function previewBuildingFeature(points: Coordinate[]): GeoJSON.FeatureCollection {
  if (points.length < 3) return emptyCollection;

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { height: 24 },
        geometry: {
          type: "Polygon",
          coordinates: [[...points, points[0]].map(toPosition)],
        },
      },
    ],
  };
}

function getNumericProperty(properties: maplibregl.MapGeoJSONFeature["properties"], keys: string[]) {
  for (const key of keys) {
    const rawValue = properties?.[key];
    const numericValue = typeof rawValue === "number" ? rawValue : typeof rawValue === "string" ? Number(rawValue) : Number.NaN;
    if (Number.isFinite(numericValue) && numericValue > 0) return numericValue;
  }

  return undefined;
}

function getBuildingHeight(feature: maplibregl.MapGeoJSONFeature) {
  const directHeight = getNumericProperty(feature.properties, ["render_height", "height"]);
  if (directHeight) return Math.max(6, directHeight);

  const levels = getNumericProperty(feature.properties, ["building:levels", "levels"]);
  if (levels) return Math.max(6, levels * 3);

  return 12;
}

function pointFeature(waypoints: Waypoint[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: waypoints.map((waypoint) => ({
      type: "Feature",
      properties: { id: waypoint.id },
      geometry: {
        type: "Point",
        coordinates: toPosition(waypoint),
      },
    })),
  };
}

function waypointColumnFeature(waypoints: Waypoint[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: waypoints.map((waypoint) => {
      const circle = turf.circle(toPosition(waypoint), 1.2, { units: "meters", steps: 12 });
      return {
        type: "Feature",
        properties: { id: waypoint.id, altitude: waypoint.altitude },
        geometry: circle.geometry,
      };
    }),
  };
}

function setSourceData(map: MapLibreMap, sourceId: string, data: GeoJSON.FeatureCollection) {
  const source = map.getSource(sourceId) as GeoJSONSource | undefined;
  source?.setData(data);
}

function bringSelectedBuildingToFront(map: MapLibreMap) {
  if (map.getLayer("selected-building-footprint-fill")) map.moveLayer("selected-building-footprint-fill");
  if (map.getLayer("selected-building-extrusion")) map.moveLayer("selected-building-extrusion");
  if (map.getLayer("selected-building-line")) map.moveLayer("selected-building-line");
}

function ringArea(ring: [number, number][]) {
  return Math.abs(
    ring.reduce((sum, coordinate, index) => {
      const next = ring[(index + 1) % ring.length];
      return sum + coordinate[0] * next[1] - next[0] * coordinate[1];
    }, 0) / 2,
  );
}

function getOuterRings(feature: maplibregl.MapGeoJSONFeature) {
  const geometry = feature.geometry;

  if (geometry.type === "Polygon") {
    const polygon = geometry.coordinates as [number, number][][];
    return polygon[0] ? [polygon[0]] : [];
  }

  if (geometry.type === "MultiPolygon") {
    const polygons = geometry.coordinates as [number, number][][][];
    return polygons.map((polygon) => polygon[0]).filter(Boolean);
  }

  return [];
}

function ringToFootprint(ring: [number, number][]): Coordinate[] {
  const openRing =
    ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;

  return openRing.map(([longitude, latitude]) => ({ latitude, longitude }));
}

function extractLargestFootprint(feature: maplibregl.MapGeoJSONFeature): Coordinate[] {
  const largestRing = getOuterRings(feature).sort((a, b) => ringArea(b) - ringArea(a))[0] ?? [];
  return ringToFootprint(largestRing);
}

function extractFootprintAtScreenPoint(map: MapLibreMap, feature: maplibregl.MapGeoJSONFeature, point: { x: number; y: number }): Coordinate[] {
  const candidates = getOuterRings(feature)
    .map((ring) => {
      const footprint = ringToFootprint(ring);
      return {
        footprint,
        score: screenDistanceToFootprint(map, point, footprint),
      };
    })
    .filter((candidate) => candidate.footprint.length >= 3)
    .sort((a, b) => a.score - b.score);

  return candidates[0]?.footprint ?? extractLargestFootprint(feature);
}

function pointInScreenPolygon(point: { x: number; y: number }, polygon: Array<{ x: number; y: number }>) {
  let inside = false;

  for (let index = 0, previousIndex = polygon.length - 1; index < polygon.length; previousIndex = index, index += 1) {
    const current = polygon[index];
    const previous = polygon[previousIndex];
    const intersects =
      current.y > point.y !== previous.y > point.y &&
      point.x < ((previous.x - current.x) * (point.y - current.y)) / (previous.y - current.y || Number.EPSILON) + current.x;

    if (intersects) inside = !inside;
  }

  return inside;
}

function distanceToSegment(point: { x: number; y: number }, start: { x: number; y: number }, end: { x: number; y: number }) {
  const segmentX = end.x - start.x;
  const segmentY = end.y - start.y;
  const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
  const ratio =
    segmentLengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * segmentX + (point.y - start.y) * segmentY) / segmentLengthSquared));
  const projected = { x: start.x + ratio * segmentX, y: start.y + ratio * segmentY };

  return Math.hypot(point.x - projected.x, point.y - projected.y);
}

function screenDistanceToFootprint(map: MapLibreMap, point: { x: number; y: number }, footprint: Coordinate[]) {
  const screenPolygon = footprint.map((coordinate) => map.project(toPosition(coordinate)));
  if (screenPolygon.length < 3) return Number.POSITIVE_INFINITY;
  if (pointInScreenPolygon(point, screenPolygon)) return 0;

  return screenPolygon.reduce((closestDistance, start, index) => {
    const end = screenPolygon[(index + 1) % screenPolygon.length];
    return Math.min(closestDistance, distanceToSegment(point, start, end));
  }, Number.POSITIVE_INFINITY);
}

function rankBuildingCandidates(map: MapLibreMap, features: maplibregl.MapGeoJSONFeature[], point: { x: number; y: number }) {
  return features
    .filter((feature) => feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon")
    .map((feature) => {
      const footprint = extractFootprintAtScreenPoint(map, feature, point);
      return {
        feature,
        footprint,
        score: screenDistanceToFootprint(map, point, footprint),
      };
    })
    .filter((candidate) => candidate.footprint.length >= 3)
    .sort((a, b) => a.score - b.score);
}

function findBuildingFeatureAtClick(map: MapLibreMap, point: maplibregl.PointLike) {
  const clickPoint = Array.isArray(point) ? { x: point[0], y: point[1] } : point;
  const availableBuildingLayers = buildingQueryLayers.filter((layerId) => map.getLayer(layerId));
  const exactFeatures = map.queryRenderedFeatures(point, { layers: availableBuildingLayers });
  const exactBuildingCandidates = rankBuildingCandidates(map, exactFeatures, clickPoint);
  const exactBuilding = exactBuildingCandidates.find((candidate) => candidate.score === 0);
  if (exactBuilding) return exactBuilding.feature;

  const radius = 5;
  const queryBox: [[number, number], [number, number]] = [
    [clickPoint.x - radius, clickPoint.y - radius],
    [clickPoint.x + radius, clickPoint.y + radius],
  ];
  const footprintFeatures = map.queryRenderedFeatures(queryBox, { layers: availableBuildingLayers });
  const rankedCandidates = rankBuildingCandidates(map, footprintFeatures, clickPoint);
  const bestCandidate = rankedCandidates[0];
  const secondCandidate = rankedCandidates[1];

  if (!bestCandidate || bestCandidate.score > 6) return undefined;
  if (secondCandidate && secondCandidate.score - bestCandidate.score < 3) return undefined;

  return bestCandidate.feature;
}

export function MapLibre3DMap({
  mode,
  polygon,
  facadeLine,
  selectedBuildingFootprint,
  selectedBuildingHeight,
  waypoints,
  searchTarget,
  viewport,
  drawingEnabled,
  buildingSelectionEnabled,
  onPolygonChange,
  onFacadeLineChange,
  onSelectedBuildingChange,
  onBuildingSelectionMiss,
  onViewportChange,
}: MapLibre3DMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const modeRef = useRef(mode);
  const drawingEnabledRef = useRef(drawingEnabled);
  const buildingSelectionEnabledRef = useRef(buildingSelectionEnabled);
  const polygonRef = useRef(polygon);
  const facadeLineRef = useRef(facadeLine);
  const selectedBuildingFootprintRef = useRef(selectedBuildingFootprint);
  const selectedBuildingHeightRef = useRef(selectedBuildingHeight);
  const previewBuildingFootprintRef = useRef<Coordinate[]>([]);

  useEffect(() => {
    modeRef.current = mode;
    drawingEnabledRef.current = drawingEnabled;
    buildingSelectionEnabledRef.current = buildingSelectionEnabled;
    polygonRef.current = polygon;
    facadeLineRef.current = facadeLine;
    selectedBuildingFootprintRef.current = selectedBuildingFootprint;
    selectedBuildingHeightRef.current = selectedBuildingHeight;
  }, [buildingSelectionEnabled, drawingEnabled, facadeLine, mode, polygon, selectedBuildingFootprint, selectedBuildingHeight]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/bright",
      center: toPosition(viewport.center),
      zoom: viewport.zoom,
      pitch: viewport.pitch ?? 62,
      bearing: viewport.bearing ?? -18,
      antialias: true,
    });
    (window as typeof window & { __missionMap?: MapLibreMap }).__missionMap = map;

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-left");

    map.on("load", () => {
      const firstSymbolLayer = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;

      map.addLayer(
        {
          id: "building-extrusions",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": "#9da9a4",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], ["*", ["coalesce", ["get", "building:levels"], 3], 3], 12],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": selectedBuildingFootprintRef.current.length > 2 ? 0.16 : 0.72,
          },
        },
        firstSymbolLayer,
      );

      map.addLayer(
        {
          id: "building-footprint-hit-area",
          type: "fill",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 14,
          paint: {
            "fill-color": "#2563eb",
            "fill-opacity": 0.01,
          },
        },
        firstSymbolLayer,
      );

      map.addSource("selected-building", { type: "geojson", data: emptyCollection });
      map.addSource("preview-building", { type: "geojson", data: emptyCollection });
      map.addLayer(
        {
          id: "preview-building-extrusion",
          type: "fill-extrusion",
          source: "preview-building",
          paint: {
            "fill-extrusion-color": "#3b82f6",
            "fill-extrusion-height": ["get", "height"],
            "fill-extrusion-base": 0,
            "fill-extrusion-opacity": 0.42,
          },
        },
        firstSymbolLayer,
      );
      map.addLayer({
        id: "preview-building-line",
        type: "line",
        source: "preview-building",
        paint: { "line-color": "#2563eb", "line-width": 3, "line-dasharray": [1.2, 0.8] },
      });

      map.addLayer(
        {
          id: "selected-building-extrusion",
          type: "fill-extrusion",
          source: "selected-building",
          paint: {
            "fill-extrusion-color": "#f2b84b",
            "fill-extrusion-height": ["get", "height"],
            "fill-extrusion-base": ["get", "base"],
            "fill-extrusion-opacity": 0.78,
            "fill-extrusion-vertical-gradient": false,
          },
        },
      );
      map.addLayer({
        id: "selected-building-line",
        type: "line",
        source: "selected-building",
        paint: { "line-color": "#d95f2b", "line-width": 4 },
      });
      map.addLayer({
        id: "selected-building-footprint-fill",
        type: "fill",
        source: "selected-building",
        paint: {
          "fill-color": "#ffd166",
          "fill-opacity": 0.18,
          "fill-outline-color": "#d95f2b",
        },
      });

      map.addSource("mission-polygon", { type: "geojson", data: emptyCollection });
      map.addLayer({
        id: "mission-polygon-fill",
        type: "fill",
        source: "mission-polygon",
        paint: { "fill-color": "#1b7f79", "fill-opacity": 0.16 },
      });
      map.addLayer({
        id: "mission-polygon-line",
        type: "line",
        source: "mission-polygon",
        paint: { "line-color": "#1b7f79", "line-width": 3 },
      });

      map.addSource("facade-line", { type: "geojson", data: emptyCollection });
      map.addLayer({
        id: "facade-line-layer",
        type: "line",
        source: "facade-line",
        paint: { "line-color": "#2f6fba", "line-width": 4, "line-dasharray": [1.6, 1.1] },
      });

      map.addSource("mission-route", { type: "geojson", data: emptyCollection });
      map.addLayer({
        id: "mission-route-layer",
        type: "line",
        source: "mission-route",
        paint: { "line-color": "#f26d3d", "line-width": 3 },
      });

      map.addSource("mission-waypoints", { type: "geojson", data: emptyCollection });
      map.addSource("mission-waypoint-columns", { type: "geojson", data: emptyCollection });
      map.addLayer(
        {
          id: "mission-waypoint-columns-layer",
          type: "fill-extrusion",
          source: "mission-waypoint-columns",
          paint: {
            "fill-extrusion-color": "#f26d3d",
            "fill-extrusion-height": ["get", "altitude"],
            "fill-extrusion-base": 0,
            "fill-extrusion-opacity": 0.55,
          },
        },
        firstSymbolLayer,
      );
      map.addLayer({
        id: "mission-waypoints-layer",
        type: "circle",
        source: "mission-waypoints",
        paint: {
          "circle-color": "#f26d3d",
          "circle-radius": 5,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
        },
      });

      setSourceData(map, "mission-polygon", polygonFeature(polygonRef.current));
      setSourceData(map, "facade-line", lineFeature(facadeLineRef.current, "facade"));
      setSourceData(map, "selected-building", selectedBuildingFeature(selectedBuildingFootprintRef.current, selectedBuildingHeightRef.current));
      bringSelectedBuildingToFront(map);
      setSourceData(map, "preview-building", previewBuildingFeature(previewBuildingFootprintRef.current));
      setSourceData(map, "mission-route", lineFeature(waypoints, "route"));
      setSourceData(map, "mission-waypoint-columns", waypointColumnFeature(waypoints));
      setSourceData(map, "mission-waypoints", pointFeature(waypoints));
    });

    map.on("mousemove", (event) => {
      if (!buildingSelectionEnabledRef.current || drawingEnabledRef.current) return;

      const selectedFeature = findBuildingFeatureAtClick(map, event.point);
      const footprint = selectedFeature ? extractFootprintAtScreenPoint(map, selectedFeature, event.point) : [];
      previewBuildingFootprintRef.current = footprint.length >= 3 ? footprint : [];
      setSourceData(map, "preview-building", previewBuildingFeature(previewBuildingFootprintRef.current));
    });

    map.on("mouseleave", () => {
      previewBuildingFootprintRef.current = [];
      setSourceData(map, "preview-building", emptyCollection);
    });

    map.on("click", (event) => {
      if (buildingSelectionEnabledRef.current && !drawingEnabledRef.current) {
        const selectedFeature = findBuildingFeatureAtClick(map, event.point);
        const selectedFootprint = selectedFeature ? extractFootprintAtScreenPoint(map, selectedFeature, event.point) : previewBuildingFootprintRef.current;
        if (selectedFootprint.length >= 3) {
          const selectedHeight = selectedFeature ? getBuildingHeight(selectedFeature) : selectedBuildingHeightRef.current;
          previewBuildingFootprintRef.current = [];
          setSourceData(map, "preview-building", emptyCollection);
          setSourceData(map, "selected-building", selectedBuildingFeature(selectedFootprint, selectedHeight));
          bringSelectedBuildingToFront(map);
          onSelectedBuildingChange({
            footprint: selectedFootprint,
            height: selectedHeight,
          });
        } else {
          onBuildingSelectionMiss();
        }
        return;
      }

      if (!drawingEnabledRef.current) return;
      const coordinate = { latitude: event.lngLat.lat, longitude: event.lngLat.lng };
      if (modeRef.current === "terrain") onPolygonChange([...polygonRef.current, coordinate]);
      if (modeRef.current === "building") onFacadeLineChange([...facadeLineRef.current, coordinate]);
    });

    map.on("moveend", () => {
      const center = map.getCenter();
      onViewportChange({
        center: { latitude: center.lat, longitude: center.lng },
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [onBuildingSelectionMiss, onFacadeLineChange, onPolygonChange, onSelectedBuildingChange, onViewportChange]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentCenter = map.getCenter();
    const nextCenter = toPosition(viewport.center);
    const centerChanged = Math.abs(currentCenter.lng - nextCenter[0]) > 0.000001 || Math.abs(currentCenter.lat - nextCenter[1]) > 0.000001;
    const zoomChanged = Math.abs(map.getZoom() - viewport.zoom) > 0.01;
    const pitchChanged = Math.abs(map.getPitch() - (viewport.pitch ?? map.getPitch())) > 0.1;
    const bearingChanged = Math.abs(map.getBearing() - (viewport.bearing ?? map.getBearing())) > 0.1;

    if (!centerChanged && !zoomChanged && !pitchChanged && !bearingChanged) return;

    map.easeTo({
      center: nextCenter,
      zoom: viewport.zoom,
      pitch: viewport.pitch ?? map.getPitch(),
      bearing: viewport.bearing ?? map.getBearing(),
      duration: 450,
    });
  }, [viewport]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource("selected-building")) return;

    setSourceData(map, "mission-polygon", polygonFeature(polygon));
    setSourceData(map, "facade-line", lineFeature(facadeLine, "facade"));
    setSourceData(map, "selected-building", selectedBuildingFeature(selectedBuildingFootprint, selectedBuildingHeight));
    bringSelectedBuildingToFront(map);
    if (!buildingSelectionEnabled) {
      previewBuildingFootprintRef.current = [];
      setSourceData(map, "preview-building", emptyCollection);
    }
    if (map.getLayer("building-extrusions")) {
      map.setPaintProperty("building-extrusions", "fill-extrusion-opacity", selectedBuildingFootprint.length > 2 ? 0.16 : 0.72);
    }
    setSourceData(map, "mission-route", lineFeature(waypoints, "route"));
    setSourceData(map, "mission-waypoint-columns", waypointColumnFeature(waypoints));
    setSourceData(map, "mission-waypoints", pointFeature(waypoints));
  }, [buildingSelectionEnabled, facadeLine, polygon, selectedBuildingFootprint, selectedBuildingHeight, waypoints]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (searchTarget) {
      map.flyTo({ center: toPosition(searchTarget), zoom: 17, pitch: 62, bearing: -18 });
      onViewportChange({ center: searchTarget, zoom: 17, pitch: 62, bearing: -18 });
      return;
    }

    const points = waypoints.length > 0 ? waypoints : selectedBuildingFootprint.length > 0 ? selectedBuildingFootprint : polygon.length > 0 ? polygon : facadeLine;
    if (points.length < 2) return;

    const bounds = points.reduce(
      (nextBounds, point) => nextBounds.extend(toPosition(point)),
      new maplibregl.LngLatBounds(toPosition(points[0]), toPosition(points[0])),
    );
    map.fitBounds(bounds, { padding: 70, pitch: 62, bearing: -18, maxZoom: 18 });
    window.requestAnimationFrame(() => {
      const center = map.getCenter();
      onViewportChange({
        center: { latitude: center.lat, longitude: center.lng },
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      });
    });
  }, [facadeLine, onViewportChange, polygon, searchTarget, selectedBuildingFootprint, waypoints]);

  return (
    <div className={`map-canvas maplibre-canvas ${drawingEnabled ? "is-drawing" : "is-exploring"} ${buildingSelectionEnabled ? "is-selecting-building" : ""}`}>
      <div className="maplibre-map-host" ref={containerRef} />
      {buildingSelectionEnabled && (
        <div className="selection-hint">
          <strong>Seleccion de edificio</strong>
          <span>
            {selectedBuildingFootprint.length >= 3
              ? "Dummy actual visible. Haz clic en otra huella para sustituirlo."
              : "Mueve el cursor sobre una huella y haz clic para crear el dummy."}
          </span>
        </div>
      )}
    </div>
  );
}
