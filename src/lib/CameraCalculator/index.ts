import type { CameraCalculation, CameraPreset } from "../../types/mission";

export function calculateCameraFootprint(
  camera: CameraPreset,
  flightAltitudeM: number,
  frontOverlap: number,
  sideOverlap: number,
): CameraCalculation {
  const footprintWidthM = (flightAltitudeM * camera.sensorWidthMm) / camera.focalLengthMm;
  const footprintHeightM = (flightAltitudeM * camera.sensorHeightMm) / camera.focalLengthMm;
  const gsdMPerPx = footprintWidthM / camera.imageWidthPx;

  return {
    gsdCmPerPx: gsdMPerPx * 100,
    footprintWidthM,
    footprintHeightM,
    photoSpacingM: footprintHeightM * (1 - frontOverlap / 100),
    lineSpacingM: footprintWidthM * (1 - sideOverlap / 100),
  };
}
