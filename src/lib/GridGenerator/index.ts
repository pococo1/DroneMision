import * as turf from "@turf/turf";
import type { Coordinate, TerrainParameters, Waypoint } from "../../types/mission";

const toLngLat = (point: Coordinate): [number, number] => [point.longitude, point.latitude];
const toCoordinate = (point: [number, number]): Coordinate => ({ longitude: point[0], latitude: point[1] });
const normalizeHeading = (heading: number) => (heading + 360) % 360;

export function calculateWaypointDistances(waypoints: Waypoint[]): Waypoint[] {
  return waypoints.map((waypoint, index) => {
    const next = waypoints[index + 1];
    if (!next) return { ...waypoint, distanceToNext: 0 };

    const distanceToNext = turf.distance(toLngLat(waypoint), toLngLat(next), { units: "kilometers" }) * 1000;
    return { ...waypoint, distanceToNext };
  });
}

export function generateTerrainGrid(polygon: Coordinate[], params: TerrainParameters): Waypoint[] {
  if (polygon.length < 3) return [];

  const closedRing = [...polygon, polygon[0]].map(toLngLat);
  const polygonFeature = turf.polygon([closedRing]);
  const centroid = turf.centroid(polygonFeature);
  const rotatedPolygon = turf.transformRotate(polygonFeature, -params.lineBearing, { pivot: centroid });
  const bbox = turf.bbox(rotatedPolygon);
  const [minX, minY, maxX, maxY] = bbox;
  const lineSpacingKm = Math.max(params.lineSpacing, 1) / 1000;
  const lineHeightKm = turf.distance([minX, minY], [minX, maxY], { units: "kilometers" });
  const scanWidthKm = turf.distance([minX, minY], [maxX, minY], { units: "kilometers" });
  const lines = Math.max(1, Math.ceil(scanWidthKm / lineSpacingKm) + 1);
  const waypoints: Waypoint[] = [];

  for (let index = 0; index < lines; index += 1) {
    const offsetX = minX + ((maxX - minX) * index) / Math.max(lines - 1, 1);
    const scanLine = turf.lineString([
      [offsetX, minY - (maxY - minY) * 0.1],
      [offsetX, maxY + (maxY - minY) * 0.1],
    ]);
    const clipped = turf.lineIntersect(scanLine, turf.polygon(rotatedPolygon.geometry.coordinates));
    const intersections = clipped.features.map((feature) => feature.geometry.coordinates as [number, number]);

    if (intersections.length < 2) continue;

    intersections.sort((a, b) => a[1] - b[1]);
    const start = intersections[0];
    const end = intersections[intersections.length - 1];
    const ordered = index % 2 === 0 ? [start, end] : [end, start];
    const rotatedLine = turf.lineString(ordered);
    const restoredLine = turf.transformRotate(rotatedLine, params.lineBearing, { pivot: centroid });

    const restoredCoordinates = restoredLine.geometry.coordinates as [number, number][];
    const lineLengthKm = turf.length(restoredLine, { units: "kilometers" });
    if (lineLengthKm <= 0) continue;

    const photoSpacingKm = Math.max(params.photoSpacing, 1) / 1000;
    const sampleCount = Math.floor(lineLengthKm / photoSpacingKm);
    const sampleDistancesKm = Array.from({ length: sampleCount + 1 }, (_, sampleIndex) => sampleIndex * photoSpacingKm);
    const lastDistanceKm = sampleDistancesKm[sampleDistancesKm.length - 1] ?? 0;

    if (lineLengthKm - lastDistanceKm > photoSpacingKm * 0.25) {
      sampleDistancesKm.push(lineLengthKm);
    } else if (sampleDistancesKm.length > 0) {
      sampleDistancesKm[sampleDistancesKm.length - 1] = lineLengthKm;
    }

    const heading = normalizeHeading(turf.bearing(restoredCoordinates[0], restoredCoordinates[restoredCoordinates.length - 1]));

    sampleDistancesKm.forEach((distanceKm) => {
      const sampledPoint = turf.along(restoredLine, distanceKm, { units: "kilometers" }).geometry.coordinates as [number, number];
      const coordinate = toCoordinate(sampledPoint);
      waypoints.push({
        id: `WP-${String(waypoints.length + 1).padStart(3, "0")}`,
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
        altitude: params.altitude,
        speed: params.speed,
        heading,
        gimbalPitch: params.gimbalPitch,
        action: "photo",
        distanceToNext: 0,
      });
    });
  }

  if (lineHeightKm < 0.01) return [];
  return calculateWaypointDistances(waypoints);
}

export function summarizeWaypoints(waypoints: Waypoint[], speedMps: number) {
  const totalDistanceM = waypoints.reduce((sum, waypoint) => sum + waypoint.distanceToNext, 0);
  const estimatedTimeMin = speedMps > 0 ? totalDistanceM / speedMps / 60 : 0;
  const batteryWarning =
    estimatedTimeMin > 24
      ? "Mision larga: planifica baterias multiples."
      : estimatedTimeMin > 16
        ? "Revisar autonomia antes del vuelo."
        : "Dentro de una ventana estimada normal.";

  return {
    waypointCount: waypoints.length,
    estimatedPhotos: waypoints.filter((waypoint) => waypoint.action === "photo" || waypoint.action === "interval").length,
    totalDistanceM,
    estimatedTimeMin,
    batteryWarning,
  };
}
