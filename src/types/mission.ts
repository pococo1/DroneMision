export type MissionMode = "terrain" | "building" | "manual";

export type WaypointAction = "photo" | "interval" | "wait" | "none";

export type Coordinate = {
  latitude: number;
  longitude: number;
};

export type BuildingSelection = {
  footprint: Coordinate[];
  height: number;
};

export type MapViewport = {
  center: Coordinate;
  zoom: number;
  bearing?: number;
  pitch?: number;
};

export type Waypoint = Coordinate & {
  id: string;
  altitude: number;
  speed: number;
  heading: number;
  gimbalPitch: number;
  action: WaypointAction;
  distanceToNext: number;
};

export type CameraPreset = {
  id: string;
  name: string;
  sensorWidthMm: number;
  sensorHeightMm: number;
  focalLengthMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
};

export type CameraCalculation = {
  gsdCmPerPx: number;
  footprintWidthM: number;
  footprintHeightM: number;
  photoSpacingM: number;
  lineSpacingM: number;
};

export type TerrainParameters = {
  altitude: number;
  speed: number;
  frontOverlap: number;
  sideOverlap: number;
  lineSpacing: number;
  photoSpacing: number;
  lineBearing: number;
  gimbalPitch: number;
};

export type BuildingParameters = {
  distanceToBuilding: number;
  minAltitude: number;
  maxAltitude: number;
  verticalLevels: number;
  orbitTurns: number;
  roofTransitionTurns: number;
  roofClearance: number;
  horizontalPhotoSpacing: number;
  roofPhotoSpacing: number;
  gimbalPitch: number;
};

export type MissionSummaryStats = {
  waypointCount: number;
  estimatedPhotos: number;
  totalDistanceM: number;
  estimatedTimeMin: number;
  batteryWarning: string;
};

export type MissionPlan = {
  id: string;
  name: string;
  mode: MissionMode;
  createdAt: string;
  polygon: Coordinate[];
  manualLine: Coordinate[];
  selectedBuildingFootprint: Coordinate[];
  selectedBuildingHeight: number;
  pointsOfInterest: Coordinate[];
  terrain: TerrainParameters;
  building: BuildingParameters;
  camera: CameraPreset;
  cameraCalculation: CameraCalculation;
  waypoints: Waypoint[];
  summary: MissionSummaryStats;
};
