import type { CaptureSensorPreset, CaptureStrategy } from "../types/mission";

export const captureSensors: CaptureSensorPreset[] = [
  {
    id: "dji-avata-360",
    name: "DJI Avata 360",
    domain: "aerial",
    media: ["video360"],
    available: "owned",
    role: "Plataforma aerea principal para capturas esfericas 360 de exteriores.",
  },
  {
    id: "dji-flip",
    name: "DJI Flip",
    domain: "aerial",
    media: ["photo"],
    available: "owned",
    role: "Apoyo aereo ligero para fotografia y pasadas complementarias.",
  },
  {
    id: "dji-mini-4-pro",
    name: "DJI Mini 4 Pro",
    domain: "aerial",
    media: ["photo"],
    available: "pending",
    role: "Aereo fotografico de respaldo si llega el pedido.",
  },
  {
    id: "raven-max-rtk",
    name: "3DMakerpro Raven Max RTK",
    domain: "ground",
    media: ["slam-point-cloud", "gnss-rtk"],
    available: "owned",
    role: "Nube SLAM y referencia espacial para interiores y alineacion global.",
  },
  {
    id: "canon-eos-m200",
    name: "3 x Canon EOS M200",
    domain: "ground",
    media: ["photo"],
    available: "owned",
    role: "Fotografia de alta calidad para zonas criticas y detalle fino.",
  },
  {
    id: "insta360-x5",
    name: "2 x Insta360 X5",
    domain: "ground",
    media: ["video360"],
    available: "owned",
    role: "Video 360 inmersivo para interiores y espacios de dificil cobertura.",
  },
];

export const defaultCaptureStrategy: CaptureStrategy = {
  primaryAerialSensorId: "dji-avata-360",
  enabledSensorIds: ["dji-avata-360", "dji-flip", "raven-max-rtk", "canon-eos-m200", "insta360-x5"],
  philosophy:
    "Combinar video 360, fotografia de alta calidad, nubes SLAM y RTK para generar Gaussian Splats sin depender solo de fotogrametria clasica.",
  exteriorWorkflow: [
    "Vuelos suaves y lentos del DJI Avata 360 alrededor de edificios, estructuras y patrimonio.",
    "Cobertura continua de fachadas, cubiertas, elementos elevados y zonas con oclusiones.",
    "Pasadas fotograficas complementarias con DJI Flip o Mini 4 Pro cuando se necesite mas detalle.",
  ],
  interiorWorkflow: [
    "Raven Max RTK para geometria SLAM y referencia espacial.",
    "Insta360 X5 para informacion visual inmersiva.",
    "Canon EOS M200 para imagenes de maxima calidad en zonas criticas.",
  ],
  fusionWorkflow: [
    "Usar la nube SLAM como referencia espacial local.",
    "Alinear datasets con GNSS/RTK y correcciones NTRIP cuando haya cobertura.",
    "Preparar salida compatible con Gaussian Splatting, Unity y Unreal Engine.",
  ],
  georeferencing: {
    primaryReference: "Raven Max RTK",
    correctionMode: "NTRIP cuando exista cobertura",
    futureBaseReady: true,
  },
  exportFormats: ["PLY", "SPLAT", "3DGS", "Unity", "Unreal Engine"],
};
