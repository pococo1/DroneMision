# DJI Photogrammetry Planner

Planificador visual de vuelos fotogrametricos para drones DJI. Esta fase no conecta con el dron ni usa SDK: permite preparar misiones, revisar waypoints y exportar archivos reutilizables.

## Funciones actuales

- Mapa 2D con Leaflet y vista 3D con MapLibre.
- Dibujo de poligonos, lineas y seleccion de edificios 3D.
- Generacion de grids para terreno.
- Generacion de misiones de edificio con fachada, transicion hacia tejado y reticula de techo.
- Editor fino 3D orbitable con mapa de cobertura, conos de camara y simulacion del dron.
- Presets editables de camara DJI.
- Exportacion JSON, CSV, GeoJSON y KML.

## Ejecutar en local

Instala dependencias:

```bash
npm install
```

Arranca el servidor de desarrollo:

```bash
npm run dev
```

Abre la URL que indique Vite, normalmente:

```text
http://127.0.0.1:5173/
```

## Build

```bash
npm run build
```

## Estructura principal

- `src/App.tsx`: estado principal de la app y generacion de misiones.
- `src/components/MapEditor`: mapa 2D/3D, dibujo y seleccion de edificios.
- `src/components/BuildingDetailModal`: editor fino 3D de edificios.
- `src/components/Sidebar`: parametros de planificacion y exportacion.
- `src/lib/FacadePlanner`: generacion de rutas de fachada, transicion y tejado.
- `src/lib/GridGenerator`: generacion de grids de terreno y resumen de waypoints.
- `src/lib/CameraCalculator`: calculos fotograficos basicos.
- `src/lib/ExportManager`: exportadores JSON, CSV, GeoJSON y KML.
- `src/presets/drones.ts`: presets iniciales DJI.

## Limitaciones

- No controla el dron.
- No usa DJI SDK.
- No garantiza compatibilidad real con DJI Fly, DJI Flip ni WPML/KMZ.
- La deteccion de edificios depende de los datos disponibles en el mapa 3D.
