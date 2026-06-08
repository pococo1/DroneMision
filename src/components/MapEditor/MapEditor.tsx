import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, Polygon, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { MapLibre3DMap } from "./MapLibre3DMap";
import type { BuildingSelection, Coordinate, MapViewport, MissionMode, TerrainCoverageAnalysis, TerrainCoverageCell, Waypoint } from "../../types/mission";
import "leaflet/dist/leaflet.css";

type MapEditorProps = {
  mode: MissionMode;
  mapView: "2d" | "3d";
  polygon: Coordinate[];
  facadeLine: Coordinate[];
  selectedBuildingFootprint: Coordinate[];
  selectedBuildingHeight: number;
  waypoints: Waypoint[];
  terrainCoverage: TerrainCoverageAnalysis;
  searchTarget: Coordinate | null;
  viewport: MapViewport;
  drawingEnabled: boolean;
  buildingSelectionEnabled: boolean;
  onPolygonChange: (polygon: Coordinate[]) => void;
  onFacadeLineChange: (line: Coordinate[]) => void;
  onSelectedBuildingChange: (selection: BuildingSelection) => void;
  onBuildingSelectionMiss: () => void;
  onViewportChange: (viewport: MapViewport) => void;
};

const heatColors: Record<TerrainCoverageCell["level"], string> = {
  0: "#ef4444",
  1: "#f97316",
  2: "#facc15",
  3: "#84cc16",
  4: "#22c55e",
};

function FitMapToMission({
  polygon,
  facadeLine,
  waypoints,
  searchTarget,
  onViewportChange,
}: Pick<MapEditorProps, "polygon" | "facadeLine" | "waypoints" | "searchTarget" | "onViewportChange">) {
  const map = useMapEvents({});

  useEffect(() => {
    if (searchTarget) {
      map.flyTo([searchTarget.latitude, searchTarget.longitude], 17);
      onViewportChange({ center: searchTarget, zoom: 17 });
      return;
    }

    const points = waypoints.length > 0 ? waypoints : polygon.length > 0 ? polygon : facadeLine;
    if (points.length < 2) return;
    map.fitBounds(points.map((point) => [point.latitude, point.longitude]), { padding: [40, 40] });
    window.requestAnimationFrame(() => {
      const center = map.getCenter();
      onViewportChange({ center: { latitude: center.lat, longitude: center.lng }, zoom: map.getZoom() });
    });
  }, [facadeLine, map, onViewportChange, polygon, searchTarget, waypoints]);

  return null;
}

function LeafletViewportSync({
  viewport,
  onViewportChange,
}: Pick<MapEditorProps, "viewport" | "onViewportChange">) {
  const map = useMap();

  useEffect(() => {
    map.setView([viewport.center.latitude, viewport.center.longitude], viewport.zoom, { animate: false });
  }, [map, viewport]);

  useMapEvents({
    moveend(event) {
      const movedMap = event.target;
      const center = movedMap.getCenter();
      onViewportChange({ center: { latitude: center.lat, longitude: center.lng }, zoom: movedMap.getZoom() });
    },
    zoomend(event) {
      const movedMap = event.target;
      const center = movedMap.getCenter();
      onViewportChange({ center: { latitude: center.lat, longitude: center.lng }, zoom: movedMap.getZoom() });
    },
  });

  return null;
}

function LeafletDrawingCursorSync({ drawingEnabled }: Pick<MapEditorProps, "drawingEnabled">) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    container.classList.toggle("is-drawing", drawingEnabled);
    container.classList.toggle("is-exploring", !drawingEnabled);

    return () => {
      container.classList.remove("is-drawing", "is-exploring");
    };
  }, [drawingEnabled, map]);

  return null;
}

function PolygonDrawing({
  mode,
  drawingEnabled,
  polygon,
  facadeLine,
  onPolygonChange,
  onFacadeLineChange,
}: Pick<MapEditorProps, "mode" | "drawingEnabled" | "polygon" | "facadeLine" | "onPolygonChange" | "onFacadeLineChange">) {
  useMapEvents({
    click(event) {
      if (!drawingEnabled) return;
      const coordinate = { latitude: event.latlng.lat, longitude: event.latlng.lng };
      if (mode === "terrain") onPolygonChange([...polygon, coordinate]);
      if (mode === "building") onFacadeLineChange([...facadeLine, coordinate]);
    },
  });

  return null;
}

