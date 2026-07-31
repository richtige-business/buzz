import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import type { NodeKind } from "@/features/brain/engine";
import type { BrainGraph } from "@/features/brain/lib/buildBrainGraph";

export {
  BigBrainView3D,
  type BigBrainView3DProps,
} from "../port/BigBrainView3D.tsx";

const BRAIN_MODEL_URL = "/brain-model.json";
const HUB_COLOR = "#94a3b8";

const KIND_COLOR: Record<NodeKind, string> = {
  brand: "#d946ef",
  agent: "#06b6d4",
  knowledge: "#6366f1",
  memory: "#10b981",
  connector: "#f59e0b",
  capability: "#f43f5e",
};

interface BrainModel {
  positions: number[];
  indices: number[];
  interior?: number[][];
}

interface BrainSceneNode {
  id: string;
  title: string;
  color: string;
  weight: number;
  selectable: boolean;
}

interface BrainSceneData {
  nodes: BrainSceneNode[];
  edges: Array<{ source: string; target: string }>;
}

export function createBrainSceneData(data: BrainGraph): BrainSceneData {
  const weightById = new Map(
    data.layout.placed.map((placed) => [placed.id, placed.r]),
  );

  return {
    nodes: [
      ...data.graph.nodes.map((node) => ({
        id: node.id,
        title: node.title,
        color: KIND_COLOR[node.kind],
        weight: weightById.get(node.id) ?? 1,
        selectable: true,
      })),
      ...data.graph.hubs.map((hub) => ({
        id: hub.id,
        title: `${hub.facetType}: ${hub.value}`,
        color: HUB_COLOR,
        weight: weightById.get(hub.id) ?? 1,
        selectable: false,
      })),
    ],
    edges: data.graph.edges.map((edge) => ({
      source: edge.a,
      target: edge.b,
    })),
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

async function fetchBrainModel(signal: AbortSignal): Promise<BrainModel> {
  const response = await fetch(BRAIN_MODEL_URL, { signal });
  if (!response.ok) {
    throw new Error(`model request failed (${response.status})`);
  }

  const model = (await response.json()) as Partial<BrainModel>;
  if (!Array.isArray(model.positions) || !Array.isArray(model.indices)) {
    throw new Error("model data is invalid");
  }
  return model as BrainModel;
}

export function createBrainInteriorPositions(
  interior: number[][],
  count: number,
): Array<[number, number, number]> {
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

  const maxima = points.reduce(
    (current, point) => [
      Math.max(current[0], Math.abs(point[0])),
      Math.max(current[1], Math.abs(point[1])),
      Math.max(current[2], Math.abs(point[2])),
    ],
    [0, 0, 0],
  );
  const radii = [
    Math.max(0.82, maxima[0] * 0.8),
    Math.max(0.68, maxima[1] * 0.8),
    Math.max(1, maxima[2] * 0.8),
  ];
  let resolution = Math.max(3, Math.ceil(Math.cbrt(count * 2.4)));
  let candidates: Array<[number, number, number]> = [];
  while (candidates.length < count) {
    candidates = [];
    for (let xIndex = 0; xIndex < resolution; xIndex += 1) {
      const x = -1 + (2 * (xIndex + 0.5)) / resolution;
      for (let yIndex = 0; yIndex < resolution; yIndex += 1) {
        const y = -1 + (2 * (yIndex + 0.5)) / resolution;
        for (let zIndex = 0; zIndex < resolution; zIndex += 1) {
          const z = -1 + (2 * (zIndex + 0.5)) / resolution;
          if (x * x + y * y + z * z > 1) continue;
          candidates.push([x * radii[0], y * radii[1], z * radii[2]]);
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
  return candidates.slice(0, count);
}

function setPointerFromEvent(
  pointer: THREE.Vector2,
  canvas: HTMLCanvasElement,
  event: PointerEvent,
) {
  const bounds = canvas.getBoundingClientRect();
  pointer.set(
    ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1,
    -((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * 2 + 1,
  );
}

export function BrainGraph3D({
  data,
  selectedNodeId,
  onNodeSelect,
}: {
  data: BrainGraph;
  selectedNodeId?: string | null;
  onNodeSelect: (nodeId: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(selectedNodeId ?? null);
  const selectRef = useRef(onNodeSelect);
  const invalidateRef = useRef<() => void>(() => {});
  const sceneData = useMemo(() => createBrainSceneData(data), [data]);
  const [loadState, setLoadState] = useState<
    { kind: "loading" | "ready" } | { kind: "error"; message: string }
  >({ kind: "loading" });

  useEffect(() => {
    selectedRef.current = selectedNodeId ?? null;
    invalidateRef.current();
  }, [selectedNodeId]);

  useEffect(() => {
    selectRef.current = onNodeSelect;
  }, [onNodeSelect]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const abortController = new AbortController();
    const resources = new Set<{ dispose: () => void }>();
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;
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
      resizeObserver?.disconnect();
      removeSceneListeners();
      if (controls) controls.dispose();
      for (const resource of resources) resource.dispose();
      if (renderer) renderer.dispose();
      if (canvas?.parentNode === mount) mount.removeChild(canvas);
    };

    const cleanup = () => {
      disposed = true;
      abortController.abort();
      releaseResources();
    };

    const start = async () => {
      try {
        const model = await fetchBrainModel(abortController.signal);
        if (disposed) return;

        const width = mount.clientWidth || 800;
        const height = mount.clientHeight || 600;
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        const canvasElement = renderer.domElement;
        canvas = canvasElement;
        canvasElement.setAttribute("aria-label", "Movable glass brain model");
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
        const pmrem = new THREE.PMREMGenerator(renderer);
        const environment = pmrem.fromScene(roomEnvironment, 0.04);
        scene.environment = environment.texture;
        resources.add(roomEnvironment);
        resources.add(pmrem);
        resources.add(environment);

        const key = new THREE.DirectionalLight(0xffffff, 1.2);
        key.position.set(3, 5, 4);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0xd946ef, 1.05);
        rim.position.set(-4, 1, -3);
        scene.add(rim);
        scene.add(new THREE.HemisphereLight(0xe9f4ff, 0x312e81, 0.65));

        const outerGeometry = new THREE.BufferGeometry();
        outerGeometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(model.positions, 3),
        );
        outerGeometry.setIndex(model.indices);
        outerGeometry.computeVertexNormals();
        const innerGeometry = outerGeometry.clone();
        innerGeometry.scale(0.94, 0.94, 0.94);
        resources.add(outerGeometry);
        resources.add(innerGeometry);

        const glassMaterial = new THREE.MeshPhysicalMaterial({
          color: 0xeaf4ff,
          roughness: 0.08,
          transmission: 1,
          thickness: 0.36,
          ior: 1.42,
          attenuationColor: new THREE.Color(0xd946ef),
          attenuationDistance: 2.4,
          clearcoat: 0.7,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.1,
          transparent: true,
        });
        const innerMaterial = glassMaterial.clone();
        innerMaterial.side = THREE.BackSide;
        resources.add(glassMaterial);
        resources.add(innerMaterial);

        const brain = new THREE.Group();
        brain.rotation.y = -0.3;
        brain.add(new THREE.Mesh(outerGeometry, glassMaterial));
        brain.add(new THREE.Mesh(innerGeometry, innerMaterial));
        scene.add(brain);

        const positions = createBrainInteriorPositions(
          model.interior ?? [],
          sceneData.nodes.length,
        ).map(([x, y, z]) => new THREE.Vector3(x, y, z));
        const nodeById = new Map(
          sceneData.nodes.map((node, index) => [node.id, index]),
        );
        const palette = sceneData.nodes.map(
          (node) => new THREE.Color(node.color),
        );

        const nodeGeometry = new THREE.IcosahedronGeometry(1, 1);
        const nodeMaterial = new THREE.MeshBasicMaterial({
          depthTest: false,
          toneMapped: false,
          transparent: true,
          opacity: 0.95,
          vertexColors: true,
        });
        resources.add(nodeGeometry);
        resources.add(nodeMaterial);
        const nodeMesh = new THREE.InstancedMesh(
          nodeGeometry,
          nodeMaterial,
          Math.max(sceneData.nodes.length, 1),
        );
        nodeMesh.count = sceneData.nodes.length;
        nodeMesh.renderOrder = 3;
        const matrix = new THREE.Matrix4();
        const densityScale = Math.min(
          1,
          Math.cbrt(
            Math.max(model.interior?.length ?? 550, 1) /
              Math.max(sceneData.nodes.length, 1),
          ),
        );
        sceneData.nodes.forEach((node, index) => {
          const scale =
            (0.018 + Math.min(node.weight, 20) * 0.0015) * densityScale;
          matrix.makeScale(scale, scale, scale);
          matrix.setPosition(positions[index]);
          nodeMesh.setMatrixAt(index, matrix);
          nodeMesh.setColorAt(index, palette[index]);
        });
        brain.add(nodeMesh);

        const edgePositions: number[] = [];
        for (const edge of sceneData.edges) {
          const source = nodeById.get(edge.source);
          const target = nodeById.get(edge.target);
          if (source == null || target == null || source === target) continue;
          edgePositions.push(
            ...positions[source].toArray(),
            ...positions[target].toArray(),
          );
        }
        const edgeGeometry = new THREE.BufferGeometry();
        edgeGeometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(edgePositions, 3),
        );
        const edgeMaterial = new THREE.LineBasicMaterial({
          color: 0xa5b4fc,
          depthTest: false,
          transparent: true,
          opacity: 0.42,
        });
        resources.add(edgeGeometry);
        resources.add(edgeMaterial);
        const edgeMesh = new THREE.LineSegments(edgeGeometry, edgeMaterial);
        edgeMesh.renderOrder = 2;
        brain.add(edgeMesh);

        controls = new OrbitControls(camera, canvasElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.enablePan = false;
        controls.enableZoom = true;
        controls.minDistance = 2.2;
        controls.maxDistance = 8;
        controls.minPolarAngle = 0.2;
        controls.maxPolarAngle = Math.PI - 0.2;

        const pointer = new THREE.Vector2(-2, -2);
        const raycaster = new THREE.Raycaster();
        let hovered: number | null = null;
        let pointerDown: { x: number; y: number } | null = null;
        const displayColor = new THREE.Color();
        const activeWhite = new THREE.Color(0xffffff);
        let renderScheduled = false;

        const paintNodes = () => {
          sceneData.nodes.forEach((node, index) => {
            const active = index === hovered || node.id === selectedRef.current;
            displayColor.copy(palette[index]);
            if (active) displayColor.lerp(activeWhite, 0.42);
            else displayColor.multiplyScalar(0.72);
            nodeMesh.setColorAt(index, displayColor);
          });
          if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;
        };

        const renderFrame = () => {
          renderScheduled = false;
          if (disposed || released) return;
          const controlsChanged = controls?.update() ?? false;
          paintNodes();
          renderer?.render(scene, camera);
          if (controlsChanged) requestRender();
        };
        const requestRender = () => {
          if (disposed || released || renderScheduled) return;
          renderScheduled = true;
          animationFrame = requestAnimationFrame(renderFrame);
        };

        const pick = (event: PointerEvent) => {
          setPointerFromEvent(pointer, canvasElement, event);
          raycaster.setFromCamera(pointer, camera);
          return raycaster.intersectObject(nodeMesh)[0]?.instanceId ?? null;
        };
        const onPointerMove = (event: PointerEvent) => {
          const nextHovered = pick(event);
          if (nextHovered !== hovered) {
            hovered = nextHovered;
            requestRender();
          }
          const canSelect =
            hovered != null && sceneData.nodes[hovered].selectable;
          canvasElement.style.cursor = canSelect ? "pointer" : "grab";
          const tooltip = tooltipRef.current;
          if (!tooltip) return;
          if (hovered == null) {
            tooltip.style.opacity = "0";
            return;
          }
          const bounds = canvasElement.getBoundingClientRect();
          tooltip.textContent = sceneData.nodes[hovered].title;
          tooltip.style.left = `${event.clientX - bounds.left + 12}px`;
          tooltip.style.top = `${event.clientY - bounds.top + 12}px`;
          tooltip.style.opacity = "1";
        };
        const onPointerLeave = () => {
          if (hovered != null) requestRender();
          hovered = null;
          canvasElement.style.cursor = "grab";
          if (tooltipRef.current) tooltipRef.current.style.opacity = "0";
        };
        const onPointerDown = (event: PointerEvent) => {
          pointerDown = { x: event.clientX, y: event.clientY };
        };
        const onPointerUp = (event: PointerEvent) => {
          if (!pointerDown) return;
          const moved = Math.hypot(
            event.clientX - pointerDown.x,
            event.clientY - pointerDown.y,
          );
          pointerDown = null;
          if (moved > 5) return;
          const picked = pick(event);
          const node = picked == null ? null : sceneData.nodes[picked];
          if (node?.selectable) selectRef.current(node.id);
        };
        canvasElement.addEventListener("pointermove", onPointerMove);
        canvasElement.addEventListener("pointerleave", onPointerLeave);
        canvasElement.addEventListener("pointerdown", onPointerDown);
        canvasElement.addEventListener("pointerup", onPointerUp);
        controls.addEventListener("change", requestRender);
        removeSceneListeners = () => {
          canvasElement.removeEventListener("pointermove", onPointerMove);
          canvasElement.removeEventListener("pointerleave", onPointerLeave);
          canvasElement.removeEventListener("pointerdown", onPointerDown);
          canvasElement.removeEventListener("pointerup", onPointerUp);
          controls?.removeEventListener("change", requestRender);
        };

        const resize = () => {
          const nextWidth = mount.clientWidth || 800;
          const nextHeight = mount.clientHeight || 600;
          camera.aspect = nextWidth / nextHeight;
          camera.updateProjectionMatrix();
          renderer?.setSize(nextWidth, nextHeight);
          requestRender();
        };
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(mount);

        invalidateRef.current = requestRender;
        requestRender();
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
    return cleanup;
  }, [sceneData]);

  return (
    <div
      role="application"
      aria-label="Interactive 3D Cortex brain"
      className="relative h-full min-h-0 overflow-hidden bg-background"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,hsl(var(--primary)/0.16),transparent_68%)]" />
      <div
        ref={mountRef}
        data-brain-webgl-mount="true"
        className="absolute inset-0 [&>canvas]:block"
      />
      <fieldset className="contents">
        <legend className="sr-only">Cortex brain nodes</legend>
        {sceneData.nodes
          .filter((node) => node.selectable)
          .map((node) => (
            <button
              key={node.id}
              type="button"
              aria-label={`Open ${node.title}`}
              data-selected={node.id === selectedNodeId}
              className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-20 focus:rounded-md focus:border focus:border-border focus:bg-popover focus:px-3 focus:py-2 focus:text-sm focus:text-popover-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
              onClick={() => onNodeSelect(node.id)}
            >
              Open {node.title}
            </button>
          ))}
      </fieldset>
      {loadState.kind === "loading" && (
        <div
          role="status"
          className="absolute inset-0 grid place-items-center text-sm text-muted-foreground"
        >
          Loading 3D brain…
        </div>
      )}
      {loadState.kind === "error" && (
        <div
          role="alert"
          className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-destructive"
        >
          3D brain unavailable: {loadState.message}
        </div>
      )}
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute z-10 max-w-60 overflow-hidden text-ellipsis whitespace-nowrap rounded-md border border-border bg-popover/95 px-2 py-1 text-xs text-popover-foreground opacity-0 shadow-md transition-opacity"
      />
      <div className="pointer-events-none absolute bottom-3 left-4 text-2xs tracking-wide text-muted-foreground">
        BRAIN · drag to rotate · scroll to zoom · select a neuron
      </div>
    </div>
  );
}
