import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { BuildingOrbitViewer } from "./BuildingOrbitViewer";
import type { BuildingParameters, CameraPreset, Coordinate, Waypoint } from "../../types/mission";

type BuildingDetailModalProps = {
  open: boolean;
  footprint: Coordinate[];
  buildingHeight: number;
  building: BuildingParameters;
  cameraPreset: CameraPreset;
  onPreviewMission: (building: BuildingParameters) => Waypoint[];
  onSave: (building: BuildingParameters) => void;
  onClose: () => void;
};

function updateNumber(building: BuildingParameters, field: keyof BuildingParameters, value: number) {
  return { ...building, [field]: value };
}

function normalizeBuilding(building: BuildingParameters, buildingHeight: number): BuildingParameters {
  const minAltitude = Math.max(1, Math.round(building.minAltitude));
  const facadeLimit = Math.max(minAltitude, Math.ceil(buildingHeight + 2));
  const maxAltitude = Math.max(minAltitude, Math.min(Math.round(building.maxAltitude), facadeLimit));
  const maxOrbitTurns = 24;
  const orbitTurns = Math.min(maxOrbitTurns, Math.max(1, Math.round(building.orbitTurns)));
  const roofTransitionTurns = Math.min(12, Math.max(0, Math.round(building.roofTransitionTurns ?? 2)), Math.max(orbitTurns - 1, 0));

  return {
    ...building,
    distanceToBuilding: Math.max(3, Math.round(building.distanceToBuilding)),
    minAltitude,
    maxAltitude,
    verticalLevels: Math.max(1, Math.round(building.verticalLevels)),
    orbitTurns,
    roofTransitionTurns,
    roofClearance: Math.max(4, Math.round(building.roofClearance)),
    horizontalPhotoSpacing: Math.max(1, Math.round(building.horizontalPhotoSpacing)),
    roofPhotoSpacing: Math.max(1, Math.round(building.roofPhotoSpacing ?? building.horizontalPhotoSpacing)),
  };
}

function createLevelAltitudes(building: BuildingParameters, buildingHeight: number) {
  const normalized = normalizeBuilding(building, buildingHeight);
  const levels = normalized.verticalLevels;
  const minAltitude = normalized.minAltitude;
  const maxAltitude = normalized.maxAltitude;

  if (levels === 1) return [minAltitude];

  const step = (maxAltitude - minAltitude) / (levels - 1);
  return Array.from({ length: levels }, (_, index) => minAltitude + step * index);
}

function summarizePreview(waypoints: Waypoint[]) {
  const totalDistanceM = waypoints.reduce((sum, waypoint) => sum + waypoint.distanceToNext, 0);
  const averageSpeed =
    waypoints.length > 0 ? waypoints.reduce((sum, waypoint) => sum + waypoint.speed, 0) / waypoints.length : 0;

  return {
    photos: waypoints.filter((waypoint) => waypoint.action === "photo" || waypoint.action === "interval").length,
    distanceM: totalDistanceM,
    timeMin: averageSpeed > 0 ? totalDistanceM / averageSpeed / 60 : 0,
  };
}

function calculateFovLabel(cameraPreset: CameraPreset) {
  const focalLength = Math.max(cameraPreset.focalLengthMm, 0.1);
  const horizontal = (2 * Math.atan(cameraPreset.sensorWidthMm / (2 * focalLength)) * 180) / Math.PI;
  const vertical = (2 * Math.atan(cameraPreset.sensorHeightMm / (2 * focalLength)) * 180) / Math.PI;

  return `${horizontal.toFixed(0)} x ${vertical.toFixed(0)} deg`;
}

