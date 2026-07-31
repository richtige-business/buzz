import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { BigBrainCorpus } from "./bigBrainProjection.ts";

export const BIG_BRAIN_MODEL_URL = "/big-brain-model.json";

export const BIG_BRAIN_MODEL_SOURCE = {
  name: "Free_Brain.obj",
  sha256: "b320fca9c990bf914e441ac0604b837258cec5b7a2ec1698b93dffe61aa16503",
  vertices: 5_559,
  triangles: 11_200,
} as const;

const DEFAULT_NODE_COLOR = "#9aa0a6";

type BrainModel = {
  positions: number[];
  indices: number[];
  interior?: number[][];
  source?: typeof BIG_BRAIN_MODEL_SOURCE;
};

export type BigBrainSceneNode = {
  id: string;
  title: string;
  color: string;
  weight: number;
  selectable: boolean;
};

export type BigBrainSceneData = {
  nodes: readonly BigBrainSceneNode[];
  edges: readonly { source: string; target: string }[];
};

export type BigBrainThemeColors = {
  background: string;
  foreground: string;
  primary: string;
  mutedForeground: string;
  border: string;
};

type StyleReader = Pick<CSSStyleDeclaration, "getPropertyValue">;

export type BigBrainView3DProps = {
  corpus: BigBrainCorpus;
  focusedIds?: ReadonlySet<string> | null;
  selectedDocumentId?: string | null;
  onNodeHover?: (nodeId: string | null) => void;
  onDocumentSelect?: (documentId: string) => void;
};

/** Project the same Wiki graph used by the source-faithful 2D view into 3D. */
export function createBigBrainSceneData(
  corpus: BigBrainCorpus,
): BigBrainSceneData {
  const selectableIds = new Set(corpus.files.map((file) => file.id));
  return {
    nodes: corpus.nodes.map((node) => ({
      id: node.id,
      title: node.title,
      color: DEFAULT_NODE_COLOR,
      weight: node.weight,
      selectable: selectableIds.has(node.id),
    })),
    edges: corpus.edges.map((edge) => ({
      source: edge.source,
      target: edge.target,
    })),
  };
}

/** Reproduce the original hover-over-scope focus precedence. */
export function resolveBigBrainActivity(
  scene: BigBrainSceneData,
  focusedIds: ReadonlySet<string> | null | undefined,
  hoveredId: string | null,
  selectedId: string | null,
): ReadonlySet<string> {
  const knownIds = new Set(scene.nodes.map((node) => node.id));
  const primaryId =
    hoveredId && knownIds.has(hoveredId)
      ? hoveredId
      : focusedIds?.size
        ? null
        : selectedId && knownIds.has(selectedId)
          ? selectedId
          : null;
  if (primaryId) {
    const active = new Set([primaryId]);
    for (const edge of scene.edges) {
      if (edge.source === primaryId && knownIds.has(edge.target)) {
        active.add(edge.target);
      }
      if (edge.target === primaryId && knownIds.has(edge.source)) {
        active.add(edge.source);
      }
    }
    return active;
  }
  if (!focusedIds?.size) return new Set<string>();
  return new Set([...focusedIds].filter((id) => knownIds.has(id)));
}

function toCssColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const hsl = trimmed.match(
    /^(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?%)\s+(\d+(?:\.\d+)?%)$/,
  );
  return hsl ? `hsl(${hsl[1]}, ${hsl[2]}, ${hsl[3]})` : trimmed;
}

/** Resolve the canvas palette from the same semantic variables as Buzz UI. */
export function readBigBrainThemeColors(
  style: StyleReader,
): BigBrainThemeColors {
  return {
    background: toCssColor(style.getPropertyValue("--background"), "#ffffff"),
    foreground: toCssColor(style.getPropertyValue("--foreground"), "#111111"),
    primary: toCssColor(style.getPropertyValue("--primary"), "#3b82f6"),
    mutedForeground: toCssColor(
      style.getPropertyValue("--muted-foreground"),
      "#737373",
    ),
    border: toCssColor(style.getPropertyValue("--border"), "#d4d4d4"),
  };
}

