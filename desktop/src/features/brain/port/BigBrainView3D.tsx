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
): ReadonlySet<string> {
  const knownIds = new Set(scene.nodes.map((node) => node.id));
  if (hoveredId && knownIds.has(hoveredId)) {
    const active = new Set([hoveredId]);
    for (const edge of scene.edges) {
      if (edge.source === hoveredId && knownIds.has(edge.target)) {
        active.add(edge.target);
      }
      if (edge.target === hoveredId && knownIds.has(edge.source)) {
        active.add(edge.source);
      }
    }
    return active;
  }
  if (!focusedIds?.size) return new Set<string>();
  return new Set([...focusedIds].filter((id) => knownIds.has(id)));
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
  const hoverCallbackRef = useRef(onNodeHover);
  const selectCallbackRef = useRef(onDocumentSelect);
  const sceneData = useMemo(() => createBigBrainSceneData(corpus), [corpus]);
  const [loadState, setLoadState] = useState<
    { kind: "loading" | "ready" } | { kind: "error"; message: string }
  >({ kind: "loading" });

  useEffect(() => {
    focusedRef.current = focusedIds;
  }, [focusedIds]);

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
    let disposed = false;
    let cleanupScene: (() => void) | null = null;
    setLoadState({ kind: "loading" });

    const start = async () => {
      try {
        const model = await fetchBrainModel(abortController.signal);
        if (disposed) return;

        const width = mount.clientWidth || 800;
        const height = mount.clientHeight || 600;
        const renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        const canvas = renderer.domElement;
        canvas.setAttribute("aria-label", "Movable glass Big Brain model");
        canvas.style.cursor = "grab";
        mount.appendChild(canvas);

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

        const key = new THREE.DirectionalLight(0xffffff, 1.1);
        key.position.set(3, 5, 4);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0xffffff, 0.6);
        rim.position.set(-4, 2, -3);
        scene.add(rim);
        scene.add(new THREE.HemisphereLight(0xffffff, 0xeeeeee, 0.4));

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

        const brain = new THREE.Group();
        brain.add(new THREE.Mesh(outerGeometry, glassMaterial));
        brain.add(new THREE.Mesh(innerGeometry, innerMaterial));
        brain.rotation.y = -0.3;
        scene.add(brain);

        const pool = (model.interior ?? []).map(
          ([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z),
        );
        const random = mulberry32(0x9e3779b1 ^ sceneData.nodes.length);
        for (let index = pool.length - 1; index > 0; index -= 1) {
          const other = Math.floor(random() * (index + 1));
          [pool[index], pool[other]] = [pool[other], pool[index]];
        }
        const positions = sceneData.nodes.map((_, index) =>
          pool.length
            ? pool[index % pool.length].clone().multiplyScalar(0.94)
            : new THREE.Vector3(),
        );
        const indexById = new Map(
          sceneData.nodes.map((node, index) => [node.id, index]),
        );
        const palette = sceneData.nodes.map(
          (node) => new THREE.Color(node.color),
        );
        const dimNode = new THREE.Color("#3a3a3a");
        const dimEdge = new THREE.Color("#dfe3ea");
        const white = new THREE.Color("#ffffff");

        const edgePairs: Array<[number, number]> = [];
        for (const edge of sceneData.edges) {
          const source = indexById.get(edge.source);
          const target = indexById.get(edge.target);
          if (source != null && target != null && source !== target) {
            edgePairs.push([source, target]);
          }
        }
        const neighbors = sceneData.nodes.map(() => new Set<number>());
        const degree = new Array<number>(sceneData.nodes.length).fill(0);
        for (const [source, target] of edgePairs) {
          neighbors[source].add(target);
          neighbors[target].add(source);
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
          nodeMesh.setColorAt(index, dimNode);
        }
        nodeMesh.instanceMatrix.needsUpdate = true;
        if (nodeMesh.instanceColor) {
          nodeMesh.instanceColor.needsUpdate = true;
        }
        brain.add(nodeMesh);

        const glowTexture = makeGlowTexture();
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
              [
                dimEdge.r,
                dimEdge.g,
                dimEdge.b,
                dimEdge.r,
                dimEdge.g,
                dimEdge.b,
              ],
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
          const bounds = canvas.getBoundingClientRect();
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
          canvas.style.cursor = hovered == null ? "grab" : "pointer";
        };
        const onPointerLeave = () => {
          hovered = null;
          hoverCallbackRef.current?.(null);
          if (tooltipRef.current) tooltipRef.current.style.opacity = "0";
          canvas.style.cursor = "grab";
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
          if (node?.selectable) selectCallbackRef.current?.(node.id);
        };
        canvas.addEventListener("pointermove", onPointerMove);
        canvas.addEventListener("pointerleave", onPointerLeave);
        canvas.addEventListener("pointerdown", onPointerDown);
        canvas.addEventListener("pointerup", onPointerUp);

        const active = new Float32Array(sceneData.nodes.length);
        const nodeColor = new THREE.Color();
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
          );
          active.fill(0);
          for (let index = 0; index < sceneData.nodes.length; index += 1) {
            if (activeIds.has(sceneData.nodes[index].id)) {
              active[index] = hovered != null && index !== hovered ? 0.85 : 1;
            }
          }

          for (let index = 0; index < sceneData.nodes.length; index += 1) {
            nodeColor
              .copy(palette[index])
              .multiplyScalar(0.62 + 0.75 * active[index]);
            nodeMesh.setColorAt(index, nodeColor);
            const strength = 0.12 + 0.88 * active[index];
            haloColors[index * 3] = palette[index].r * strength;
            haloColors[index * 3 + 1] = palette[index].g * strength;
            haloColors[index * 3 + 2] = palette[index].b * strength;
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
            const edgeActivity = Math.max(active[source], active[target]);
            peak = Math.max(peak, edgeActivity);
            for (let segment = 0; segment < segmentsPerEdge - 1; segment += 1) {
              const start = segment / (segmentsPerEdge - 1);
              const end = (segment + 1) / (segmentsPerEdge - 1);
              gradientStart.copy(palette[source]).lerp(palette[target], start);
              segmentStart
                .copy(gradientStart)
                .lerp(white, 0.4)
                .lerp(gradientStart, edgeActivity);
              gradientEnd.copy(palette[source]).lerp(palette[target], end);
              segmentEnd
                .copy(gradientEnd)
                .lerp(white, 0.4)
                .lerp(gradientEnd, edgeActivity);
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
          edgeMaterial.opacity = 0.6 + peak * 0.3;
        };

        const controls = new OrbitControls(camera, canvas);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.enablePan = false;
        controls.enableZoom = true;
        controls.minDistance = 2.2;
        controls.maxDistance = 8;
        controls.target.set(0, 0, 0);
        controls.autoRotate = false;
        controls.minPolarAngle = 0.2;
        controls.maxPolarAngle = Math.PI - 0.2;

        let animationFrame = 0;
        const tick = () => {
          paint();
          controls.update();
          renderer.render(scene, camera);
          animationFrame = requestAnimationFrame(tick);
        };
        animationFrame = requestAnimationFrame(tick);

        const resize = () => {
          const nextWidth = mount.clientWidth || 800;
          const nextHeight = mount.clientHeight || 600;
          camera.aspect = nextWidth / nextHeight;
          camera.updateProjectionMatrix();
          renderer.setSize(nextWidth, nextHeight);
        };
        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(mount);

        cleanupScene = () => {
          cancelAnimationFrame(animationFrame);
          resizeObserver.disconnect();
          canvas.removeEventListener("pointermove", onPointerMove);
          canvas.removeEventListener("pointerleave", onPointerLeave);
          canvas.removeEventListener("pointerdown", onPointerDown);
          canvas.removeEventListener("pointerup", onPointerUp);
          hoverCallbackRef.current?.(null);
          controls.dispose();
          outerGeometry.dispose();
          innerGeometry.dispose();
          neuronGeometry.dispose();
          nodeMaterial.dispose();
          haloGeometry.dispose();
          haloMaterial.dispose();
          glowTexture.dispose();
          edgeGeometry.dispose();
          edgeMaterial.dispose();
          glassMaterial.dispose();
          innerMaterial.dispose();
          environment.dispose();
          roomEnvironment.dispose();
          pmrem.dispose();
          renderer.dispose();
          if (canvas.parentNode === mount) mount.removeChild(canvas);
        };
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
    return () => {
      disposed = true;
      abortController.abort();
      cleanupScene?.();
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
