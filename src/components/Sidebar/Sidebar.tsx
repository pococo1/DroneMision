import type { BuildingParameters, CameraPreset, CaptureSensorPreset, CaptureStrategy, MissionMode, TerrainParameters } from "../../types/mission";

type SidebarProps = {
  mode: MissionMode;
  terrain: TerrainParameters;
  building: BuildingParameters;
  cameras: CameraPreset[];
  captureSensors: CaptureSensorPreset[];
  captureStrategy: CaptureStrategy;
  selectedCameraId: string;
  onModeChange: (mode: MissionMode) => void;
  onTerrainChange: (terrain: TerrainParameters) => void;
  onBuildingChange: (building: BuildingParameters) => void;
  onCaptureStrategyChange: (strategy: CaptureStrategy) => void;
  onCameraChange: (cameraId: string) => void;
  onGenerate: () => void;
  onUndoDrawingPoint: () => void;
  onClearDrawing: () => void;
  canUndoDrawingPoint: boolean;
  canOpenBuildingDetail: boolean;
  onOpenBuildingDetail: () => void;
  onExport: (format: "json" | "csv" | "geojson" | "kml") => void;
};

const modeLabels: Record<MissionMode, string> = {
  terrain: "Terreno",
  building: "Edificio",
  manual: "Ruta manual",
};