function mulberry32(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let result = Math.imul(value ^ (value >>> 15), 1 | value);
    result =
      (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result;
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministically extend the baked interior pool without overlapping nodes. */
export function createBigBrainInteriorPositions(
  interior: readonly (readonly number[])[],
  count: number,
): Array<[number, number, number]> {
  if (count <= 0) return [];
  const seen = new Set<string>();
  const points = interior
    .filter(
      (point) => point.length >= 3 && point.slice(0, 3).every(Number.isFinite),
    )
    .map(([x = 0, y = 0, z = 0]) => [x, y, z] as [number, number, number])
    .filter((point) => {
      const key = point.join(":");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const random = mulberry32(0x9e3779b1 ^ count);
  for (let index = points.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [points[index], points[other]] = [points[other], points[index]];
  }
  if (points.length >= count) return points.slice(0, count);

  const maxima = points.reduce<[number, number, number]>(
    (current, point) => [
      Math.max(current[0], Math.abs(point[0])),
      Math.max(current[1], Math.abs(point[1])),
      Math.max(current[2], Math.abs(point[2])),
    ],
    [0, 0, 0],
  );
  const radii: [number, number, number] = [
    Math.max(0.82, maxima[0] * 0.8),
    Math.max(0.68, maxima[1] * 0.8),
    Math.max(1, maxima[2] * 0.8),
  ];
  let resolution = Math.max(3, Math.ceil(Math.cbrt(count * 2.4)));
  let candidates: Array<[number, number, number]> = [];
  while (points.length + candidates.length < count) {
    candidates = [];
    for (let xIndex = 0; xIndex < resolution; xIndex += 1) {
      const x = -1 + (2 * (xIndex + 0.5)) / resolution;
      for (let yIndex = 0; yIndex < resolution; yIndex += 1) {
        const y = -1 + (2 * (yIndex + 0.5)) / resolution;
        for (let zIndex = 0; zIndex < resolution; zIndex += 1) {
          const z = -1 + (2 * (zIndex + 0.5)) / resolution;
          if (x * x + y * y + z * z > 1) continue;
          const candidate: [number, number, number] = [
            x * radii[0],
            y * radii[1],
            z * radii[2],
          ];
          if (!seen.has(candidate.join(":"))) candidates.push(candidate);
        }
      }
    }
    resolution += 1;
  }
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [candidates[index], candidates[other]] = [
      candidates[other],
      candidates[index],
    ];
  }
  return [...points, ...candidates].slice(0, count);
}

function makeNeuronGeometry(): THREE.BufferGeometry {
  const soma = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const parts: THREE.BufferGeometry[] = [soma];
  const directions: Array<[number, number, number]> = [
    [1, 0.35, 0.2],
    [-0.85, 0.5, -0.3],
    [0.2, 1, 0.15],
    [-0.15, -0.92, 0.3],
    [0.45, 0.2, 1],
    [-0.5, -0.25, -0.9],
    [0.92, -0.45, -0.4],
    [-0.9, 0.35, 0.6],
  ];
  const up = new THREE.Vector3(0, 1, 0);
  const quaternion = new THREE.Quaternion();
  const direction = new THREE.Vector3();
  for (const [x, y, z] of directions) {
    const indexedCone = new THREE.ConeGeometry(0.16, 1.4, 6);
    indexedCone.translate(0, 0.7, 0);
    direction.set(x, y, z).normalize();
    quaternion.setFromUnitVectors(up, direction);
    indexedCone.applyQuaternion(quaternion);
    indexedCone.translate(
      direction.x * 0.82,
      direction.y * 0.82,
      direction.z * 0.82,
    );
    const cone = indexedCone.toNonIndexed();
    indexedCone.dispose();
    parts.push(cone);
  }
  const merged = mergeGeometries(parts, false);
  if (merged) {
    for (const part of parts) part.dispose();
    return merged;
  }
  for (const part of parts.slice(1)) part.dispose();
  return soma;
}

function makeGlowTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) {
    const texture = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]),
      1,
      1,
    );
    texture.needsUpdate = true;
    return texture;
  }
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.45, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

