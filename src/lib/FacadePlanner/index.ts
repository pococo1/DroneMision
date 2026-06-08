import * as turf from "@turf/turf";
import { calculateWaypointDistances } from "../GridGenerator";
import type { BuildingParameters, Coordinate, Waypoint } from "../../types/mission";

const toLngLat = (point: Coordinate): [number, number] => [point.longitude, point.latitude];
const toCoordinate = (point: [number, number]): Coordinate => ({ longitude: point[0], latitude: point[1] });
const normalizeHeading = (heading: number) => (heading + 360) % 360;
const maxOrbitTurns = 24;
const maxLinearSamples = 600;
const maxPerimeterSamples = 420;
const maxRoofSamples = 1200;
const maxMissionWaypoints = 3000;

function createLineDistances(lengthKm: number, spacingKm: number, maxSamples: number, closed = false) {
  if (lengthKm <= 0) return [];

  const safeSpacingKm = Math.max(spacingKm, 0.001);
  const rawSampleCount = closed ? Math.max(3, Math.floor(lengthKm / safeSpacingKm)) : Math.floor(lengthKm / safeSpacingKm) + 1;
  const sampleCount = Math.min(maxSamples, rawSampleCount);

  if (closed) {
    return Array.from({ length: sampleCount }, (_, index) => (index / sampleCount) * lengthKm);
  }

  const distancesKm = Array.from({ length: sampleCount }, (_, index) => {
    if (sampleCount === 1) return 0;
    return (index / (sampleCount - 1)) * lengthKm;
  });
  const lastDistanceKm = distancesKm[distancesKm.length - 1] ?? 0;

  if (sampleCount < maxSamples && lengthKm - lastDistanceKm > safeSpacingKm * 0.25) {
    distancesKm.push(lengthKm);
  } else if (distancesKm.length > 0) {
    distancesKm[distancesKm.length - 1] = lengthKm;
  }

  return distancesKm;
}

function sampleCoordinates<T>(items: T[], maxItems: number) {
  if (items.length <= maxItems) return items;

  const step = Math.ceil(items.length / maxItems);
  const sampled = items.filter((_, index) => index % step === 0);
  const lastItem = items[items.length - 1];
  if (lastItem && sampled[sampled.length - 1] !== lastItem) sampled.push(lastItem);

  return sampled.slice(0, maxItems);
}

function getBuildingTurnPlan(params: BuildingParameters) {
  const totalTurns = Math.min(maxOrbitTurns, Math.max(1, Math.round(params.orbitTurns)));
  const transitionTurns = Math.min(Math.max(0, Math.round(params.roofTransitionTurns ?? 0)), Math.max(totalTurns - 1, 0), 12);

  return {
    facadeTurns: Math.max(1, totalTurns - transitionTurns),
    totalTurns,
    transitionTurns,
  };
}

function createAltitudeLevels(params: BuildingParameters) {
  const levels = Math.max(1, Math.round(params.verticalLevels));
  if (levels === 1) return [params.minAltitude];

  const minAltitude = Math.min(params.minAltitude, params.maxAltitude);
  const maxAltitude = Math.max(params.minAltitude, params.maxAltitude);
  const step = (maxAltitude - minAltitude) / (levels - 1);

  return Array.from({ length: levels }, (_, index) => minAltitude + step * index);
}

export function generateFacadeWaypoints(line: Coordinate[], params: BuildingParameters, speed: number): Waypoint[] {
  if (line.length < 2) return [];

  const facadeLine = turf.lineString(line.map(toLngLat));
  const facadeBearing = turf.bearing(toLngLat(line[0]), toLngLat(line[line.length - 1]));
  const viewingSideBearing = normalizeHeading(facadeBearing + 90);
  const cameraHeading = normalizeHeading(viewingSideBearing + 180);
  const offsetDistanceKm = Math.max(params.distanceToBuilding, 1) / 1000;
  const offsetLine = turf.transformTranslate(facadeLine, offsetDistanceKm, viewingSideBearing, { units: "kilometers" });
  const offsetLengthKm = turf.length(offsetLine, { units: "kilometers" });
  const horizontalSpacingKm = Math.max(params.horizontalPhotoSpacing, 1) / 1000;
  const sampleDistancesKm = createLineDistances(offsetLengthKm, horizontalSpacingKm, maxLinearSamples);
  const waypoints: Waypoint[] = [];

  if (offsetLengthKm <= 0) return [];

  createAltitudeLevels(params).forEach((altitude, levelIndex) => {
    const orderedDistances = levelIndex % 2 === 0 ? sampleDistancesKm : [...sampleDistancesKm].reverse();

    orderedDistances.forEach((distanceKm) => {
      const sampledPoint = turf.along(offsetLine, distanceKm, { units: "kilometers" }).geometry.coordinates as [number, number];
      const coordinate = toCoordinate(sampledPoint);

      waypoints.push({
        id: `WP-${String(waypoints.length + 1).padStart(3, "0")}`,
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
        altitude,
        speed,
        heading: cameraHeading,
        gimbalPitch: params.gimbalPitch,
        action: "photo",
        distanceToNext: 0,
      });
    });
  });

  return calculateWaypointDistances(waypoints);
}

