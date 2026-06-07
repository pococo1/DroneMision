import type { MissionPlan, Waypoint } from "../../types/mission";

function downloadFile(filename: string, mimeType: string, content: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function csvEscape(value: string | number) {
  const text = String(value);
  return text.includes(",") || text.includes("\"") ? `"${text.replaceAll("\"", "\"\"")}"` : text;
}

export const ExportManager = {
  exportJSON(plan: MissionPlan) {
    downloadFile(`${plan.name}.json`, "application/json", JSON.stringify(plan, null, 2));
  },

  exportCSV(plan: MissionPlan) {
    const headers: Array<keyof Waypoint> = [
      "id",
      "latitude",
      "longitude",
      "altitude",
      "speed",
      "heading",
      "gimbalPitch",
      "action",
      "distanceToNext",
    ];
    const rows = plan.waypoints.map((waypoint) => headers.map((header) => csvEscape(waypoint[header])).join(","));
    downloadFile(`${plan.name}-waypoints.csv`, "text/csv", [headers.join(","), ...rows].join("\n"));
  },

  exportGeoJSON(plan: MissionPlan) {
    const content = {
      type: "FeatureCollection",
      features: plan.waypoints.map((waypoint) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [waypoint.longitude, waypoint.latitude, waypoint.altitude],
        },
        properties: waypoint,
      })),
    };
    downloadFile(`${plan.name}.geojson`, "application/geo+json", JSON.stringify(content, null, 2));
  },

  exportKML(plan: MissionPlan) {
    const points = plan.waypoints
      .map(
        (waypoint) => `
    <Placemark>
      <name>${waypoint.id}</name>
      <Point><coordinates>${waypoint.longitude},${waypoint.latitude},${waypoint.altitude}</coordinates></Point>
    </Placemark>`,
      )
      .join("");
    downloadFile(
      `${plan.name}.kml`,
      "application/vnd.google-earth.kml+xml",
      `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${plan.name}</name>${points}
  </Document>
</kml>`,
    );
  },
};
