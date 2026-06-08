import * as turf from "@turf/turf";
import type { CameraCalculation, Coordinate, TerrainCoverageAnalysis, TerrainCoverageCell, Waypoint } from "../../types/mission";

const toLngLat = (point: Coordinate): [number, number] => [point.longitude, point.latitude];
const toCoordinate = (point: [number, number]): Coordinate => ({ longitude: point[0], latitude: point[1] });
const emptySummary = {
  totalAreaM2: 0,
  coveredAreaM2: 0,
  sufficientAreaM2: 0,
  insufficientAreaM2: 0,
  coveredPercent: 0,
  sufficientPercent: 0,
  averageHits: 0,
  cellCount: 0,
};

function metersPerDegreeLongitude(latitude: number) {
  return Math.max(1, 111_320 * Math.cos((latitude * Math.PI) / 180));
}

function createCellPolygon(center: Coordinate, cellSizeM: number): Coordinate[] {
  const halfSize = cellSizeM / 2;
  const latitudeDelta = halfSize / 111_320;
  const longitudeDelta = halfSize / metersPerDegreeLongitude(center.latitude);

  return [
    { latitude: center.latitude - latitudeDelta, longitude: center.longitude - longitudeDelta },
    { latitude: center.latitude - latitudeDelta, longitude: center.longitude + longitudeDelta },
    { latitude: center.latitude + latitudeDelta, longitude: center.longitude + longitudeDelta },
    { latitude: center.latitude + latitudeDelta, longitude: center.longitude - longitudeDelta },
  ];
}

function localOffsetMeters(origin: Coordinate, point: Coordinate) {
  const latitudeM = (point.latitude - origin.latitude) * 111_320;
  const longitudeM = (point.longitude - origin.longitude) * metersPerDegreeLongitude(origin.latitude);

  return { east: longitudeM, north: latitudeM };
}

function countCellHits(center: Coordinate, waypoints: Waypoint[], cameraCalculation: CameraCalculation) {
  const halfAlong = Math.max(cameraCalculation.footprintHeightM, 1) / 2;
  const halfAcross = Math.max(cameraCalculation.footprintWidthM, 1) / 2;

  return waypoints.reduce((hits, waypoint) => {
    if (waypoint.action !== "photo" && waypoint.action !== "interval") return hits;

    const offset = localOffsetMeters(waypoint, center);
    const headingRadians = ((waypoint.heading ?? 0) * Math.PI) / 180;
    const along = offset.east * Math.sin(headingRadians) + offset.north * Math.cos(headingRadians);
    const across = offset.east * Math.cos(headingRadians) - offset.north * Math.sin(headingRadians);

    return Math.abs(along) <= halfAlong && Math.abs(across) <= halfAcross ? hits + 1 : hits;
  }, 0);
}

function hitLevel(hits: number): TerrainCoverageCell["level"] {
  if (hits <= 0) return 0;
  if (hits === 1) return 1;
  if (hits === 2) return 2;
  if (hits === 3) return 3;
  return 4;
}

export function analyzeTerrainCoverage(
  polygon: Coordinate[],
  waypoints: Waypoint[],
  cameraCalculation: CameraCalculation,
): TerrainCoverageAnalysis {
  if (polygon.length < 3) return { cells: [], summary: emptySummary };

  const closedPolygon = turf.polygon([[...polygon, polygon[0]].map(toLngLat)]);
  const totalAreaM2 = turf.area(closedPolygon);
  const cellSizeM = Math.max(4, Math.min(18, Math.min(cameraCalculation.photoSpacingM, cameraCalculation.lineSpacingM) / 2));
  const bbox = turf.bbox(closedPolygon);
  const grid = turf.pointGrid(bbox, cellSizeM / 1000, { units: "kilometers", mask: closedPolygon });
  const sampledFeatures = grid.features.length > 900 ? grid.features.filter((_, index) => index % Math.ceil(grid.features.length / 900) === 0) : grid.features;
  const cellAreaM2 = cellSizeM * cellSizeM;

  const cells = sampledFeatures.map((feature, index) => {
    const center = toCoordinate(feature.geometry.coordinates as [number, number]);
    const hits = countCellHits(center, waypoints, cameraCalculation);

    return {
      id: `TC-${String(index + 1).padStart(4, "0")}`,
      center,
      polygon: createCellPolygon(center, cellSizeM),
      hits,
      level: hitLevel(hits),
      areaM2: cellAreaM2,
    };
  });

  const coveredRatio = cells.filter((cell) => cell.hits > 0).length / Math.max(cells.length, 1);
  const sufficientRatio = cells.filter((cell) => cell.hits >= 2).length / Math.max(cells.length, 1);
  const coveredAreaM2 = Math.min(totalAreaM2, coveredRatio * totalAreaM2);
  const sufficientAreaM2 = Math.min(totalAreaM2, sufficientRatio * totalAreaM2);
  const averageHits = cells.reduce((sum, cell) => sum + cell.hits, 0) / Math.max(cells.length, 1);

  return {
    cells,
    summary: {
      totalAreaM2,
      coveredAreaM2,
      sufficientAreaM2,
      insufficientAreaM2: Math.max(0, totalAreaM2 - sufficientAreaM2),
      coveredPercent: totalAreaM2 > 0 ? (coveredAreaM2 / totalAreaM2) * 100 : 0,
      sufficientPercent: totalAreaM2 > 0 ? (sufficientAreaM2 / totalAreaM2) * 100 : 0,
      averageHits,
      cellCount: cells.length,
    },
  };
}
