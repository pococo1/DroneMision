import type { CameraCalculation, MissionSummaryStats, TerrainParameters } from "../../types/mission";

type MissionSummaryProps = {
  summary: MissionSummaryStats;
  cameraCalculation: CameraCalculation;
  terrain: TerrainParameters;
  altitudeLabel?: string;
  overlapLabel?: string;
};

export function MissionSummary({ summary, cameraCalculation, terrain, altitudeLabel, overlapLabel }: MissionSummaryProps) {
  return (
    <section className="summary-strip">
      <div>
        <span>Waypoints</span>
        <strong>{summary.waypointCount}</strong>
      </div>
      <div>
        <span>Fotos estimadas</span>
        <strong>{summary.estimatedPhotos}</strong>
      </div>
      <div>
        <span>Distancia</span>
        <strong>{summary.totalDistanceM.toFixed(0)} m</strong>
      </div>
      <div>
        <span>Tiempo</span>
        <strong>{summary.estimatedTimeMin.toFixed(1)} min</strong>
      </div>
      <div>
        <span>Altura / GSD</span>
        <strong>{altitudeLabel ?? `${terrain.altitude} m`} / {cameraCalculation.gsdCmPerPx.toFixed(1)} cm/px</strong>
      </div>
      <div>
        <span>Solapes</span>
        <strong>{overlapLabel ?? `${terrain.frontOverlap}% / ${terrain.sideOverlap}%`}</strong>
      </div>
      <div className="battery-note">
        <span>Bateria</span>
        <strong>{summary.batteryWarning}</strong>
      </div>
    </section>
  );
}
