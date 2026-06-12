# DroneMision 3DGS Planner

Planificador visual de captura multisensor para patrimonio, museos, arquitectura y entornos industriales. El objetivo ya no es depender solo de fotogrametria clasica: la herramienta prepara misiones y datasets para Gaussian Splatting combinando video 360, fotografia de alta calidad, SLAM y georreferenciacion RTK.

La plataforma aerea principal asumida para capturas exteriores es el DJI Avata 360. Su captura esferica permite cubrir fachadas, cubiertas y zonas ocultas con menos pasadas que una camara convencional.

Esta fase no conecta con el dron ni usa SDK: permite preparar misiones, revisar waypoints y exportar archivos reutilizables.

## Equipamiento objetivo

### Captura aerea

- DJI Avata 360 como plataforma principal para video 360.
- DJI Flip como apoyo fotografico ligero.
- DJI Mini 4 Pro como equipo pendiente si llega el pedido.

### Captura terrestre

- 3DMakerpro Raven Max RTK para SLAM y referencia espacial.
- 3 x Canon EOS M200 para imagenes de maxima calidad en zonas criticas.
- 2 x Insta360 X5 para video 360 inmersivo en interiores.

### Georreferenciacion

- Raven Max RTK.
- Correcciones RTK mediante NTRIP cuando exista cobertura.
- Preparado para una futura base RTK propia.

## Funciones actuales

- Mapa 2D con Leaflet y vista 3D con MapLibre.
- Dibujo de poligonos, lineas y seleccion de edificios 3D.
- Generacion de grids para terreno.
- Generacion de misiones de edificio con fachada, transicion hacia tejado y reticula de techo.
- Editor fino 3D orbitable con mapa de cobertura, conos de camara y simulacion del dron.
- Estrategia editable de sensores para Gaussian Splatting con Avata 360 como plataforma aerea principal.
- Exportacion JSON con filosofia de captura, sensores activos, flujo exterior/interior, georreferenciacion y formatos objetivo.
- Presets editables de camara DJI.
- Exportacion JSON, CSV, GeoJSON y KML.

## Filosofia de captura

El sistema esta preparado para fusionar distintas fuentes de datos:

1. Video 360 del DJI Avata 360.
2. Video 360 de Insta360 X5.
3. Fotografias de alta calidad de Canon EOS M200.
4. Nubes de puntos SLAM del Raven Max RTK.
5. Datos GNSS/RTK para alineacion global.

En exteriores, el Avata 360 debe realizar vuelos suaves, lentos y estables alrededor de edificios, estructuras y elementos patrimoniales, priorizando cobertura completa de fachadas, cubiertas y elementos elevados.

En interiores, el Raven Max RTK aporta geometria, las Insta360 X5 capturan informacion visual inmersiva y las Canon EOS M200 refuerzan las zonas que requieran maxima calidad.

## Fusion y salidas

La arquitectura debe permitir:

- Fusionar datasets de diferentes sensores.
- Usar la nube SLAM como referencia espacial.
- Generar Gaussian Splats de alta calidad.
- Exportar a Unity y Unreal Engine.
- Mantener compatibilidad con PLY, SPLAT y futuras variantes 3DGS.
- Anadir nuevos sensores sin modificar el nucleo del sistema.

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
- `src/presets/drones.ts`: presets fotograficos iniciales.
- `src/presets/sensors.ts`: sensores disponibles y estrategia multisensor 3DGS.

## Limitaciones

- No controla el dron.
- No usa DJI SDK.
- No garantiza compatibilidad real con DJI Fly, DJI Flip ni WPML/KMZ.
- No genera todavia Gaussian Splats directamente.
- La deteccion de edificios depende de los datos disponibles en el mapa 3D.