export function BuildingDetailModal({ open, footprint, buildingHeight, building, cameraPreset, onPreviewMission, onSave, onClose }: BuildingDetailModalProps) {
  const [draft, setDraft] = useState(building);
  const [previewWaypoints, setPreviewWaypoints] = useState<Waypoint[]>([]);
  const [wasOpen, setWasOpen] = useState(false);
  const [modalOffset, setModalOffset] = useState({ x: 0, y: 0 });
  const [simulationPlaying, setSimulationPlaying] = useState(false);
  const [simulationProgress, setSimulationProgress] = useState(0);
  const [simulationSpeed, setSimulationSpeed] = useState(1);
  const dragState = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);

  useEffect(() => {
    if (open && !wasOpen) {
      setDraft(normalizeBuilding(building, buildingHeight));
      setPreviewWaypoints([]);
      setModalOffset({ x: 0, y: 0 });
      setSimulationPlaying(false);
      setSimulationProgress(0);
    }
    setWasOpen(open);
  }, [building, buildingHeight, open, wasOpen]);

  const normalizedDraft = useMemo(() => normalizeBuilding(draft, buildingHeight), [buildingHeight, draft]);
  const levelAltitudes = useMemo(() => createLevelAltitudes(normalizedDraft, buildingHeight), [buildingHeight, normalizedDraft]);
  const roofAltitude = Math.max(buildingHeight + Math.max(normalizedDraft.roofClearance, 4), normalizedDraft.minAltitude + 4);
  const previewSummary = useMemo(() => summarizePreview(previewWaypoints), [previewWaypoints]);
  const fovLabel = useMemo(() => calculateFovLabel(cameraPreset), [cameraPreset]);
  const facadeTurnCount = Math.max(1, normalizedDraft.orbitTurns - normalizedDraft.roofTransitionTurns);

  useEffect(() => {
    if (!open) return;

    const timeoutId = window.setTimeout(() => {
      setPreviewWaypoints(onPreviewMission(normalizedDraft));
    }, 120);

    return () => window.clearTimeout(timeoutId);
  }, [normalizedDraft, onPreviewMission, open]);

  useEffect(() => {
    setSimulationPlaying(false);
    setSimulationProgress(0);
  }, [previewWaypoints]);

  useEffect(() => {
    if (!open || !simulationPlaying || previewWaypoints.length < 2) return;

    let frameId = 0;
    let lastTime = performance.now();
    const baseDurationSeconds = Math.min(90, Math.max(12, previewWaypoints.length * 0.08));

    const tick = (time: number) => {
      const deltaSeconds = (time - lastTime) / 1000;
      lastTime = time;
      setSimulationProgress((currentProgress) => {
        const nextProgress = currentProgress + (deltaSeconds * simulationSpeed) / baseDurationSeconds;
        if (nextProgress >= 1) {
          setSimulationPlaying(false);
          return 1;
        }
        return nextProgress;
      });
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);

    return () => window.cancelAnimationFrame(frameId);
  }, [open, previewWaypoints.length, simulationPlaying, simulationSpeed]);

  const footprintLabel = footprint.length > 0 ? `${footprint.length} vertices` : "Sin huella";
  const activeWaypointNumber =
    previewWaypoints.length > 0 ? Math.min(previewWaypoints.length, Math.max(1, Math.round(simulationProgress * (previewWaypoints.length - 1)) + 1)) : 0;

  function startModalDrag(event: PointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest("button, input, select, textarea")) return;

    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: modalOffset.x,
      originY: modalOffset.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragModal(event: PointerEvent<HTMLElement>) {
    const currentDrag = dragState.current;
    if (!currentDrag || currentDrag.pointerId !== event.pointerId) return;

    setModalOffset({
      x: currentDrag.originX + event.clientX - currentDrag.startX,
      y: currentDrag.originY + event.clientY - currentDrag.startY,
    });
  }

  function stopModalDrag(event: PointerEvent<HTMLElement>) {
    if (dragState.current?.pointerId === event.pointerId) {
      dragState.current = null;
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function closeSafely() {
    try {
      setSimulationPlaying(false);
      setPreviewWaypoints([]);
      onClose();
    } catch (error) {
      console.error("No se pudo cerrar el editor fino", error);
      onClose();
    }
  }

  function saveSafely() {
    try {
      setSimulationPlaying(false);
      setPreviewWaypoints([]);
      onSave(normalizedDraft);
    } catch (error) {
      console.error("No se pudo guardar el editor fino", error);
      onClose();
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" hidden={!open}>
      <section
        aria-modal="true"
        className="building-detail-modal"
        role="dialog"
        style={{ transform: `translate(${modalOffset.x}px, ${modalOffset.y}px)` }}
      >
        <header
          className="modal-header draggable"
          onPointerDown={startModalDrag}
          onPointerMove={dragModal}
          onPointerUp={stopModalDrag}
          onPointerCancel={stopModalDrag}
        >
          <div>
            <span>Detalle edificio</span>
            <h2>Editor fino de mision</h2>
          </div>
          <button aria-label="Cerrar detalle edificio" className="icon-button secondary" type="button" onClick={closeSafely}>
            x
          </button>
        </header>

        <div className="detail-body">
          <div className="dummy-stage" aria-label="Vista dummy edificio">
            <div className="dummy-camera-info">
              <strong>{draft.gimbalPitch} deg</strong>
              <span>gimbal fachada</span>
            </div>
            <div className="coverage-legend" aria-label="Leyenda cobertura">
              <span><i className="heat-red" />0</span>
              <span><i className="heat-orange" />1</span>
              <span><i className="heat-lime" />2-3</span>
              <span><i className="heat-green" />4+</span>
            </div>
            {open && (
              <BuildingOrbitViewer
                footprint={footprint}
                buildingHeight={buildingHeight}
                building={normalizedDraft}
                cameraPreset={cameraPreset}
                levelAltitudes={levelAltitudes}
                roofAltitude={roofAltitude}
                previewWaypoints={previewWaypoints}
                simulationProgress={simulationProgress}
              />
            )}
          </div>

          <div className="detail-panel">
            <div className="detail-stats">
              <div>
                <span>Huella</span>
                <strong>{footprintLabel}</strong>
              </div>
              <div>
                <span>Altura detectada</span>
                <strong>{buildingHeight.toFixed(0)} m</strong>
              </div>
              <div>
                <span>Techo sugerido</span>
                <strong>{roofAltitude.toFixed(0)} m</strong>
              </div>
              <div>
                <span>Giros totales</span>
                <strong>{normalizedDraft.orbitTurns}</strong>
              </div>
            </div>

            <div className="live-summary" aria-label="Resumen vivo de mision">
              <div>
                <span>Fotos</span>
                <strong>{previewSummary.photos}</strong>
              </div>
              <div>
                <span>Waypoints</span>
                <strong>{previewWaypoints.length}</strong>
              </div>
              <div>
                <span>Distancia</span>
                <strong>{previewSummary.distanceM.toFixed(0)} m</strong>
              </div>
              <div>
                <span>Tiempo</span>
                <strong>{previewSummary.timeMin.toFixed(1)} min</strong>
              </div>
            </div>

            <div className="camera-fov-note">
              <span>Conos por FOV</span>
              <strong>{cameraPreset.name}</strong>
              <em>{fovLabel}</em>
            </div>
            <div className="camera-fov-note">
              <span>Ruta fachada</span>
              <strong>Anillos paralelos</strong>
              <em>{facadeTurnCount} fachada + {normalizedDraft.roofTransitionTurns} transicion</em>
            </div>

            <div className="simulation-panel">
              <div>
                <span>Simulacion</span>
                <strong>{activeWaypointNumber > 0 ? `WP-${String(activeWaypointNumber).padStart(3, "0")}` : "Sin mision"}</strong>
                <em>{Math.round(simulationProgress * 100)}%</em>
              </div>
              <input
                aria-label="Progreso simulacion"
                min="0"
                max="100"
                type="range"
                value={Math.round(simulationProgress * 100)}
                onChange={(event) => {
                  setSimulationPlaying(false);
                  setSimulationProgress(Number(event.target.value) / 100);
                }}
                disabled={previewWaypoints.length < 2}
              />
              <div className="simulation-controls">
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setSimulationPlaying((currentValue) => !currentValue)}
                  disabled={previewWaypoints.length < 2}
                >
                  {simulationPlaying ? "Pausar" : "Reproducir"}
                </button>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    setSimulationPlaying(false);
                    setSimulationProgress(0);
                  }}
                  disabled={previewWaypoints.length < 2}
                >
                  Reiniciar
                </button>
                <label>
                  Velocidad
                  <select value={simulationSpeed} onChange={(event) => setSimulationSpeed(Number(event.target.value))}>
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1x</option>
                    <option value={2}>2x</option>
                    <option value={4}>4x</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="field-grid">
              <label className="range-field">
                Distancia seguridad m
                <input
                  min="3"
                  max="40"
                  type="range"
                  value={normalizedDraft.distanceToBuilding}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "distanceToBuilding", Number(event.target.value)), buildingHeight))}
                />
                <strong>{normalizedDraft.distanceToBuilding} m</strong>
              </label>
              <label className="range-field">
                Altura minima m
                <input
                  min="1"
                  max={Math.max(2, Math.ceil(buildingHeight + 2))}
                  type="range"
                  value={normalizedDraft.minAltitude}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "minAltitude", Number(event.target.value)), buildingHeight))}
                />
                <strong>{normalizedDraft.minAltitude} m</strong>
              </label>
              <label className="range-field">
                Altura maxima fachada m
                <input
                  min={normalizedDraft.minAltitude}
                  max={Math.max(normalizedDraft.minAltitude, Math.ceil(buildingHeight + 2))}
                  type="range"
                  value={normalizedDraft.maxAltitude}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "maxAltitude", Number(event.target.value)), buildingHeight))}
                />
                <strong>{normalizedDraft.maxAltitude} m</strong>
              </label>
              <label className="range-field">
                Niveles verticales
                <input
                  min="1"
                  max="10"
                  type="range"
                  value={normalizedDraft.verticalLevels}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "verticalLevels", Number(event.target.value)), buildingHeight))}
                />
                <strong>{normalizedDraft.verticalLevels}</strong>
              </label>
              <label className="range-field">
                Giros totales edificio
                <input
                  min="1"
                  max="24"
                  type="range"
                  value={normalizedDraft.orbitTurns}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "orbitTurns", Number(event.target.value)), buildingHeight))}
                />
                <strong>{normalizedDraft.orbitTurns}</strong>
              </label>
              <label className="range-field">
                Giros transicion techo
                <input
                  min="0"
                  max={Math.max(0, normalizedDraft.orbitTurns - 1)}
                  type="range"
                  value={normalizedDraft.roofTransitionTurns}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "roofTransitionTurns", Number(event.target.value)), buildingHeight))}
                />
                <strong>{normalizedDraft.roofTransitionTurns}</strong>
              </label>
              <label className="range-field">
                Altura sobre techo m
                <input
                  min="4"
                  max="35"
                  type="range"
                  value={normalizedDraft.roofClearance}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "roofClearance", Number(event.target.value)), buildingHeight))}
                />
                <strong>{normalizedDraft.roofClearance} m</strong>
              </label>
              <label>
                Separacion fachada m
                <input
                  min="1"
                  type="number"
                  value={normalizedDraft.horizontalPhotoSpacing}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "horizontalPhotoSpacing", Number(event.target.value)), buildingHeight))}
                />
              </label>
              <label>
                Separacion techo m
                <input
                  min="1"
                  type="number"
                  value={normalizedDraft.roofPhotoSpacing}
                  onChange={(event) => setDraft(normalizeBuilding(updateNumber(draft, "roofPhotoSpacing", Number(event.target.value)), buildingHeight))}
                />
              </label>
              <label className="range-field">
                Gimbal fachada grados
                <input
                  min="-90"
                  max="0"
                  type="range"
                  value={draft.gimbalPitch}
                  onChange={(event) => setDraft(updateNumber(draft, "gimbalPitch", Number(event.target.value)))}
                />
                <strong>{draft.gimbalPitch} deg</strong>
              </label>
            </div>

            <p className="detail-warning">
              La Fase 1 no evita automaticamente edificios colindantes: usa esta vista para aumentar distancia, alturas y niveles antes de exportar.
            </p>

            <div className="modal-actions">
              <button className="secondary" type="button" onClick={() => setPreviewWaypoints(onPreviewMission(normalizedDraft))}>
                Recalcular ahora
              </button>
              <button type="button" onClick={saveSafely}>
                Guardar y volver
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
