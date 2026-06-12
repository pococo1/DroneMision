import { type FormEvent, useCallback, useMemo, useState } from "react";
import { BuildingDetailModal } from "./components/BuildingDetailModal/BuildingDetailModal";
import { MapEditor } from "./components/MapEditor/MapEditor";
import { MissionSummary } from "./components/MissionSummary/MissionSummary";
import { Sidebar } from "./components/Sidebar/Sidebar";
import { calculateCameraFootprint } from "./lib/CameraCalculator";
import { ExportManager } from "./lib/ExportManager";
import { generateBuildingInspectionWaypoints, generateFacadeWaypoints } from "./lib/FacadePlanner";
import { generateTerrainGrid, summarizeWaypoints } from "./lib/GridGenerator";
import { dronePresets } from "./presets/drones";
import { captureSensors, defaultCaptureStrategy } from "./presets/sensors";
import type { BuildingParameters, BuildingSelection, CaptureStrategy, Coordinate, MapViewport, MissionMode, MissionPlan, TerrainParameters, Waypoint } from "./types/mission";

const initialTerrain: TerrainParameters = {
  altitude: 80,
  speed: 5,
  frontOverlap: 80,
  sideOverlap: 70,
  lineSpacing: 28,
  photoSpacing: 18,
  lineBearing: 0,
  gimbalPitch: -90,
};

const initialBuilding: BuildingParameters = {
  distanceToBuilding: 12,
  minAltitude: 10,
  maxAltitude: 60,
  verticalLevels: 4,
  orbitTurns: 1,
  roofTransitionTurns: 2,
  roofClearance: 10,
  horizontalPhotoSpacing: 6,
  roofPhotoSpacing: 6,
  gimbalPitch: -35,
};

const baseSidebarWidth = 300;
const baseWorkspaceHeight = 743;

function getFootprintCenter(footprint: Coordinate[]): Coordinate | null {
  if (footprint.length === 0) return null;

  const bounds = footprint.reduce(
    (currentBounds, point) => ({
      minLatitude: Math.min(currentBounds.minLatitude, point.latitude),
      maxLatitude: Math.max(currentBounds.maxLatitude, point.latitude),
      minLongitude: Math.min(currentBounds.minLongitude, point.longitude),
      maxLongitude: Math.max(currentBounds.maxLongitude, point.longitude),
    }),
    {
      minLatitude: footprint[0].latitude,
      maxLatitude: footprint[0].latitude,
      minLongitude: footprint[0].longitude,
      maxLongitude: footprint[0].longitude,
    },
  );

  return {
    latitude: (bounds.minLatitude + bounds.maxLatitude) / 2,
    longitude: (bounds.minLongitude + bounds.maxLongitude) / 2,
  };
}