export function Sidebar({
  mode,
  terrain,
  building,
  cameras,
  captureSensors,
  captureStrategy,
  selectedCameraId,
  onModeChange,
  onTerrainChange,
  onBuildingChange,
  onCaptureStrategyChange,
  onCameraChange,
  onGenerate,
  onUndoDrawingPoint,
  onClearDrawing,
  canUndoDrawingPoint,
  canOpenBuildingDetail,
  onOpenBuildingDetail,
  onExport,
}: SidebarProps) {
  function updateTerrain(field: keyof TerrainParameters, value: number) {
    onTerrainChange({ ...terrain, [field]: value });
  }

  function updateBuilding(field: keyof BuildingParameters, value: number) {
    onBuildingChange({ ...building, [field]: value });
  }

  function updatePrimaryAerialSensor(sensorId: string) {
    const enabledSensorIds = captureStrategy.enabledSensorIds.includes(sensorId)
      ? captureStrategy.enabledSensorIds
      : [...captureStrategy.enabledSensorIds, sensorId];

    onCaptureStrategyChange({
      ...captureStrategy,
      primaryAerialSensorId: sensorId,
      enabledSensorIds,
    });
  }

  function toggleCaptureSensor(sensorId: string, enabled: boolean) {
    const enabledSensorIds = enabled
      ? Array.from(new Set([...captureStrategy.enabledSensorIds, sensorId]))
      : captureStrategy.enabledSensorIds.filter((id) => id !== sensorId);

    onCaptureStrategyChange({
      ...captureStrategy,
      enabledSensorIds,
    });
  }

  const aerialSensors = captureSensors.filter((sensor) => sensor.domain === "aerial" && sensor.media.includes("video360"));

  return (
    <aside className="sidebar">
      <section className="panel">
        <div className="panel-title">
          <span>Modo</span>
          <strong>Planificacion</strong>
        </div>
        <div className="segmented">
          {(Object.keys(modeLabels) as MissionMode[]).map((item) => (
            <button className={mode === item ? "active" : ""} key={item} type="button" onClick={() => onModeChange(item)}>
              {modeLabels[item]}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <span>Camara</span>
          <strong>Preset editable</strong>
        </div>
        <select value={selectedCameraId} onChange={(event) => onCameraChange(event.target.value)}>
          {cameras.map((camera) => (
            <option key={camera.id} value={camera.id}>
              {camera.name}
            </option>
          ))}
        </select>
      </section>

      <section className="panel capture-panel">
        <div className="panel-title">
          <span>Gaussian Splatting</span>
          <strong>Fusion multisensor</strong>
        </div>
        <label className="select-label">
          Plataforma aerea 360
          <select value={captureStrategy.primaryAerialSensorId} onChange={(event) => updatePrimaryAerialSensor(event.target.value)}>
            {aerialSensors.map((sensor) => (
              <option key={sensor.id} value={sensor.id}>
                {sensor.name}
              </option>
            ))}
          </select>
        </label>
        <div className="sensor-list">
          {captureSensors.map((sensor) => (
            <label className="sensor-toggle" key={sensor.id}>
              <input
                type="checkbox"
                checked={captureStrategy.enabledSensorIds.includes(sensor.id)}
                onChange={(event) => toggleCaptureSensor(sensor.id, event.target.checked)}
              />
              <span>
                <strong>{sensor.name}</strong>
                <em>{sensor.media.join(" + ")} - {sensor.available}</em>
              </span>
            </label>
          ))}
        </div>
        <div className="workflow-card">
          <span>Referencia</span>
          <strong>{captureStrategy.georeferencing.primaryReference}</strong>
          <p>{captureStrategy.georeferencing.correctionMode}</p>
        </div>
        <div className="format-chips">
          {captureStrategy.exportFormats.map((format) => (
            <span key={format}>{format}</span>
          ))}
        </div>
      </section>

      {mode === "terrain" && <section className="panel">
        <div className="panel-title">
          <span>Terreno</span>
          <strong>Grid simple</strong>
        </div>
        <div className="field-grid">
          <label>
            Altura m
            <input type="number" value={terrain.altitude} onChange={(event) => updateTerrain("altitude", Number(event.target.value))} />
          </label>
          <label>
            Velocidad m/s
            <input type="number" value={terrain.speed} onChange={(event) => updateTerrain("speed", Number(event.target.value))} />
          </label>
          <label>
            Solape frontal %
            <input type="number" value={terrain.frontOverlap} onChange={(event) => updateTerrain("frontOverlap", Number(event.target.value))} />
          </label>
          <label>
            Solape lateral %
            <input type="number" value={terrain.sideOverlap} onChange={(event) => updateTerrain("sideOverlap", Number(event.target.value))} />
          </label>
          <label>
            Distancia pasadas m
            <input type="number" value={terrain.lineSpacing} onChange={(event) => updateTerrain("lineSpacing", Number(event.target.value))} />
          </label>
          <label>
            Distancia fotos m
            <input type="number" value={terrain.photoSpacing} onChange={(event) => updateTerrain("photoSpacing", Number(event.target.value))} />
          </label>
          <label>
            Orientacion grados
            <input type="number" value={terrain.lineBearing} onChange={(event) => updateTerrain("lineBearing", Number(event.target.value))} />
          </label>
          <label>
            Gimbal grados
            <input type="number" value={terrain.gimbalPitch} onChange={(event) => updateTerrain("gimbalPitch", Number(event.target.value))} />
          </label>
        </div>
      </section>}

      {mode === "building" && <section className="panel">
        <div className="panel-title">
          <span>Edificio</span>
          <strong>Fachada por niveles</strong>
        </div>
        <div className="field-grid">
          <label>
            Distancia edificio m
            <input
              type="number"
              value={building.distanceToBuilding}
              onChange={(event) => updateBuilding("distanceToBuilding", Number(event.target.value))}
            />
          </label>
          <label>
            Altura minima m
            <input type="number" value={building.minAltitude} onChange={(event) => updateBuilding("minAltitude", Number(event.target.value))} />
          </label>
          <label>
            Altura maxima m
            <input type="number" value={building.maxAltitude} onChange={(event) => updateBuilding("maxAltitude", Number(event.target.value))} />
          </label>
          <label>
            Niveles verticales
            <input
              type="number"
              min="1"
              value={building.verticalLevels}
              onChange={(event) => updateBuilding("verticalLevels", Number(event.target.value))}
            />
          </label>
          <label>
            Giros totales edificio
            <input
              type="number"
              min="1"
              max="24"
              value={building.orbitTurns}
              onChange={(event) => updateBuilding("orbitTurns", Number(event.target.value))}
            />
          </label>
          <label>
            Giros transicion techo
            <input
              type="number"
              min="0"
              max={Math.max(0, building.orbitTurns - 1)}
              value={building.roofTransitionTurns}
              onChange={(event) => updateBuilding("roofTransitionTurns", Number(event.target.value))}
            />
          </label>
          <label>
            Altura sobre techo m
            <input
              type="number"
              min="4"
              value={building.roofClearance}
              onChange={(event) => updateBuilding("roofClearance", Number(event.target.value))}
            />
          </label>
          <label>
            Separacion fachada m
            <input
              type="number"
              min="1"
              value={building.horizontalPhotoSpacing}
              onChange={(event) => updateBuilding("horizontalPhotoSpacing", Number(event.target.value))}
            />
          </label>
          <label>
            Separacion techo m
            <input
              type="number"
              min="1"
              value={building.roofPhotoSpacing}
              onChange={(event) => updateBuilding("roofPhotoSpacing", Number(event.target.value))}
            />
          </label>
          <label>
            Gimbal grados
            <input type="number" value={building.gimbalPitch} onChange={(event) => updateBuilding("gimbalPitch", Number(event.target.value))} />
          </label>
        </div>
      </section>}

      <section className="panel actions">
        <div className="generate-row">
          <button type="button" onClick={onGenerate}>Generar mision</button>
          <button
            aria-label="Detalle edificio"
            className="icon-button secondary"
            type="button"
            onClick={onOpenBuildingDetail}
            disabled={!canOpenBuildingDetail}
            title="Detalle edificio"
          >
            ⋮
          </button>
        </div>
        <div className="drawing-actions">
          <button className="secondary" type="button" onClick={onUndoDrawingPoint} disabled={!canUndoDrawingPoint}>
            Deshacer punto
          </button>
          <button className="secondary" type="button" onClick={onClearDrawing}>Limpiar dibujo</button>
        </div>
        <div className="export-row">
          <button type="button" onClick={() => onExport("json")}>JSON</button>
          <button type="button" onClick={() => onExport("csv")}>CSV</button>
          <button type="button" onClick={() => onExport("geojson")}>GeoJSON</button>
          <button type="button" onClick={() => onExport("kml")}>KML</button>
        </div>
      </section>
    </aside>
  );
}
