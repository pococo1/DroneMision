import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { CameraCalculation, CameraPreset, Coordinate, TerrainCoverageAnalysis, TerrainParameters, Waypoint } from "../../types/mission";

type TerrainPreview = {
  waypoints: Waypoint[];
  coverage: TerrainCoverageAnalysis;
};

type TerrainDetailModalProps = {
  open: boolean;
  polygon: Coordinate[];
  terrain: TerrainParameters;
  cameraPreset: CameraPreset;
  cameraCalculation: CameraCalculation;
  onPreviewMission: (terrain: TerrainParameters) => TerrainPreview;
  onSave: (terrain: TerrainParameters) => void;
  onClose: () => void;
};

function updateNumber(terrain: TerrainParameters, field: keyof TerrainParameters, value: number) {
  return { ...terrain, [field]: value };
}

function normalizeTerrain(terrain: TerrainParameters): TerrainParameters {
  return {
    ...terrain,
    altitude: Math.max(5, Math.round(terrain.altitude)),
    speed: Math.max(1, Math.round(terrain.speed * 10) / 10),
    frontOverlap: Math.min(95, Math.max(20, Math.round(terrain.frontOverlap))),
    sideOverlap: Math.min(95, Math.max(20, Math.round(terrain.sideOverlap))),
    lineSpacing: Math.max(2, Math.round(terrain.lineSpacing)),
    photoSpacing: Math.max(2, Math.round(terrain.photoSpacing)),
    lineBearing: Math.round(((terrain.lineBearing % 360) + 360) % 360),
    gimbalPitch: Math.min(0, Math.max(-90, Math.round(terrain.gimbalPitch))),
  };
}

function formatArea(areaM2: number) {
  if (areaM2 >= 1_000_000) return `${(areaM2 / 1_000_000).toFixed(2)} km2`;
  if (areaM2 >= 10_000) return `${(areaM2 / 10_000).toFixed(2)} ha`;
  return `${areaM2.toFixed(0)} m2`;
}