export function MapEditor({
  mode,
  mapView,
  polygon,
  facadeLine,
  selectedBuildingFootprint,
  selectedBuildingHeight,
  waypoints,
  terrainCoverage,
  searchTarget,
  viewport,
  drawingEnabled,
  buildingSelectionEnabled,
  onPolygonChange,
  onFacadeLineChange,
  onSelectedBuildingChange,
  onBuildingSelectionMiss,
  onViewportChange,
}: MapEditorProps) {
  const route = waypoints.map((waypoint) => [waypoint.latitude, waypoint.longitude] as [number, number]);

  if (mapView === "3d") {
    return (
      <div className="map-editor-frame">
        <MapLibre3DMap
          mode={mode}
          polygon={polygon}
          facadeLine={facadeLine}
          selectedBuildingFootprint={selectedBuildingFootprint}
          selectedBuildingHeight={selectedBuildingHeight}
          waypoints={waypoints}
          terrainCoverage={terrainCoverage}
          searchTarget={searchTarget}
          viewport={viewport}
          drawingEnabled={drawingEnabled}
          buildingSelectionEnabled={buildingSelectionEnabled}
          onPolygonChange={onPolygonChange}
          onFacadeLineChange={onFacadeLineChange}
          onSelectedBuildingChange={onSelectedBuildingChange}
          onBuildingSelectionMiss={onBuildingSelectionMiss}
          onViewportChange={onViewportChange}
        />
      </div>
    );
  }

  return (
    <div className="map-editor-frame">
      <MapContainer
        className={`map-canvas ${drawingEnabled ? "is-drawing" : "is-exploring"}`}
        center={[viewport.center.latitude, viewport.center.longitude]}
        zoom={viewport.zoom}
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <LeafletViewportSync viewport={viewport} onViewportChange={onViewportChange} />
        <LeafletDrawingCursorSync drawingEnabled={drawingEnabled} />
        <PolygonDrawing
          mode={mode}
          drawingEnabled={drawingEnabled}
          polygon={polygon}
          facadeLine={facadeLine}
          onPolygonChange={onPolygonChange}
          onFacadeLineChange={onFacadeLineChange}
        />
        <FitMapToMission
          polygon={polygon}
          facadeLine={facadeLine}
          waypoints={waypoints}
          searchTarget={searchTarget}
          onViewportChange={onViewportChange}
        />
        {polygon.length > 1 && (
          <Polyline positions={polygon.map((point) => [point.latitude, point.longitude])} pathOptions={{ color: "#1b7f79", dashArray: "6 6" }} />
        )}
        {polygon.length > 2 && <Polygon positions={polygon.map((point) => [point.latitude, point.longitude])} pathOptions={{ color: "#1b7f79" }} />}
        {facadeLine.length > 1 && (
          <Polyline
            positions={facadeLine.map((point) => [point.latitude, point.longitude])}
            pathOptions={{ color: "#2f6fba", dashArray: "8 6", weight: 4 }}
          />
        )}
        {terrainCoverage.cells.map((cell) => (
          <Polygon
            key={cell.id}
            positions={cell.polygon.map((point) => [point.latitude, point.longitude])}
            pathOptions={{
              color: heatColors[cell.level],
              fillColor: heatColors[cell.level],
              fillOpacity: 0.3,
              opacity: 0.18,
              weight: 1,
            }}
          />
        ))}
        {route.length > 1 && <Polyline positions={route} pathOptions={{ color: "#f26d3d", weight: 3 }} />}
        {waypoints.map((waypoint) => (
          <CircleMarker key={waypoint.id} center={[waypoint.latitude, waypoint.longitude]} pathOptions={{ color: "#f26d3d" }} radius={5}>
            <Tooltip>{waypoint.id}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
