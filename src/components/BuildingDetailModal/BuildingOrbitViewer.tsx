import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BuildingParameters, CameraPreset, Coordinate, Waypoint } from "../../types/mission";

type BuildingOrbitViewerProps = {
  footprint: Coordinate[];
  buildingHeight: number;
  building: BuildingParameters;
  cameraPreset: CameraPreset;
  levelAltitudes: number[];
  roofAltitude: number;
  previewWaypoints: Waypoint[];
  simulationProgress: number;
};

function makeProjection(footprint: Coordinate[]) {
  const fallbackCenter = { latitude: 0, longitude: 0 };
  const center =
    footprint.length > 0
      ? {
          latitude: footprint.reduce((sum, point) => sum + point.latitude, 0) / footprint.length,
          longitude: footprint.reduce((sum, point) => sum + point.longitude, 0) / footprint.length,
        }
      : fallbackCenter;
  const metersPerLatitude = 111_320;
  const metersPerLongitude = Math.cos((center.latitude * Math.PI) / 180) * metersPerLatitude;
  const rawPoints = footprint.map(
    (point) => new THREE.Vector2((point.longitude - center.longitude) * metersPerLongitude, (point.latitude - center.latitude) * metersPerLatitude),
  );
  const maxExtent = Math.max(...rawPoints.map((point) => Math.max(Math.abs(point.x), Math.abs(point.y))), 1);
  const scale = Math.min(1, 16 / maxExtent);

  return {
    scale,
    points:
      footprint.length < 3
        ? [
            new THREE.Vector2(-6, -4),
            new THREE.Vector2(6, -4),
            new THREE.Vector2(6, 4),
            new THREE.Vector2(-6, 4),
          ]
        : rawPoints.map((point) => point.multiplyScalar(scale)),
    project(point: Coordinate, altitude = 0) {
      return new THREE.Vector3(
        (point.longitude - center.longitude) * metersPerLongitude * scale,
        altitude * scale,
        (point.latitude - center.latitude) * metersPerLatitude * scale,
      );
    },
  };
}

function signedArea(points: THREE.Vector2[]) {
  return (
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2
  );
}

function makeFootprintLoop(footprintPoints: THREE.Vector2[], altitude: number, offsetMeters: number, horizontalScale: number, color: number, dashed = false) {
  const offset = Math.max(offsetMeters, 0) * horizontalScale;
  const points = footprintPoints.map((point) => {
    const distance = Math.hypot(point.x, point.y);
    const scale = distance > 0.01 ? (distance + offset) / distance : 1;
    return new THREE.Vector3(point.x * scale, altitude, point.y * scale);
  });
  points.push(points[0].clone());

  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = dashed
    ? new THREE.LineDashedMaterial({ color, dashSize: 1.2, gapSize: 0.7, linewidth: 2 })
    : new THREE.LineBasicMaterial({ color, linewidth: 2 });
  const line = new THREE.Line(geometry, material);
  if (dashed) line.computeLineDistances();

  return line;
}

function makePreviewRoute(previewWaypoints: Waypoint[], project: (point: Coordinate, altitude?: number) => THREE.Vector3) {
  if (previewWaypoints.length < 2) return undefined;

  const routeStep = Math.max(1, Math.ceil(previewWaypoints.length / 1200));
  const sampledWaypoints = previewWaypoints.filter((_, index) => index % routeStep === 0);
  const lastWaypoint = previewWaypoints[previewWaypoints.length - 1];
  if (lastWaypoint && sampledWaypoints[sampledWaypoints.length - 1] !== lastWaypoint) sampledWaypoints.push(lastWaypoint);

  const points = sampledWaypoints.map((waypoint) => project(waypoint, waypoint.altitude));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xff5f2e, linewidth: 3 }));
}

