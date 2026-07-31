import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import type { NodeKind } from "@/features/brain/engine";
import type { BrainGraph } from "@/features/brain/lib/buildBrainGraph";

const BRAIN_MODEL_URL = "/brain-model.json";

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
    nodes: data.graph.nodes.map((node) => ({
      id: node.id,
      title: node.title,
      color: KIND_COLOR[node.kind],
      weight: weightById.get(node.id) ?? 1,
    })),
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

function shuffledInteriorPoints(model: BrainModel, count: number) {
  const points = (model.interior ?? []).map(
    ([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z),
  );
  const random = mulberry32(0x9e3779b1 ^ count);
  for (let index = points.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [points[index], points[other]] = [points[other], points[index]];
  }
  return points;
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
  const sceneData = useMemo(() => createBrainSceneData(data), [data]);
  const [loadState, setLoadState] = useState<
    { kind: "loading" | "ready" } | { kind: "error"; message: string }
  >({ kind: "loading" });

  useEffect(() => {
    selectedRef.current = selectedNodeId ?? null;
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
    let removePointerListeners = () => {};
    setLoadState({ kind: "loading" });

    const cleanup = () => {
      disposed = true;
      abortController.abort();
      cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
      removePointerListeners();
      if (controls) controls.dispose();
      for (const resource of resources) resource.dispose();
      if (renderer) renderer.dispose();
      if (canvas?.parentNode === mount) mount.removeChild(canvas);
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

        const interior = shuffledInteriorPoints(model, sceneData.nodes.length);
        const positions = sceneData.nodes.map((_, index) =>
          (
            interior[index % Math.max(interior.length, 1)] ??
            new THREE.Vector3()
          )
            .clone()
            .multiplyScalar(0.92),
        );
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
        sceneData.nodes.forEach((node, index) => {
          const scale = 0.018 + Math.min(node.weight, 20) * 0.0015;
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

        const pick = (event: PointerEvent) => {
          setPointerFromEvent(pointer, canvasElement, event);
          raycaster.setFromCamera(pointer, camera);
          return raycaster.intersectObject(nodeMesh)[0]?.instanceId ?? null;
        };
        const onPointerMove = (event: PointerEvent) => {
          hovered = pick(event);
          canvasElement.style.cursor = hovered == null ? "grab" : "pointer";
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
          if (picked != null) selectRef.current(sceneData.nodes[picked].id);
        };
        canvasElement.addEventListener("pointermove", onPointerMove);
        canvasElement.addEventListener("pointerleave", onPointerLeave);
        canvasElement.addEventListener("pointerdown", onPointerDown);
        canvasElement.addEventListener("pointerup", onPointerUp);
        removePointerListeners = () => {
          canvasElement.removeEventListener("pointermove", onPointerMove);
          canvasElement.removeEventListener("pointerleave", onPointerLeave);
          canvasElement.removeEventListener("pointerdown", onPointerDown);
          canvasElement.removeEventListener("pointerup", onPointerUp);
        };

        const resize = () => {
          const nextWidth = mount.clientWidth || 800;
          const nextHeight = mount.clientHeight || 600;
          camera.aspect = nextWidth / nextHeight;
          camera.updateProjectionMatrix();
          renderer?.setSize(nextWidth, nextHeight);
        };
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(mount);

        const render = () => {
          paintNodes();
          controls?.update();
          renderer?.render(scene, camera);
          animationFrame = requestAnimationFrame(render);
        };
        animationFrame = requestAnimationFrame(render);
        setLoadState({ kind: "ready" });
      } catch (error) {
        if (disposed || abortController.signal.aborted) return;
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