function sampleLineWaypoints(
  line: GeoJSON.Feature<GeoJSON.LineString>,
  altitude: number,
  heading: number,
  params: BuildingParameters,
  speed: number,
  waypoints: Waypoint[],
) {
  const lineLengthKm = turf.length(line, { units: "kilometers" });
  if (lineLengthKm <= 0) return;

  const spacingKm = Math.max(params.horizontalPhotoSpacing, 1) / 1000;
  const distancesKm = createLineDistances(lineLengthKm, spacingKm, maxLinearSamples);

  distancesKm.forEach((distanceKm) => {
    const sampledPoint = turf.along(line, distanceKm, { units: "kilometers" }).geometry.coordinates as [number, number];
    const coordinate = toCoordinate(sampledPoint);

    waypoints.push({
      id: `WP-${String(waypoints.length + 1).padStart(3, "0")}`,
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      altitude,
      speed,
      heading,
      gimbalPitch: params.gimbalPitch,
      action: "photo",
      distanceToNext: 0,
    });
  });
}

function createBuildingAltitudeLevels(params: BuildingParameters, buildingHeight: number) {
  const maxSafeFacadeAltitude = Math.max(params.minAltitude, buildingHeight + 2);
  const boundedParams = {
    ...params,
    maxAltitude: Math.min(Math.max(params.maxAltitude, params.minAltitude), maxSafeFacadeAltitude),
  };

  return createAltitudeLevels(boundedParams);
}

function ringArea(ring: [number, number][]) {
  return Math.abs(
    ring.reduce((sum, coordinate, index) => {
      const next = ring[(index + 1) % ring.length];
      return sum + coordinate[0] * next[1] - next[0] * coordinate[1];
    }, 0) / 2,
  );
}

function largestOuterRing(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon): [number, number][] {
  const rings = geometry.type === "Polygon" ? [geometry.coordinates[0]] : geometry.coordinates.map((polygon) => polygon[0]);
  return rings.sort((a, b) => ringArea(b as [number, number][]) - ringArea(a as [number, number][]))[0] as [number, number][];
}

function makeOffsetPerimeterAtDistance(footprintPolygon: GeoJSON.Feature<GeoJSON.Polygon>, distanceM: number) {
  const offsetDistance = Math.max(distanceM, 0);
  const buffered = offsetDistance > 0 ? turf.buffer(footprintPolygon, offsetDistance, { units: "meters" }) : null;
  const ring = buffered?.geometry ? largestOuterRing(buffered.geometry) : footprintPolygon.geometry.coordinates[0];
  const closedRing = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring : [...ring, ring[0]];

  return turf.lineString(closedRing);
}

function makeOffsetPerimeter(footprintPolygon: GeoJSON.Feature<GeoJSON.Polygon>, params: BuildingParameters) {
  return makeOffsetPerimeterAtDistance(footprintPolygon, Math.max(params.distanceToBuilding, 1));
}

function sampleClosedPerimeter(
  perimeter: GeoJSON.Feature<GeoJSON.LineString>,
  altitude: number,
  params: BuildingParameters,
  speed: number,
  centroid: GeoJSON.Feature<GeoJSON.Point>,
  waypoints: Waypoint[],
  reverse = false,
  gimbalPitch = params.gimbalPitch,
) {
  const perimeterLengthKm = turf.length(perimeter, { units: "kilometers" });
  if (perimeterLengthKm <= 0) return;

  const spacingKm = Math.max(params.horizontalPhotoSpacing, 1) / 1000;
  const distancesKm = createLineDistances(perimeterLengthKm, spacingKm, maxPerimeterSamples, true);
  const orderedDistances = reverse ? distancesKm.reverse() : distancesKm;

  orderedDistances.forEach((distanceKm) => {
    const sampledPoint = turf.along(perimeter, distanceKm, { units: "kilometers" }).geometry.coordinates as [number, number];
    const coordinate = toCoordinate(sampledPoint);

    waypoints.push({
      id: `WP-${String(waypoints.length + 1).padStart(3, "0")}`,
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      altitude,
      speed,
      heading: normalizeHeading(turf.bearing(sampledPoint, centroid.geometry.coordinates as [number, number])),
      gimbalPitch,
      action: "photo",
      distanceToNext: 0,
    });
  });
}

function sampleBuildingOrbitWaypoints(
  perimeter: GeoJSON.Feature<GeoJSON.LineString>,
  params: BuildingParameters,
  speed: number,
  buildingHeight: number,
  centroid: GeoJSON.Feature<GeoJSON.Point>,
  turnCount: number,
) {
  const perimeterLengthKm = turf.length(perimeter, { units: "kilometers" });
  if (perimeterLengthKm <= 0) return [];

  const turns = Math.min(maxOrbitTurns, Math.max(1, Math.round(turnCount)));
  const spacingKm = Math.max(params.horizontalPhotoSpacing, 1) / 1000;
  const levels = createBuildingAltitudeLevels(params, buildingHeight);
  const minAltitude = levels[0] ?? params.minAltitude;
  const maxAltitude = levels[levels.length - 1] ?? minAltitude;
  const waypoints: Waypoint[] = [];

  Array.from({ length: turns }, (_, turnIndex) => turnIndex).forEach((turnIndex) => {
    const altitude =
      turns === 1 ? (minAltitude + maxAltitude) / 2 : minAltitude + ((maxAltitude - minAltitude) * turnIndex) / Math.max(turns - 1, 1);
    sampleClosedPerimeter(perimeter, altitude, params, speed, centroid, waypoints, turnIndex % 2 !== 0);
  });

  return waypoints;
}