function makeWaypointMarker(position: THREE.Vector3) {
  const group = new THREE.Group();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshStandardMaterial({ color: 0xff5f2e, roughness: 0.45 }));
  sphere.position.copy(position);
  group.add(sphere);

  const columnGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(position.x, 0, position.z), position]);
  group.add(new THREE.Line(columnGeometry, new THREE.LineBasicMaterial({ color: 0xffb199, transparent: true, opacity: 0.45 })));

  return group;
}

function calculateCameraFov(cameraPreset: CameraPreset) {
  const focalLength = Math.max(cameraPreset.focalLengthMm, 0.1);

  return {
    horizontal: 2 * Math.atan(cameraPreset.sensorWidthMm / (2 * focalLength)),
    vertical: 2 * Math.atan(cameraPreset.sensorHeightMm / (2 * focalLength)),
  };
}

function makeCameraBasis(waypoint: Waypoint) {
  const headingRad = (waypoint.heading * Math.PI) / 180;
  const pitchRad = (waypoint.gimbalPitch * Math.PI) / 180;
  const horizontalScale = Math.cos(pitchRad);
  const direction = new THREE.Vector3(
    Math.sin(headingRad) * horizontalScale,
    Math.sin(pitchRad),
    Math.cos(headingRad) * horizontalScale,
  ).normalize();
  const right = new THREE.Vector3(Math.cos(headingRad), 0, -Math.sin(headingRad)).normalize();
  const up = new THREE.Vector3().crossVectors(right, direction).normalize();

  return { direction, right, up };
}

function makeCameraFrustum(waypoint: Waypoint, origin: THREE.Vector3, distanceToTarget: number, cameraPreset: CameraPreset) {
  const group = new THREE.Group();
  const fov = calculateCameraFov(cameraPreset);
  const { direction, right, up } = makeCameraBasis(waypoint);
  const frustumLength = Math.max(distanceToTarget * 0.95, 4);
  const targetCenter = origin.clone().add(direction.multiplyScalar(frustumLength));
  const halfWidth = Math.max(Math.tan(fov.horizontal / 2) * frustumLength, 0.8);
  const halfHeight = Math.max(Math.tan(fov.vertical / 2) * frustumLength, 0.55);
  const corners = [
    targetCenter.clone().add(right.clone().multiplyScalar(-halfWidth)).add(up.clone().multiplyScalar(-halfHeight)),
    targetCenter.clone().add(right.clone().multiplyScalar(halfWidth)).add(up.clone().multiplyScalar(-halfHeight)),
    targetCenter.clone().add(right.clone().multiplyScalar(halfWidth)).add(up.clone().multiplyScalar(halfHeight)),
    targetCenter.clone().add(right.clone().multiplyScalar(-halfWidth)).add(up.clone().multiplyScalar(halfHeight)),
  ];
  const vertices = [
    origin,
    corners[0],
    origin,
    corners[1],
    origin,
    corners[2],
    origin,
    corners[3],
    corners[0],
    corners[1],
    corners[1],
    corners[2],
    corners[2],
    corners[3],
    corners[3],
    corners[0],
  ];

  const edgeLines = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(vertices),
    new THREE.LineBasicMaterial({ color: 0xff6a2e, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  group.add(edgeLines);

  const planeGeometry = new THREE.BufferGeometry().setFromPoints(corners);
  planeGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  group.add(
    new THREE.Mesh(
      planeGeometry,
      new THREE.MeshBasicMaterial({ color: 0xff9b63, transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false }),
    ),
  );

  const centerLine = new THREE.BufferGeometry().setFromPoints([origin, targetCenter]);
  group.add(new THREE.Line(centerLine, new THREE.LineBasicMaterial({ color: 0xff3d00, transparent: true, opacity: 0.24, depthWrite: false })));

  return group;
}

function makeDroneMarker() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0x13201f, roughness: 0.35, metalness: 0.15 }),
  );
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.25, 18),
    new THREE.MeshStandardMaterial({ color: 0x2f6fba, roughness: 0.4 }),
  );
  const armMaterial = new THREE.MeshStandardMaterial({ color: 0x13201f, roughness: 0.5 });
  const armA = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.14), armMaterial);
  const armB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.4), armMaterial);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x2f6fba, transparent: true, opacity: 0.55, side: THREE.DoubleSide });

  nose.position.z = 0.82;
  nose.rotation.x = Math.PI / 2;
  group.add(body, nose, armA, armB);

  [
    [-1.75, 0, -1.75],
    [1.75, 0, -1.75],
    [-1.75, 0, 1.75],
    [1.75, 0, 1.75],
  ].forEach(([x, y, z]) => {
    const rotor = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.035, 8, 24), ringMaterial);
    rotor.position.set(x, y, z);
    rotor.rotation.x = Math.PI / 2;
    group.add(rotor);
  });

  group.visible = false;
  return group;
}