async function fetchBrainModel(signal: AbortSignal): Promise<BrainModel> {
  const response = await fetch(BIG_BRAIN_MODEL_URL, { signal });
  if (!response.ok) {
    throw new Error(`model request failed (${response.status})`);
  }
  const model = (await response.json()) as Partial<BrainModel>;
  if (!Array.isArray(model.positions) || !Array.isArray(model.indices)) {
    throw new Error("model data is invalid");
  }
  return model as BrainModel;
}

export function BigBrainView3D({
  corpus,
  focusedIds = null,
  selectedDocumentId = null,
  onNodeHover,
  onDocumentSelect,
}: BigBrainView3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef<ReadonlySet<string> | null>(focusedIds);
  const selectedRef = useRef<string | null>(selectedDocumentId);
  const hoverCallbackRef = useRef(onNodeHover);
  const selectCallbackRef = useRef(onDocumentSelect);
  const invalidateRef = useRef<() => void>(() => {});
  const sceneData = useMemo(() => createBigBrainSceneData(corpus), [corpus]);
  const [loadState, setLoadState] = useState<
    { kind: "loading" | "ready" } | { kind: "error"; message: string }
  >({ kind: "loading" });

  useEffect(() => {
    focusedRef.current = focusedIds;
    invalidateRef.current();
  }, [focusedIds]);

  useEffect(() => {
    selectedRef.current = selectedDocumentId;
    invalidateRef.current();
  }, [selectedDocumentId]);

  useEffect(() => {
    hoverCallbackRef.current = onNodeHover;
  }, [onNodeHover]);

  useEffect(() => {
    selectCallbackRef.current = onDocumentSelect;
  }, [onDocumentSelect]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const abortController = new AbortController();
    const resources = new Set<{ dispose: () => void }>();
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let themeObserver: MutationObserver | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let animationFrame = 0;
    let disposed = false;
    let released = false;
    let removeSceneListeners = () => {};
    setLoadState({ kind: "loading" });

    const releaseResources = () => {
      if (released) return;
      released = true;
      invalidateRef.current = () => {};
      cancelAnimationFrame(animationFrame);
      if (resizeObserver) resizeObserver.disconnect();
      if (themeObserver) themeObserver.disconnect();
      removeSceneListeners();
      hoverCallbackRef.current?.(null);
      controls?.dispose();
      for (const resource of resources) resource.dispose();
      if (renderer) {
        renderer.renderLists.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      }
      if (canvas?.parentNode === mount) mount.removeChild(canvas);
    };

    const start = async () => {
      try {
        const model = await fetchBrainModel(abortController.signal);
        if (disposed) return;

        const width = mount.clientWidth || 800;
        const height = mount.clientHeight || 600;
        const activeRenderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        });
        renderer = activeRenderer;
        activeRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        activeRenderer.setSize(width, height);
        activeRenderer.outputColorSpace = THREE.SRGBColorSpace;
        activeRenderer.toneMapping = THREE.ACESFilmicToneMapping;
        activeRenderer.toneMappingExposure = 1.05;
        const canvasElement = activeRenderer.domElement;
        canvas = canvasElement;
        canvasElement.setAttribute(
          "aria-label",
          "Movable glass Big Brain model",
        );
        canvasElement.style.cursor = "grab";
        mount.appendChild(canvasElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(
          35,
          width / height,
          0.1,
          100,
        );
        camera.position.set(4.2, 0.3, 0);

        const roomEnvironment = new RoomEnvironment();
        const pmrem = new THREE.PMREMGenerator(activeRenderer);
        const environment = pmrem.fromScene(roomEnvironment, 0.04);
        scene.environment = environment.texture;
        resources.add(roomEnvironment);
        resources.add(pmrem);
        resources.add(environment);

        const key = new THREE.DirectionalLight(0xffffff, 1.1);
        key.position.set(3, 5, 4);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0xffffff, 0.6);
        rim.position.set(-4, 2, -3);
        scene.add(rim);
        const hemisphere = new THREE.HemisphereLight(0xffffff, 0xeeeeee, 0.4);
        scene.add(hemisphere);

        const outerGeometry = new THREE.BufferGeometry();
        outerGeometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(model.positions, 3),
        );
        outerGeometry.setIndex(model.indices);
        outerGeometry.computeVertexNormals();
        outerGeometry.computeBoundingBox();
        outerGeometry.computeBoundingSphere();
        const innerGeometry = outerGeometry.clone();
        innerGeometry.scale(0.93, 0.93, 0.93);
        resources.add(outerGeometry);
        resources.add(innerGeometry);

        const glassMaterial = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          metalness: 0,
          roughness: 0.1,
          transmission: 1,
          thickness: 0.35,
          ior: 1.4,
          attenuationColor: new THREE.Color("#eef0f4"),
          attenuationDistance: 1.6,
          clearcoat: 0.5,
          clearcoatRoughness: 0.1,
          sheen: 0.5,
          sheenColor: new THREE.Color("#f1d6e0"),
          sheenRoughness: 0.4,
          envMapIntensity: 1,
          side: THREE.FrontSide,
          transparent: true,
          opacity: 1,
        });
        const innerMaterial = glassMaterial.clone();
        innerMaterial.side = THREE.BackSide;
        resources.add(glassMaterial);
        resources.add(innerMaterial);

        const brain = new THREE.Group();
        brain.add(new THREE.Mesh(outerGeometry, glassMaterial));
        brain.add(new THREE.Mesh(innerGeometry, innerMaterial));
        brain.rotation.y = -0.3;
        scene.add(brain);

        const random = mulberry32(0x9e3779b1 ^ sceneData.nodes.length);
        const positions = createBigBrainInteriorPositions(
          model.interior ?? [],
          sceneData.nodes.length,
        ).map(([x, y, z]) => new THREE.Vector3(x, y, z).multiplyScalar(0.94));
        const indexById = new Map(
          sceneData.nodes.map((node, index) => [node.id, index]),
        );
        const primary = new THREE.Color();
        const background = new THREE.Color();
        const foreground = new THREE.Color();
        const mutedForeground = new THREE.Color();
        const border = new THREE.Color();

        const edgePairs: Array<[number, number]> = [];
        for (const edge of sceneData.edges) {
          const source = indexById.get(edge.source);
          const target = indexById.get(edge.target);
          if (source != null && target != null && source !== target) {
            edgePairs.push([source, target]);
          }
        }
        const degree = new Array<number>(sceneData.nodes.length).fill(0);
        for (const [source, target] of edgePairs) {
          degree[source] += 1;
          degree[target] += 1;
        }

        const neuronGeometry = makeNeuronGeometry();
        const nodeMaterial = new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        });
        resources.add(neuronGeometry);
        resources.add(nodeMaterial);
        const nodeMesh = new THREE.InstancedMesh(
          neuronGeometry,
          nodeMaterial,
          Math.max(sceneData.nodes.length, 1),
        );
        nodeMesh.count = sceneData.nodes.length;
        nodeMesh.renderOrder = 2;
        const sizes = sceneData.nodes.map(
          (_, index) => 0.006 + Math.min(degree[index], 12) * 0.0011,
        );
        const matrix = new THREE.Matrix4();
        const quaternion = new THREE.Quaternion();
        const euler = new THREE.Euler();
        const scale = new THREE.Vector3();
        for (let index = 0; index < sceneData.nodes.length; index += 1) {
          euler.set(
            random() * Math.PI * 2,
            random() * Math.PI * 2,
            random() * Math.PI * 2,
          );
          quaternion.setFromEuler(euler);
          scale.setScalar(sizes[index]);
          matrix.compose(positions[index], quaternion, scale);
          nodeMesh.setMatrixAt(index, matrix);
          nodeMesh.setColorAt(index, mutedForeground);
        }
        nodeMesh.instanceMatrix.needsUpdate = true;
        if (nodeMesh.instanceColor) {
          nodeMesh.instanceColor.needsUpdate = true;
        }
        brain.add(nodeMesh);

        const glowTexture = makeGlowTexture();
        resources.add(glowTexture);
        const haloPositions = new Float32Array(sceneData.nodes.length * 3);
        const haloColors = new Float32Array(sceneData.nodes.length * 3);
        for (let index = 0; index < sceneData.nodes.length; index += 1) {
          haloPositions[index * 3] = positions[index].x;
          haloPositions[index * 3 + 1] = positions[index].y;
          haloPositions[index * 3 + 2] = positions[index].z;
        }
        const haloGeometry = new THREE.BufferGeometry();
        haloGeometry.setAttribute(
          "position",
          new THREE.BufferAttribute(haloPositions, 3),
        );
        haloGeometry.setAttribute(
          "color",
          new THREE.BufferAttribute(haloColors, 3),
        );
        const haloMaterial = new THREE.PointsMaterial({
          map: glowTexture,
          vertexColors: true,
          transparent: true,
          size: 0.09,
          sizeAttenuation: true,
          depthTest: false,
          depthWrite: false,
          opacity: 0.9,
          blending: THREE.NormalBlending,
        });
        resources.add(haloGeometry);
        resources.add(haloMaterial);
        const halo = new THREE.Points(haloGeometry, haloMaterial);
        halo.renderOrder = 0;
        brain.add(halo);

        const segmentsPerEdge = 10;
        const control = new THREE.Vector3();
        const sample = new THREE.Vector3();
        const edgeSamples: THREE.Vector3[][] = edgePairs.map(
          ([source, target]) => {
            const sourcePosition = positions[source];
            const targetPosition = positions[target];
            control
              .copy(sourcePosition)
              .add(targetPosition)
              .multiplyScalar(0.5)
              .multiplyScalar(0.78);
            const samples: THREE.Vector3[] = [];
            for (let segment = 0; segment < segmentsPerEdge; segment += 1) {
              const t = segment / (segmentsPerEdge - 1);
              const inverse = 1 - t;
              sample
                .set(0, 0, 0)
                .addScaledVector(sourcePosition, inverse * inverse)
                .addScaledVector(control, 2 * inverse * t)
                .addScaledVector(targetPosition, t * t);
              samples.push(sample.clone());
            }
            return samples;
          },
        );
        const segmentCount = edgePairs.length * (segmentsPerEdge - 1);
        const edgePositions = new Float32Array(segmentCount * 6);
        const edgeColors = new Float32Array(segmentCount * 6);
        let segmentIndex = 0;
        for (const samples of edgeSamples) {
          for (let segment = 0; segment < segmentsPerEdge - 1; segment += 1) {
            const start = samples[segment];
            const end = samples[segment + 1];
            const offset = segmentIndex * 6;
            edgePositions.set(
              [start.x, start.y, start.z, end.x, end.y, end.z],
              offset,
            );
            edgeColors.set(
              [border.r, border.g, border.b, border.r, border.g, border.b],
              offset,
            );
            segmentIndex += 1;
          }
        }
        const edgeGeometry = new THREE.BufferGeometry();
        edgeGeometry.setAttribute(
          "position",
          new THREE.BufferAttribute(edgePositions, 3),
        );
        edgeGeometry.setAttribute(
          "color",
          new THREE.BufferAttribute(edgeColors, 3),
        );
        const edgeMaterial = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        });
        resources.add(edgeGeometry);
        resources.add(edgeMaterial);
        const edgeMesh = new THREE.LineSegments(edgeGeometry, edgeMaterial);
        edgeMesh.renderOrder = 1;
        brain.add(edgeMesh);

        const pointer = new THREE.Vector2(-2, -2);
        const projected = new THREE.Vector3();
        let hovered: number | null = null;
        const pickNode = () => {
          brain.updateWorldMatrix(true, false);
          let best: number | null = null;
          let bestDistance = 0.0016;
          for (let index = 0; index < positions.length; index += 1) {
            projected
              .copy(positions[index])
              .applyMatrix4(brain.matrixWorld)
              .project(camera);
            if (projected.z > 1 || projected.z < -1) continue;
            const x = projected.x - pointer.x;
            const y = projected.y - pointer.y;
            const distance = x * x + y * y;
            if (distance < bestDistance) {
              bestDistance = distance;
              best = index;
            }
          }
          return best;
        };
        const updatePointer = (event: PointerEvent) => {
          const bounds = canvasElement.getBoundingClientRect();
          pointer.x =
            ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1;
          pointer.y =
            -((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * 2 +
            1;
          return bounds;
        };
        const onPointerMove = (event: PointerEvent) => {
          const bounds = updatePointer(event);
          const previous = hovered;
          hovered = pickNode();
          if (previous !== hovered) {
            hoverCallbackRef.current?.(
              hovered == null ? null : sceneData.nodes[hovered].id,
            );
            requestRender();
          }
          const tooltip = tooltipRef.current;
          if (tooltip) {
            if (hovered == null) {
              tooltip.style.opacity = "0";
            } else {
              tooltip.textContent = sceneData.nodes[hovered].title;
              tooltip.style.left = `${event.clientX - bounds.left + 12}px`;
              tooltip.style.top = `${event.clientY - bounds.top + 12}px`;
              tooltip.style.opacity = "1";
            }
          }
          const canSelect =
            hovered != null && sceneData.nodes[hovered].selectable;
          canvasElement.style.cursor = canSelect ? "pointer" : "grab";
        };
        const onPointerLeave = () => {
          hovered = null;
          hoverCallbackRef.current?.(null);
          if (tooltipRef.current) tooltipRef.current.style.opacity = "0";
          canvasElement.style.cursor = "grab";
          requestRender();
        };
        let downAt: { x: number; y: number; time: number } | null = null;
        const onPointerDown = (event: PointerEvent) => {
          downAt = {
            x: event.clientX,
            y: event.clientY,
            time: performance.now(),
          };
        };
        const onPointerUp = (event: PointerEvent) => {
          if (!downAt) return;
          const moved = Math.hypot(
            event.clientX - downAt.x,
            event.clientY - downAt.y,
          );
          const elapsed = performance.now() - downAt.time;
          downAt = null;
          if (moved > 5 || elapsed > 400) return;
          updatePointer(event);
          const hit = pickNode();
          const node = hit == null ? null : sceneData.nodes[hit];
          if (node?.selectable) {
            selectedRef.current = node.id;
            requestRender();
            selectCallbackRef.current?.(node.id);
          }
        };

        const active = new Float32Array(sceneData.nodes.length);
        const nodeColor = new THREE.Color();
        const paintedColors = sceneData.nodes.map(() => new THREE.Color());
        const gradientStart = new THREE.Color();
        const gradientEnd = new THREE.Color();
        const segmentStart = new THREE.Color();
        const segmentEnd = new THREE.Color();
        const paint = () => {
          const hoveredId =
            hovered == null ? null : (sceneData.nodes[hovered]?.id ?? null);
          const activeIds = resolveBigBrainActivity(
            sceneData,
            focusedRef.current,
            hoveredId,
            selectedRef.current,
          );
          const primaryId =
            hoveredId ??
            (selectedRef.current && activeIds.has(selectedRef.current)
              ? selectedRef.current
              : null);
          active.fill(0);
          for (let index = 0; index < sceneData.nodes.length; index += 1) {
            if (activeIds.has(sceneData.nodes[index].id)) {
              active[index] =
                sceneData.nodes[index].id === primaryId ? 1 : 0.78;
            }
          }

          for (let index = 0; index < sceneData.nodes.length; index += 1) {
            if (active[index] === 1) {
              nodeColor.copy(primary);
            } else if (active[index] > 0) {
              nodeColor.copy(foreground).lerp(primary, 0.55);
            } else {
              nodeColor.copy(mutedForeground).multiplyScalar(0.62);
            }
            paintedColors[index].copy(nodeColor);
            nodeMesh.setColorAt(index, nodeColor);
            const strength = 0.16 + 0.84 * active[index];
            haloColors[index * 3] = nodeColor.r * strength;
            haloColors[index * 3 + 1] = nodeColor.g * strength;
            haloColors[index * 3 + 2] = nodeColor.b * strength;
          }
          if (nodeMesh.instanceColor) {
            nodeMesh.instanceColor.needsUpdate = true;
          }
          haloGeometry.attributes.color.needsUpdate = true;

          let vertexIndex = 0;
          let peak = 0;
          for (
            let edgeIndex = 0;
            edgeIndex < edgePairs.length;
            edgeIndex += 1
          ) {
            const [source, target] = edgePairs[edgeIndex];
            const edgeActivity =
              active[source] > 0 && active[target] > 0
                ? Math.min(active[source], active[target])
                : 0;
            peak = Math.max(peak, edgeActivity);
            for (let segment = 0; segment < segmentsPerEdge - 1; segment += 1) {
              const start = segment / (segmentsPerEdge - 1);
              const end = (segment + 1) / (segmentsPerEdge - 1);
              gradientStart
                .copy(paintedColors[source])
                .lerp(paintedColors[target], start);
              segmentStart
                .copy(border)
                .lerp(gradientStart, 0.25 + edgeActivity * 0.75);
              gradientEnd
                .copy(paintedColors[source])
                .lerp(paintedColors[target], end);
              segmentEnd
                .copy(border)
                .lerp(gradientEnd, 0.25 + edgeActivity * 0.75);
              const offset = vertexIndex * 6;
              edgeColors.set(
                [
                  segmentStart.r,
                  segmentStart.g,
                  segmentStart.b,
                  segmentEnd.r,
                  segmentEnd.g,
                  segmentEnd.b,
                ],
                offset,
              );
              vertexIndex += 1;
            }
          }
          edgeGeometry.attributes.color.needsUpdate = true;
          edgeMaterial.opacity = 0.42 + peak * 0.48;
        };

        const activeControls = new OrbitControls(camera, canvasElement);
        controls = activeControls;
        activeControls.enableDamping = true;
        activeControls.dampingFactor = 0.08;
        activeControls.enablePan = false;
        activeControls.enableZoom = true;
        activeControls.minDistance = 2.2;
        activeControls.maxDistance = 8;
        activeControls.target.set(0, 0, 0);
        activeControls.autoRotate = false;
        activeControls.minPolarAngle = 0.2;
        activeControls.maxPolarAngle = Math.PI - 0.2;

        let renderScheduled = false;
        const renderFrame = () => {
          renderScheduled = false;
          if (disposed || released) return;
          const controlsChanged = activeControls.update();
          paint();
          activeRenderer.render(scene, camera);
          if (controlsChanged) requestRender();
        };
        const requestRender = () => {
          if (disposed || released || renderScheduled) return;
          renderScheduled = true;
          animationFrame = requestAnimationFrame(renderFrame);
        };

        const applyTheme = () => {
          const theme = readBigBrainThemeColors(
            window.getComputedStyle(document.documentElement),
          );
          background.setStyle(theme.background);
          foreground.setStyle(theme.foreground);
          primary.setStyle(theme.primary);
          mutedForeground.setStyle(theme.mutedForeground);
          border.setStyle(theme.border);
          glassMaterial.color.copy(background).lerp(foreground, 0.18);
          glassMaterial.attenuationColor.copy(primary);
          glassMaterial.sheenColor.copy(primary).lerp(foreground, 0.45);
          innerMaterial.color.copy(glassMaterial.color);
          innerMaterial.attenuationColor.copy(primary);
          innerMaterial.sheenColor.copy(glassMaterial.sheenColor);
          key.color.copy(foreground);
          rim.color.copy(primary);
          hemisphere.color.copy(foreground);
          hemisphere.groundColor.copy(background).lerp(primary, 0.24);
          requestRender();
        };

        canvasElement.addEventListener("pointermove", onPointerMove);
        canvasElement.addEventListener("pointerleave", onPointerLeave);
        canvasElement.addEventListener("pointerdown", onPointerDown);
        canvasElement.addEventListener("pointerup", onPointerUp);
        activeControls.addEventListener("change", requestRender);
        themeObserver = new MutationObserver(applyTheme);
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class", "style", "data-buzz-theme"],
        });
        removeSceneListeners = () => {
          canvasElement.removeEventListener("pointermove", onPointerMove);
          canvasElement.removeEventListener("pointerleave", onPointerLeave);
          canvasElement.removeEventListener("pointerdown", onPointerDown);
          canvasElement.removeEventListener("pointerup", onPointerUp);
          activeControls.removeEventListener("change", requestRender);
        };

        const resize = () => {
          const nextWidth = mount.clientWidth || 800;
          const nextHeight = mount.clientHeight || 600;
          camera.aspect = nextWidth / nextHeight;
          camera.updateProjectionMatrix();
          activeRenderer.setSize(nextWidth, nextHeight);
          requestRender();
        };
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(mount);
        invalidateRef.current = requestRender;
        applyTheme();
        setLoadState({ kind: "ready" });
      } catch (error) {
        if (disposed || abortController.signal.aborted) return;
        releaseResources();
        setLoadState({
          kind: "error",
          message: error instanceof Error ? error.message : "unknown error",
        });
      }
    };

    void start();
    return () => {
      disposed = true;
      abortController.abort();
      releaseResources();
    };
  }, [sceneData]);

  return (
    <div
      role="application"
      aria-label="Interactive 3D Big Brain"
      className="relative h-full min-h-0 overflow-hidden bg-background"
    >
      <div
        ref={mountRef}
        data-big-brain-webgl-mount="true"
        className="absolute inset-0 [&>canvas]:block"
      />
      <fieldset className="contents">
        <legend className="sr-only">Big Brain documents</legend>
        {sceneData.nodes
          .filter((node) => node.selectable)
          .map((node) => (
            <button
              key={node.id}
              type="button"
              aria-label={`Open ${node.title}`}
              data-selected={node.id === selectedDocumentId}
              className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-20 focus:rounded-md focus:border focus:border-border focus:bg-popover focus:px-3 focus:py-2 focus:text-sm focus:text-popover-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
              onMouseEnter={() => onNodeHover?.(node.id)}
              onMouseLeave={() => onNodeHover?.(null)}
              onClick={() => onDocumentSelect?.(node.id)}
            >
              Open {node.title}
            </button>
          ))}
      </fieldset>
      {loadState.kind === "loading" ? (
        <div
          role="status"
          className="absolute inset-0 grid place-items-center text-sm text-muted-foreground"
        >
          Loading 3D brain…
        </div>
      ) : null}
      {loadState.kind === "error" ? (
        <div
          role="alert"
          className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-destructive"
        >
          3D brain unavailable: {loadState.message}
        </div>
      ) : null}
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute z-10 max-w-60 overflow-hidden text-ellipsis whitespace-nowrap rounded-md border border-border bg-popover/95 px-2 py-1 text-xs text-popover-foreground opacity-0 shadow-md transition-opacity"
      />
      <div className="pointer-events-none absolute bottom-3 left-4 text-2xs tracking-wide text-muted-foreground">
        BRAIN · drag to rotate · scroll to zoom · hover a neuron
      </div>
    </div>
  );
}