export function TerrainDetailModal({
  open,
  polygon,
  terrain,
  cameraPreset,
  cameraCalculation,
  onPreviewMission,
  onSave,
  onClose,
}: TerrainDetailModalProps) {
  const [draft, setDraft] = useState(terrain);
  const [preview, setPreview] = useState<TerrainPreview>({ waypoints: [], coverage: { cells: [], summary: { totalAreaM2: 0, coveredAreaM2: 0, sufficientAreaM2: 0, insufficientAreaM2: 0, coveredPercent: 0, sufficientPercent: 0, averageHits: 0, cellCount: 0 } } });
  const [wasOpen, setWasOpen] = useState(false);
  const [modalOffset, setModalOffset] = useState({ x: 0, y: 0 });
  const dragState = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);

  useEffect(() => {
    if (open && !wasOpen) {
      setDraft(normalizeTerrain(terrain));
      setModalOffset({ x: 0, y: 0 });
      setPreview(onPreviewMission(normalizeTerrain(terrain)));
    }
    setWasOpen(open);
  }, [onPreviewMission, open, terrain, wasOpen]);

  const normalizedDraft = useMemo(() => normalizeTerrain(draft), [draft]);
  const coverageSummary = preview.coverage.summary;
  const photoCount = preview.waypoints.filter((waypoint) => waypoint.action === "photo" || waypoint.action === "interval").length;
  const weakCells = preview.coverage.cells.filter((cell) => cell.hits < 2).length;

  useEffect(() => {
    if (!open) return;

    const timeoutId = window.setTimeout(() => {
      setPreview(onPreviewMission(normalizedDraft));
    }, 120);

    return () => window.clearTimeout(timeoutId);
  }, [normalizedDraft, onPreviewMission, open]);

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

  function saveSafely() {
    try {
      onSave(normalizedDraft);
    } catch (error) {
      console.error("No se pudo guardar el editor fino de terreno", error);
      onClose();
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" hidden={!open}>
      <section
        aria-modal="true"
        className="building-detail-modal terrain-detail-modal"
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
            <span>Detalle terreno</span>
            <h2>Editor fino de cobertura</h2>
          </div>
          <button aria-label="Cerrar detalle terreno" className="icon-button secondary" type="button" onClick={onClose}>
            x
          </button>
        </header>

        <div className="detail-body terrain-detail-body">
          <div className="terrain-coverage-panel">
            <div className="coverage-meter">
              <span>Suficiente</span>
              <strong>{coverageSummary.sufficientPercent.toFixed(0)}%</strong>
              <div>
                <i style={{ width: `${Math.min(100, coverageSummary.sufficientPercent)}%` }} />
              </div>
            </div>
            <div className="coverage-meter secondary-meter">
              <span>Capturado</span>
              <strong>{coverageSummary.coveredPercent.toFixed(0)}%</strong>
              <div>
                <i style={{ width: `${Math.min(100, coverageSummary.coveredPercent)}%` }} />
              </div>
            </div>
            <div className="coverage-legend terrain-legend" aria-label="Leyenda cobertura terreno">
              <span><i className="heat-red" />0</span>
              <span><i className="heat-orange" />1</span>
              <span><i className="heat-lime" />2-3</span>
              <span><i className="heat-green" />4+</span>
            </div>
            <div className="detail-warning">
              El mapa de calor usa huella de camara sobre terreno plano. Al activar DEM, estas metricas podran corregirse con altura AGL real.
            </div>
          </div>

          <div className="detail-panel">
            <div className="detail-stats">
              <div>
                <span>Area poligono</span>
                <strong>{formatArea(coverageSummary.totalAreaM2)}</strong>
              </div>
              <div>
                <span>Area suficiente</span>
                <strong>{formatArea(coverageSummary.sufficientAreaM2)}</strong>
              </div>
              <div>
                <span>Area con huecos</span>
                <strong>{formatArea(coverageSummary.insufficientAreaM2)}</strong>
              </div>
              <div>
                <span>Media capturas</span>
                <strong>{coverageSummary.averageHits.toFixed(1)}x</strong>
              </div>
            </div>

            <div className="live-summary" aria-label="Resumen vivo terreno">
              <div>
                <span>Fotos</span>
                <strong>{photoCount}</strong>
              </div>
              <div>
                <span>Waypoints</span>
                <strong>{preview.waypoints.length}</strong>
              </div>
              <div>
                <span>Celdas</span>
                <strong>{coverageSummary.cellCount}</strong>
              </div>
              <div>
                <span>Debiles</span>
                <strong>{weakCells}</strong>
              </div>
            </div>

            <div className="camera-fov-note">
              <span>Camara</span>
              <strong>{cameraPreset.name}</strong>
              <em>{cameraCalculation.footprintWidthM.toFixed(0)} x {cameraCalculation.footprintHeightM.toFixed(0)} m</em>
            </div>

            <div className="field-grid">
              <label className="range-field">
                Altura m
                <input
                  min="5"
                  max="250"
                  type="range"
                  value={normalizedDraft.altitude}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "altitude", Number(event.target.value))))}
                />
                <strong>{normalizedDraft.altitude} m</strong>
              </label>
              <label className="range-field">
                Velocidad m/s
                <input
                  min="1"
                  max="15"
                  step="0.5"
                  type="range"
                  value={normalizedDraft.speed}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "speed", Number(event.target.value))))}
                />
                <strong>{normalizedDraft.speed} m/s</strong>
              </label>
              <label className="range-field">
                Solape frontal %
                <input
                  min="20"
                  max="95"
                  type="range"
                  value={normalizedDraft.frontOverlap}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "frontOverlap", Number(event.target.value))))}
                />
                <strong>{normalizedDraft.frontOverlap}%</strong>
              </label>
              <label className="range-field">
                Solape lateral %
                <input
                  min="20"
                  max="95"
                  type="range"
                  value={normalizedDraft.sideOverlap}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "sideOverlap", Number(event.target.value))))}
                />
                <strong>{normalizedDraft.sideOverlap}%</strong>
              </label>
              <label>
                Distancia pasadas m
                <input
                  min="2"
                  type="number"
                  value={normalizedDraft.lineSpacing}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "lineSpacing", Number(event.target.value))))}
                />
              </label>
              <label>
                Distancia fotos m
                <input
                  min="2"
                  type="number"
                  value={normalizedDraft.photoSpacing}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "photoSpacing", Number(event.target.value))))}
                />
              </label>
              <label className="range-field">
                Orientacion grados
                <input
                  min="0"
                  max="359"
                  type="range"
                  value={normalizedDraft.lineBearing}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "lineBearing", Number(event.target.value))))}
                />
                <strong>{normalizedDraft.lineBearing} deg</strong>
              </label>
              <label className="range-field">
                Gimbal grados
                <input
                  min="-90"
                  max="0"
                  type="range"
                  value={normalizedDraft.gimbalPitch}
                  onChange={(event) => setDraft(normalizeTerrain(updateNumber(draft, "gimbalPitch", Number(event.target.value))))}
                />
                <strong>{normalizedDraft.gimbalPitch} deg</strong>
              </label>
            </div>

            <div className="modal-actions">
              <button className="secondary" type="button" onClick={() => setPreview(onPreviewMission(normalizedDraft))}>
                Recalcular ahora
              </button>
              <button type="button" onClick={saveSafely} disabled={polygon.length < 3}>
                Guardar y volver
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