function interpolateWaypointAtProgress(
  waypoints: Waypoint[],
  progress: number,
  project: (point: Coordinate, altitude?: number) => THREE.Vector3,
) {
  if (waypoints.length === 0) return undefined;
  if (waypoints.length === 1) {
    const waypoint = waypoints[0];
    return { index: 0, waypoint, position: project(waypoint, waypoint.altitude) };
  }

  const clampedProgress = Math.min(Math.max(progress, 0), 1);
  const exactIndex = clampedProgress * (waypoints.length - 1);
  const startIndex = Math.min(Math.floor(exactIndex), waypoints.length - 2);
  const endIndex = startIndex + 1;
  const localProgress = exactIndex - startIndex;
  const startWaypoint = waypoints[startIndex];
  const endWaypoint = waypoints[endIndex];
  const startPosition = project(startWaypoint, startWaypoint.altitude);
  const endPosition = project(endWaypoint, endWaypoint.altitude);
  const position = startPosition.lerp(endPosition, localProgress);

  return { index: startIndex, waypoint: startWaypoint, position };
}

function pointInPolygon(point: THREE.Vector2, polygon: THREE.Vector2[]) {
  let inside = false;

  for (let index = 0, previousIndex = polygon.length - 1; index < polygon.length; previousIndex = index, index += 1) {
    const current = polygon[index];
    const previous = polygon[previousIndex];
    const intersects =
      current.y > point.y !== previous.y > point.y &&
      point.x < ((previous.x - current.x) * (point.y - current.y)) / (previous.y - current.y || Number.EPSILON) + current.x;

    if (intersects) inside = !inside;
  }

  return inside;
}

function makeHeatColor(coverage: number) {
  if (coverage <= 0) return 0xef4444;
  if (coverage === 1) return 0xf59e0b;
  if (coverage <= 3) return 0x84cc16;
  return 0x22c55e;
}

function makeHeatThreeColor(coverage: number) {
  if (coverage <= 0) return new THREE.Color(0xef4444);
  if (coverage < 2) return new THREE.Color(0xf59e0b).lerp(new THREE.Color(0x84cc16), coverage - 1);
  return new THREE.Color(0x84cc16).lerp(new THREE.Color(0x22c55e), Math.min((coverage - 2) / 3, 1));
}

function isCoveredByWaypoint(target: THREE.Vector3, normal: THREE.Vector3, waypoint: Waypoint, waypointPosition: THREE.Vector3, cameraPreset: CameraPreset) {
  const cameraSide = waypointPosition.clone().sub(target).dot(normal);
  if (cameraSide <= 0) return false;

  const fov = calculateCameraFov(cameraPreset);
  const { direction, right, up } = makeCameraBasis(waypoint);
  const toTarget = target.clone().sub(waypointPosition);
  const forwardDistance = toTarget.dot(direction);
  if (forwardDistance <= 0.05) return false;

  const horizontalAngle = Math.atan2(toTarget.dot(right), forwardDistance);
  const verticalAngle = Math.atan2(toTarget.dot(up), forwardDistance);

  return Math.abs(horizontalAngle) <= fov.horizontal / 2 && Math.abs(verticalAngle) <= fov.vertical / 2;
}