function sampleRoofTransitionWaypoints(
  footprintPolygon: GeoJSON.Feature<GeoJSON.Polygon>,
  params: BuildingParameters,
  speed: number,
  centroid: GeoJSON.Feature<GeoJSON.Point>,
  startAltitude: number,
  roofAltitude: number,
) {
  const turns = getBuildingTurnPlan(params).transitionTurns;
  const waypoints: Waypoint[] = [];
  if (turns === 0) return waypoints;

  Array.from({ length: turns }, (_, turnIndex) => turnIndex).forEach((turnIndex) => {
    const progress = (turnIndex + 1) / (turns + 1);
    const easedProgress = 1 - Math.pow(1 - progress, 1.35);
    const offsetDistance = Math.max(params.distanceToBuilding * (1 - easedProgress), 0);
    const altitude = startAltitude + (roofAltitude - startAltitude) * progress;
    const gimbalPitch = params.gimbalPitch + (-90 - params.gimbalPitch) * progress;
    const perimeter = makeOffsetPerimeterAtDistance(footprintPolygon, offsetDistance);

    sampleClosedPerimeter(perimeter, altitude, params, speed, centroid, waypoints, turnIndex % 2 !== 0, Math.round(gimbalPitch));
  });

  return waypoints;
}

export function generateBuildingInspectionWaypoints(footprint: Coordinate[], params: BuildingParameters, speed: number, buildingHeight = params.maxAltitude): Waypoint[] {
  if (footprint.length < 3) return [];

  const closedFootprint = [...footprint, footprint[0]];
  const footprintPolygon = turf.polygon([closedFootprint.map(toLngLat)]);
  const centroid = turf.centroid(footprintPolygon);
  const offsetPerimeter = makeOffsetPerimeter(footprintPolygon, params);
  const turnPlan = getBuildingTurnPlan(params);
  const facadeWaypoints = sampleBuildingOrbitWaypoints(offsetPerimeter, params, speed, buildingHeight, centroid, turnPlan.facadeTurns);
  const roofAltitude = Math.max(buildingHeight + Math.max(params.roofClearance, 4), params.minAltitude + 4);
  const transitionStartAltitude = facadeWaypoints[facadeWaypoints.length - 1]?.altitude ?? Math.min(Math.max(params.maxAltitude, params.minAltitude), buildingHeight + 2);
  const transitionWaypoints = sampleRoofTransitionWaypoints(footprintPolygon, params, speed, centroid, transitionStartAltitude, roofAltitude);

  const roofWaypoints: Waypoint[] = [];
  const bbox = turf.bbox(footprintPolygon);
  const [minLongitude, minLatitude, maxLongitude, maxLatitude] = bbox;
  const widthKm = turf.distance([minLongitude, minLatitude], [maxLongitude, minLatitude], { units: "kilometers" });
  const heightKm = turf.distance([minLongitude, minLatitude], [minLongitude, maxLatitude], { units: "kilometers" });
  const requestedSpacingKm = Math.max(params.roofPhotoSpacing, 1) / 1000;
  const estimatedCells = Math.max(1, (widthKm / requestedSpacingKm) * (heightKm / requestedSpacingKm));
  const spacingKm =
    estimatedCells > maxRoofSamples
      ? Math.max(requestedSpacingKm, Math.sqrt(Math.max(widthKm * heightKm, 0.000001) / maxRoofSamples))
      : requestedSpacingKm;
  const grid = turf.pointGrid(bbox, spacingKm, { units: "kilometers", mask: footprintPolygon });
  const roofPoints = sampleCoordinates(
    grid.features.map((feature) => toCoordinate(feature.geometry.coordinates as [number, number])),
    maxRoofSamples,
  );
  const sortedRoofPoints = roofPoints.sort((a, b) => (a.latitude === b.latitude ? a.longitude - b.longitude : a.latitude - b.latitude));

  sortedRoofPoints.forEach((coordinate) => {
    roofWaypoints.push({
      id: `WP-${String(facadeWaypoints.length + roofWaypoints.length + 1).padStart(3, "0")}`,
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      altitude: roofAltitude,
      speed,
      heading: 0,
      gimbalPitch: -90,
      action: "photo",
      distanceToNext: 0,
    });
  });

  const combinedWaypoints = sampleCoordinates([...facadeWaypoints, ...transitionWaypoints, ...roofWaypoints], maxMissionWaypoints).map((waypoint, index) => ({
    ...waypoint,
    id: `WP-${String(index + 1).padStart(3, "0")}`,
  }));

  return calculateWaypointDistances(combinedWaypoints);
}