export default function App() {
  const [mode, setMode] = useState<MissionMode>("terrain");
  const [mapView, setMapView] = useState<"2d" | "3d">("2d");
  const [drawingEnabled, setDrawingEnabled] = useState(false);
  const [buildingSelectionEnabled, setBuildingSelectionEnabled] = useState(false);
  const [mapViewport, setMapViewport] = useState<MapViewport>({
    center: { latitude: 40.4168, longitude: -3.7038 },
    zoom: 15,
    bearing: -18,
    pitch: 62,
  });
  const [polygon, setPolygon] = useState<Coordinate[]>([]);
  const [facadeLine, setFacadeLine] = useState<Coordinate[]>([]);
  const [selectedBuildingFootprint, setSelectedBuildingFootprint] = useState<Coordinate[]>([]);
  const [selectedBuildingHeight, setSelectedBuildingHeight] = useState(22);
  const [buildingDetailOpen, setBuildingDetailOpen] = useState(false);
  const [buildingSelectionMessage, setBuildingSelectionMessage] = useState("Selecciona un edificio en 3D");
  const [terrain, setTerrain] = useState<TerrainParameters>(initialTerrain);
  const [building, setBuilding] = useState<BuildingParameters>(initialBuilding);
  const [captureStrategy, setCaptureStrategy] = useState<CaptureStrategy>(defaultCaptureStrategy);
  const [selectedCameraId, setSelectedCameraId] = useState(dronePresets[0].id);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchTarget, setSearchTarget] = useState<Coordinate | null>(null);
  const [searchStatus, setSearchStatus] = useState("");

  const selectedCamera = dronePresets.find((camera) => camera.id === selectedCameraId) ?? dronePresets[0];
  const cameraCalculation = useMemo(
    () => calculateCameraFootprint(selectedCamera, terrain.altitude, terrain.frontOverlap, terrain.sideOverlap),
    [selectedCamera, terrain.altitude, terrain.frontOverlap, terrain.sideOverlap],
  );
  const summary = useMemo(() => summarizeWaypoints(waypoints, terrain.speed), [terrain.speed, waypoints]);
  const altitudeLabel =
    mode === "building"
      ? `${Math.min(building.minAltitude, building.maxAltitude)}-${Math.max(building.minAltitude, building.maxAltitude)} m`
      : `${terrain.altitude} m`;
  const overlapLabel = mode === "building" ? "Fachada" : `${terrain.frontOverlap}% / ${terrain.sideOverlap}%`;

  function generateMission() {
    if (mode === "terrain") setWaypoints(generateTerrainGrid(polygon, terrain));
    if (mode === "building") {
      const nextWaypoints =
        selectedBuildingFootprint.length >= 3
          ? generateBuildingInspectionWaypoints(selectedBuildingFootprint, building, terrain.speed, selectedBuildingHeight)
          : generateFacadeWaypoints(facadeLine, building, terrain.speed);
      setWaypoints(nextWaypoints);
    }
    if (mode === "manual") setWaypoints([]);
  }

  const previewBuildingMissionWithParams = useCallback((nextBuilding: BuildingParameters) => {
    if (selectedBuildingFootprint.length >= 3) {
      return generateBuildingInspectionWaypoints(selectedBuildingFootprint, nextBuilding, terrain.speed, selectedBuildingHeight);
    }

    return generateFacadeWaypoints(facadeLine, nextBuilding, terrain.speed);
  }, [facadeLine, selectedBuildingFootprint, selectedBuildingHeight, terrain.speed]);

  function saveBuildingDetail(nextBuilding: BuildingParameters) {
    setBuilding(nextBuilding);
    setMode("building");
    setWaypoints(previewBuildingMissionWithParams(nextBuilding));
    setBuildingDetailOpen(false);
  }

  const updateMapViewport = useCallback((viewport: MapViewport) => {
    setMapViewport(viewport);
    setSearchTarget(null);
  }, []);

  const updatePolygonDrawing = useCallback((nextPolygon: Coordinate[]) => {
    setPolygon(nextPolygon);
    setWaypoints([]);
  }, []);

  const updateFacadeDrawing = useCallback((nextLine: Coordinate[]) => {
    setFacadeLine(nextLine);
    setSelectedBuildingFootprint([]);
    setSelectedBuildingHeight(22);
    setBuildingDetailOpen(false);
    setWaypoints([]);
  }, []);

  const updateSelectedBuilding = useCallback((selection: BuildingSelection) => {
    const center = getFootprintCenter(selection.footprint);

    setSelectedBuildingFootprint(selection.footprint);
    setSelectedBuildingHeight(selection.height);
    setBuildingDetailOpen(false);
    setBuildingSelectionMessage(`Edificio seleccionado: ${selection.height.toFixed(0)} m aprox.`);
    setBuildingSelectionEnabled(false);
    setMapViewport((current) => ({
      ...current,
      center: center ?? current.center,
      zoom: Math.max(current.zoom, 17.5),
      pitch: 62,
      bearing: -18,
    }));
    setFacadeLine([]);
    setWaypoints([]);
    setMode("building");
  }, []);

  const markBuildingSelectionMiss = useCallback(() => {
    setBuildingSelectionMessage("No se encontro edificio bajo la huella");
  }, []);

  function toggleBuildingSelection() {
    if (buildingSelectionEnabled) {
      setBuildingSelectionEnabled(false);
      setBuildingSelectionMessage(selectedBuildingFootprint.length > 2 ? "Edificio seleccionado" : "Selecciona un edificio en 3D");
      setMapViewport((current) => ({ ...current, pitch: 62, bearing: -18 }));
      return;
    }

    setBuildingSelectionEnabled(true);
    setDrawingEnabled(false);
    setBuildingSelectionMessage("Vista cenital: selecciona la huella del edificio");
    setMapViewport((current) => ({ ...current, pitch: 0, bearing: 0 }));
  }

  function changeMapView(nextView: "2d" | "3d") {
    setMapView(nextView);

    if (nextView === "2d") {
      setBuildingSelectionEnabled(false);
      setBuildingSelectionMessage(selectedBuildingFootprint.length > 2 ? "Edificio seleccionado" : "Selecciona un edificio en 3D");
      return;
    }

    setMapViewport((current) => ({
      ...current,
      pitch: buildingSelectionEnabled ? 0 : 62,
      bearing: buildingSelectionEnabled ? 0 : current.bearing ?? -18,
    }));
  }

  function undoDrawingPoint() {
    if (mode === "terrain") {
      updatePolygonDrawing(polygon.slice(0, -1));
      return;
    }

    if (mode === "building") {
      updateFacadeDrawing(facadeLine.slice(0, -1));
    }
  }

  const canUndoDrawingPoint = mode === "terrain" ? polygon.length > 0 : mode === "building" ? facadeLine.length > 0 : false;

  function buildPlan(): MissionPlan {
    return {
      id: "mission-draft",
      name: "drone-mision-3dgs-capture-plan",
      mode,
      createdAt: new Date().toISOString(),
      polygon,
      manualLine: facadeLine,
      selectedBuildingFootprint,
      selectedBuildingHeight,
      pointsOfInterest: [],
      terrain,
      building,
      camera: selectedCamera,
      cameraCalculation,
      captureStrategy,
      waypoints,
      summary,
    };
  }

  function exportMission(format: "json" | "csv" | "geojson" | "kml") {
    const plan = buildPlan();
    if (format === "json") ExportManager.exportJSON(plan);
    if (format === "csv") ExportManager.exportCSV(plan);
    if (format === "geojson") ExportManager.exportGeoJSON(plan);
    if (format === "kml") ExportManager.exportKML(plan);
  }

  async function searchLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;

    try {
      setSearchStatus("Buscando...");
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
      const results = (await response.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      const result = results[0];

      if (!result) {
        setSearchStatus("Sin resultados");
        return;
      }

      setSearchTarget({ latitude: Number(result.lat), longitude: Number(result.lon) });
      setMapViewport({
        center: { latitude: Number(result.lat), longitude: Number(result.lon) },
        zoom: 17,
        bearing: mapViewport.bearing,
        pitch: mapViewport.pitch,
      });
      setSearchStatus(result.display_name.split(",").slice(0, 2).join(","));
    } catch {
      setSearchStatus("No se pudo buscar");
    }
  }

  return (
    <main className="app-shell">
      <section
        className="workspace"
        style={{
          gridTemplateColumns: `minmax(0, 1fr) ${baseSidebarWidth}px`,
          height: `${baseWorkspaceHeight}px`,
        }}
      >
        <div className="map-panel">
          <header className="topbar">
            <div>
              <p>DroneMision 3DGS Planner</p>
              <h1>Captura multisensor para Gaussian Splatting</h1>
            </div>
            <form className="location-search" onSubmit={searchLocation}>
              <input
                aria-label="Buscar ubicacion"
                placeholder="Buscar ubicacion"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              <button type="submit">Buscar</button>
              <span>{searchStatus || "Avata 360 como plataforma aerea principal"}</span>
            </form>
            <div className="map-view-toggle" aria-label="Vista de mapa">
              <button className={mapView === "2d" ? "active" : ""} type="button" onClick={() => changeMapView("2d")}>
                2D
              </button>
              <button className={mapView === "3d" ? "active" : ""} type="button" onClick={() => changeMapView("3d")}>
                3D
              </button>
            </div>
            <div className="draw-mode-toggle" aria-label="Modo de interaccion">
              <button className={!drawingEnabled ? "active" : ""} type="button" onClick={() => setDrawingEnabled(false)}>
                Explorar
              </button>
              <button className={drawingEnabled ? "active" : ""} type="button" onClick={() => setDrawingEnabled(true)}>
                Dibujar
              </button>
            </div>
            <div className="building-select-toggle" aria-label="Seleccion de edificio">
              <button
                className={buildingSelectionEnabled ? "active" : ""}
                type="button"
                disabled={mapView !== "3d"}
                onClick={toggleBuildingSelection}
              >
                Seleccionar edificio
              </button>
              <span>{buildingSelectionMessage}</span>
            </div>
          </header>
          <MapEditor
            mode={mode}
            mapView={mapView}
            polygon={polygon}
            facadeLine={facadeLine}
            selectedBuildingFootprint={selectedBuildingFootprint}
            selectedBuildingHeight={selectedBuildingHeight}
            waypoints={waypoints}
            searchTarget={searchTarget}
            viewport={mapViewport}
            drawingEnabled={drawingEnabled}
            buildingSelectionEnabled={buildingSelectionEnabled}
            onPolygonChange={updatePolygonDrawing}
            onFacadeLineChange={updateFacadeDrawing}
            onSelectedBuildingChange={updateSelectedBuilding}
            onBuildingSelectionMiss={markBuildingSelectionMiss}
            onViewportChange={updateMapViewport}
          />
          <MissionSummary
            summary={summary}
            cameraCalculation={cameraCalculation}
            terrain={terrain}
            altitudeLabel={altitudeLabel}
            overlapLabel={overlapLabel}
          />
        </div>
        <Sidebar
          mode={mode}
          terrain={terrain}
          building={building}
          cameras={dronePresets}
          captureSensors={captureSensors}
          captureStrategy={captureStrategy}
          selectedCameraId={selectedCameraId}
          onModeChange={setMode}
          onTerrainChange={setTerrain}
          onBuildingChange={setBuilding}
          onCaptureStrategyChange={setCaptureStrategy}
          onCameraChange={setSelectedCameraId}
          onGenerate={generateMission}
          onUndoDrawingPoint={undoDrawingPoint}
          canUndoDrawingPoint={canUndoDrawingPoint}
          onClearDrawing={() => {
            setPolygon([]);
            setFacadeLine([]);
            setSelectedBuildingFootprint([]);
            setSelectedBuildingHeight(22);
            setBuildingDetailOpen(false);
            setBuildingSelectionMessage("Selecciona un edificio en 3D");
            setWaypoints([]);
          }}
          canOpenBuildingDetail={selectedBuildingFootprint.length >= 3}
          onOpenBuildingDetail={() => setBuildingDetailOpen(true)}
          onExport={exportMission}
        />
      </section>
      <BuildingDetailModal
        open={buildingDetailOpen}
        footprint={selectedBuildingFootprint}
        buildingHeight={selectedBuildingHeight}
        building={building}
        cameraPreset={selectedCamera}
        onPreviewMission={previewBuildingMissionWithParams}
        onSave={saveBuildingDetail}
        onClose={() => setBuildingDetailOpen(false)}
      />
      <section className="waypoint-table">
        <div className="table-header">
          <h2>Waypoints</h2>
          <span>{waypoints.length === 0 ? "Dibuja un poligono en el mapa y genera la mision." : `${waypoints.length} puntos generados`}</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Latitud</th>
                <th>Longitud</th>
                <th>Altura</th>
                <th>Velocidad</th>
                <th>Heading</th>
                <th>Gimbal</th>
                <th>Accion</th>
                <th>Dist. sig.</th>
              </tr>
            </thead>
            <tbody>
              {waypoints.map((waypoint) => (
                <tr key={waypoint.id}>
                  <td>{waypoint.id}</td>
                  <td>{waypoint.latitude.toFixed(7)}</td>
                  <td>{waypoint.longitude.toFixed(7)}</td>
                  <td>{waypoint.altitude.toFixed(1)} m</td>
                  <td>{waypoint.speed} m/s</td>
                  <td>{waypoint.heading} deg</td>
                  <td>{waypoint.gimbalPitch} deg</td>
                  <td>{waypoint.action}</td>
                  <td>{waypoint.distanceToNext.toFixed(1)} m</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