function makeCoverageHeatmap(
  footprintPoints: THREE.Vector2[],
  buildingHeight: number,
  previewWaypoints: Waypoint[],
  project: (point: Coordinate, altitude?: number) => THREE.Vector3,
  cameraPreset: CameraPreset,
) {
  const group = new THREE.Group();
  const photoWaypoints = previewWaypoints.filter((waypoint) => waypoint.action === "photo");
  if (footprintPoints.length < 3 || photoWaypoints.length === 0) return group;

  const outwardSign = signedArea(footprintPoints) >= 0 ? 1 : -1;
  const sampledPhotos = photoWaypoints.filter((_, index) => index % Math.max(1, Math.ceil(photoWaypoints.length / 220)) === 0);
  const projectedPhotos = sampledPhotos.map((waypoint) => ({ waypoint, position: project(waypoint, waypoint.altitude) }));
  const heatMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: false,
    side: THREE.FrontSide,
    depthWrite: true,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const coverageAt = (target: THREE.Vector3, normal: THREE.Vector3) =>
    projectedPhotos.reduce((count, photo) => count + (isCoveredByWaypoint(target, normal, photo.waypoint, photo.position, cameraPreset) ? 1 : 0), 0);

  const makeSurfaceMesh = (positions: number[], colors: number[], indices: number[], normal: THREE.Vector3) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const positionAttribute = geometry.getAttribute("position");
    const normalAttribute = geometry.getAttribute("normal");
    const firstNormal = new THREE.Vector3(normalAttribute.getX(0), normalAttribute.getY(0), normalAttribute.getZ(0));
    if (firstNormal.dot(normal) < 0) {
      const currentIndex = geometry.getIndex();
      if (currentIndex) {
        const nextIndices = Array.from(currentIndex.array, Number);
        for (let index = 0; index < nextIndices.length; index += 3) {
          [nextIndices[index + 1], nextIndices[index + 2]] = [nextIndices[index + 2], nextIndices[index + 1]];
        }
        geometry.setIndex(nextIndices);
        geometry.computeVertexNormals();
      }
    }

    positionAttribute.needsUpdate = true;
    const mesh = new THREE.Mesh(geometry, heatMaterial);
    group.add(mesh);
  };

  footprintPoints.forEach((start, index) => {
    const end = footprintPoints[(index + 1) % footprintPoints.length];
    const edge = new THREE.Vector2(end.x - start.x, end.y - start.y);
    const length = Math.max(edge.length(), 0.01);
    const horizontalSamples = Math.min(180, Math.max(24, Math.ceil(length / 0.18)));
    const verticalSamples = Math.min(160, Math.max(36, Math.ceil(buildingHeight / 0.24)));
    const normal = new THREE.Vector3(edge.y * outwardSign, 0, -edge.x * outwardSign).normalize();
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    for (let vIndex = 0; vIndex <= verticalSamples; vIndex += 1) {
      const altitude = (buildingHeight * vIndex) / verticalSamples;
      for (let hIndex = 0; hIndex <= horizontalSamples; hIndex += 1) {
        const progress = hIndex / horizontalSamples;
        const position = new THREE.Vector3(start.x + edge.x * progress, altitude, start.y + edge.y * progress).add(normal.clone().multiplyScalar(0.045));
        const color = makeHeatThreeColor(coverageAt(position, normal));
        positions.push(position.x, position.y, position.z);
        colors.push(color.r, color.g, color.b);
      }
    }

    for (let vIndex = 0; vIndex < verticalSamples; vIndex += 1) {
      for (let hIndex = 0; hIndex < horizontalSamples; hIndex += 1) {
        const a = vIndex * (horizontalSamples + 1) + hIndex;
        const b = a + 1;
        const c = a + horizontalSamples + 2;
        const d = a + horizontalSamples + 1;
        indices.push(a, b, c, a, c, d);
      }
    }

    makeSurfaceMesh(positions, colors, indices, normal);
  });

  const minX = Math.min(...footprintPoints.map((point) => point.x));
  const maxX = Math.max(...footprintPoints.map((point) => point.x));
  const minZ = Math.min(...footprintPoints.map((point) => point.y));
  const maxZ = Math.max(...footprintPoints.map((point) => point.y));
  const roofStep = Math.max(0.28, Math.max(maxX - minX, maxZ - minZ) / 78);
  const roofPositions: number[] = [];
  const roofColors: number[] = [];
  const roofIndices: number[] = [];

  for (let x = minX; x <= maxX; x += roofStep) {
    for (let z = minZ; z <= maxZ; z += roofStep) {
      const roofPoint = new THREE.Vector2(x + roofStep / 2, z + roofStep / 2);
      if (!pointInPolygon(roofPoint, footprintPoints)) continue;

      const target = new THREE.Vector3(roofPoint.x, buildingHeight + 0.08, roofPoint.y);
      const color = makeHeatThreeColor(coverageAt(target, new THREE.Vector3(0, 1, 0)));
      const baseIndex = roofPositions.length / 3;
      roofPositions.push(
        x,
        buildingHeight + 0.08,
        z,
        x + roofStep,
        buildingHeight + 0.08,
        z,
        x + roofStep,
        buildingHeight + 0.08,
        z + roofStep,
        x,
        buildingHeight + 0.08,
        z + roofStep,
      );
      Array.from({ length: 4 }).forEach(() => roofColors.push(color.r, color.g, color.b));
      roofIndices.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex, baseIndex + 2, baseIndex + 3);
    }
  }

  if (roofPositions.length > 0) makeSurfaceMesh(roofPositions, roofColors, roofIndices, new THREE.Vector3(0, 1, 0));

  return group;
}

