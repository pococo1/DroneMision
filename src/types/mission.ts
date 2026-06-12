export type MissionMode = "terrain" | "building" | "manual";

export type WaypointAction = "photo" | "interval" | "wait" | "none";

export type SensorDomain = "aerial" | "ground" | "georeference";

export type CaptureMedium = "video360" | "photo" | "slam-point-cloud" | "gnss-rtk";

export type CaptureSensorPreset = {
  id: string;
  name: string;
  domain: SensorDomain;
  media: CaptureMedium[];
  available: "owned" | "pending" | "future";
  role: string;
};

export type CaptureStrategy = {
  primaryAerialSensorId: string;
  enabledSensorIds: string[];
  philosophy: string;
  exteriorWorkflow: string[];
  interiorWorkflow: string[];
  fusionWorkflow: string[];
  georeferencing: {
    primaryReference: string;
    correctionMode: string;
    futureBaseReady: boolean;
  };
  exportFormats: string[];
};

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
  captureStrategy: CaptureStrategy;
  waypoints: Waypoint[];
  summary: MissionSummaryStats;
};