export function BuildingOrbitViewer({
  footprint,
  buildingHeight,
  building,
  cameraPreset,
  levelAltitudes,
  roofAltitude,
  previewWaypoints,
  simulationProgress,
}: BuildingOrbitViewerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const simulationProgressRef = useRef(simulationProgress);

  useEffect(() => {
    simulationProgressRef.current = simulationProgress;
  }, [simulationProgress]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf8faf9);

    const camera = new THREE.PerspectiveCamera(45, host.clientWidth / Math.max(host.clientHeight, 1), 0.1, 2000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(20, 45, 26);
    scene.add(keyLight);

    const projection = makeProjection(footprint);
    const verticalScale = projection.scale;
    const displayBuildingHeight = Math.max(buildingHeight * verticalScale, 2);
    const displayLevelAltitudes = levelAltitudes.map((altitude) => altitude * verticalScale);
    const displayRoofAltitude = roofAltitude * verticalScale;
    const displaySafetyDistance = building.distanceToBuilding * projection.scale;
    controls.target.set(0, Math.max(displayBuildingHeight * 0.45, 4), 0);

    const groundSize = Math.max(50, displaySafetyDistance * 4);
    const grid = new THREE.GridHelper(groundSize, 18, 0xd6e0de, 0xe7eeec);
    scene.add(grid);
    const shapePoints = projection.points.map((point) => new THREE.Vector2(point.x, -point.y));
    if (signedArea(shapePoints) > 0) shapePoints.reverse();
    const shape = new THREE.Shape(shapePoints);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: displayBuildingHeight, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    const buildingMesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: 0xf2b84b,
        transparent: true,
        opacity: previewWaypoints.length > 0 ? 0.14 : 0.82,
        roughness: 0.72,
        metalness: 0.05,
        side: THREE.FrontSide,
      }),
    );
    scene.add(buildingMesh);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: 0xd95f2b, linewidth: 2 }),
    );
    scene.add(edges);

    const box = new THREE.Box3().setFromObject(buildingMesh);
    const width = Math.max((box.max.x - box.min.x) / 2 + displaySafetyDistance, 6);
    const depth = Math.max((box.max.z - box.min.z) / 2 + displaySafetyDistance, 6);
    const clearance = makeFootprintLoop(projection.points, 0.18, building.distanceToBuilding, projection.scale, 0x1b7f79, true);
    scene.add(clearance);

    if (previewWaypoints.length === 0) {
      displayLevelAltitudes.forEach((altitude) => {
        scene.add(makeFootprintLoop(projection.points, altitude, building.distanceToBuilding, projection.scale, 0xf26d3d));
      });
      scene.add(makeFootprintLoop(projection.points, displayRoofAltitude, 0, projection.scale, 0x2f6fba, true));
    }

    const previewRoute = makePreviewRoute(previewWaypoints, projection.project);
    if (previewRoute) scene.add(previewRoute);
    const markerStep = Math.max(1, Math.ceil(previewWaypoints.length / 500));
    const frustumStep = Math.max(1, Math.ceil(previewWaypoints.length / 26));
    previewWaypoints.forEach((waypoint, index) => {
      const position = projection.project(waypoint, waypoint.altitude);
      if (index % markerStep === 0 || index === previewWaypoints.length - 1) scene.add(makeWaypointMarker(position));
      if (waypoint.action === "photo" && (index % frustumStep === 0 || index === previewWaypoints.length - 1)) {
        scene.add(makeCameraFrustum(waypoint, position, Math.max(displaySafetyDistance, 6), cameraPreset));
      }
    });
    if (previewWaypoints.length > 0) {
      scene.add(makeCoverageHeatmap(projection.points, displayBuildingHeight, previewWaypoints, projection.project, cameraPreset));
    }
    const droneMarker = makeDroneMarker();
    scene.add(droneMarker);
    let activeFrustum: THREE.Group | null = null;
    let activeFrustumIndex = -1;
    const activeFrustumDistance = Math.max(displaySafetyDistance, 6);

    const maxAltitude = Math.max(displayRoofAltitude, displayBuildingHeight + 6, 20);
    camera.position.set(width * 1.8, maxAltitude * 0.9, depth * 2.1);
    controls.update();

    const resizeObserver = new ResizeObserver(() => {
      const widthPx = host.clientWidth;
      const heightPx = Math.max(host.clientHeight, 1);
      camera.aspect = widthPx / heightPx;
      camera.updateProjectionMatrix();
      renderer.setSize(widthPx, heightPx);
    });
    resizeObserver.observe(host);

    let frameId = 0;
    const animate = () => {
      const simulationSample = interpolateWaypointAtProgress(previewWaypoints, simulationProgressRef.current, projection.project);
      droneMarker.visible = Boolean(simulationSample);
      if (simulationSample) {
        const { index, waypoint, position } = simulationSample;
        droneMarker.position.copy(position);
        droneMarker.rotation.y = (waypoint.heading * Math.PI) / 180;

        if (activeFrustumIndex !== index) {
          if (activeFrustum) scene.remove(activeFrustum);
          activeFrustum = makeCameraFrustum(waypoint, position, activeFrustumDistance, cameraPreset);
          activeFrustum.traverse((child) => {
            if (child instanceof THREE.Line || child instanceof THREE.LineSegments) {
              const material = child.material as THREE.LineBasicMaterial;
              material.opacity = 0.75;
            }
          });
          scene.add(activeFrustum);
          activeFrustumIndex = index;
        }
      } else if (activeFrustum) {
        scene.remove(activeFrustum);
        activeFrustum = null;
        activeFrustumIndex = -1;
      }

      controls.update();
      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(animate);
    };
    animate();

    return () => {
      try {
        window.cancelAnimationFrame(frameId);
        resizeObserver.disconnect();
        controls.dispose();
        renderer.dispose();
        geometry.dispose();
        if (renderer.domElement.parentNode === host) {
          host.removeChild(renderer.domElement);
        }
      } catch (error) {
        console.warn("No se pudo desmontar el visor 3D limpiamente", error);
      }
    };
  }, [building, buildingHeight, cameraPreset, footprint, levelAltitudes, previewWaypoints, roofAltitude]);

  return <div className="orbit-viewer" ref={hostRef} />;
}
