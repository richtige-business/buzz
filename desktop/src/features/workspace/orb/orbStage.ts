import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import {
  GALAXY_DIFFUSE_BLOCK,
  GALAXY_FRAGMENT_PRELUDE,
  GALAXY_SCALAR_DEFAULTS,
} from "@/features/workspace/orb/galaxyShader";

/**
 * One WebGL context drives every galaxy orb on screen.
 *
 * A browser caps live WebGL contexts (~16) and this shader raymarches 32 steps
 * plus 250 stars per pixel, so one context per orb would stall the agent bar.
 * Instead a single offscreen renderer draws each registered orb in turn and
 * blits the result into that orb's own 2D canvas, which keeps every orb a
 * normal DOM element (z-index, overflow, border-radius all behave).
 */

const MODEL_URL = "/models/Orb_9.glb";
const DRACO_PATH = "/draco/";

/**
 * Camera distance for a unit sphere at 50° fov, solved so the silhouette
 * exactly fills the frame: d = 1 / sin(fov/2). The canonical component used a
 * hand-tuned 2.4, which is close to the same thing.
 *
 * Framing was never the real cause of the "small orb in a dark ring" — see
 * `fitMeshToUnitSphere` for that. This value simply removes the last ~1.5% of
 * dead margin so the geometry does the work rather than a fudge factor.
 */
const FOV_DEGREES = 50;
const CAMERA_DISTANCE = 1 / Math.sin((FOV_DEGREES / 2) * (Math.PI / 180));

export type OrbHandle = {
  /** Update the orb tint. Accepts any CSS hex string. */
  setColor: (color: string) => void;
  /** Detach from the render loop and release the 2D context. */
  dispose: () => void;
};

type OrbInstance = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  color: THREE.Color;
  /** Device-pixel size of this orb's backing store. */
  pixels: number;
};

let stage: Stage | null = null;
let geometryPromise: Promise<THREE.BufferGeometry> | null = null;

/**
 * Parse a hex colour into raw 0..1 channels without any colour-space
 * conversion. The shader does its own `pow(colorTint, 2.2)` decode, so three's
 * automatic sRGB→linear conversion (on by default since r152) would double-
 * convert and wash the tint out.
 */
function setRawHex(target: THREE.Color, hex: string): void {
  const parsed = new THREE.Color();
  parsed.setStyle(hex, THREE.LinearSRGBColorSpace);
  target.setRGB(parsed.r, parsed.g, parsed.b, THREE.LinearSRGBColorSpace);
}

function loadOrbGeometry(): Promise<THREE.BufferGeometry> {
  if (geometryPromise) {
    return geometryPromise;
  }

  geometryPromise = new Promise((resolve) => {
    // The shader raymarches an analytic sphere, so a smooth sphere is a
    // faithful stand-in if the mesh is unavailable (e.g. asset not deployed).
    const fallback = () => resolve(new THREE.SphereGeometry(1, 96, 96));
    try {
      const draco = new DRACOLoader();
      draco.setDecoderPath(DRACO_PATH);
      const loader = new GLTFLoader();
      loader.setDRACOLoader(draco);
      loader.load(
        MODEL_URL,
        (gltf) => {
          let found: THREE.BufferGeometry | null = null;
          gltf.scene.traverse((object) => {
            if (!found && (object as THREE.Mesh).isMesh) {
              const mesh = object as THREE.Mesh;
              if (mesh.name === "orb" || !found) {
                found = mesh.geometry;
              }
            }
          });
          draco.dispose();
          resolve(found ?? new THREE.SphereGeometry(1, 96, 96));
        },
        undefined,
        fallback,
      );
    } catch {
      fallback();
    }
  });

  return geometryPromise;
}

class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly group = new THREE.Group();
  private readonly clock = new THREE.Clock();
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly instances = new Set<OrbInstance>();

  private mesh: THREE.Mesh | null = null;
  private currentPixels = 0;
  private smoothedOutput = 0;
  private smoothedScale = 1;
  /** Silhouette-derived scale that makes the orb fill its frame. */
  private fitScale = 1;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      // Required: each orb is blitted out with `drawImage` after its own
      // render pass, so the drawing buffer must survive until it is copied.
      preserveDrawingBuffer: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(FOV_DEGREES, 1, 0.1, 20);
    this.camera.position.set(0, 0, CAMERA_DISTANCE);

    this.uniforms = {
      time: { value: 0 },
      colorTint: { value: new THREE.Color(1, 1, 1) },
      boost: { value: 0 },
      uInvModel: { value: new THREE.Matrix4() },
      uSphereCenter: { value: new THREE.Vector3() },
      uSphereRadius: { value: 1 },
      uCrystalCore: { value: new THREE.Color(0.34, 0.35, 0.0) },
      uAudioOut: { value: 0 },
      ...Object.fromEntries(
        Object.entries(GALAXY_SCALAR_DEFAULTS).map(([key, value]) => [
          key,
          { value },
        ]),
      ),
    };

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    this.scene.add(this.group);

    // Start on an analytic sphere so the orb is never invisible, then swap in
    // the canonical mesh once the 3 MB Draco asset has decoded.
    this.buildMesh(new THREE.SphereGeometry(1, 96, 96));
    void loadOrbGeometry()
      .then((geometry) => this.applyGeometry(geometry))
      .catch((error: unknown) => {
        console.error("[deins] galaxy orb mesh failed to load", error);
      });
    this.tick();
  }

  private buildMesh(geometry: THREE.BufferGeometry): void {
    const material = new THREE.MeshStandardMaterial({
      roughness: 0,
      metalness: 0,
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader =
        "varying vec3 vWorldNormal;\nvarying vec3 vWorldPos;\n" +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        /void main\(\) {/,
        (match) =>
          `${match}\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  vWorldNormal = normalize(mat3(modelMatrix) * normal);\n`,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        `#include <common>\n${GALAXY_FRAGMENT_PRELUDE}`,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_begin>",
        "#include <lights_fragment_begin>\n  radiance = vec3(0.0);",
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        /vec4 diffuseColor.*;/,
        GALAXY_DIFFUSE_BLOCK,
      );
    };
    material.customProgramCacheKey = () => "deins-galaxy-orb-v1";

    const mesh = new THREE.Mesh(geometry, material);
    this.group.add(mesh);
    this.mesh = mesh;
    this.fitMeshToUnitSphere(geometry);
  }

  /** Swap the mesh geometry in place, keeping the compiled galaxy material. */
  private applyGeometry(geometry: THREE.BufferGeometry): void {
    if (!this.mesh) {
      return;
    }
    this.mesh.geometry = geometry;
    this.fitMeshToUnitSphere(geometry);
  }

  /**
   * Normalise any mesh to a unit sphere centred on the origin, so the camera
   * framing (and therefore the "orb fills its circle" guarantee) is identical
   * whichever geometry is active.
   */
  private fitMeshToUnitSphere(geometry: THREE.BufferGeometry): void {
    if (!this.mesh) {
      return;
    }
    // Always recompute. GLTFLoader seeds `boundingSphere` from the glTF
    // accessor min/max, and for `Orb_9.glb` that is 1.2759 around a mesh whose
    // vertices all sit at exactly 0.7366 — a 73% overestimate. Trusting it
    // shrinks the mesh while leaving the raymarched sphere oversized, so rays
    // start deep inside the core: a small, washed-out orb ringed by empty
    // space. This single line is what keeps the orb filling its frame.
    geometry.computeBoundingSphere();
    const bounds = geometry.boundingSphere;
    const radius = bounds?.radius || 1;
    const centre = bounds?.center ?? new THREE.Vector3();
    const scale = 1 / radius;

    this.mesh.scale.setScalar(scale);
    this.mesh.position.set(
      -centre.x * scale,
      -centre.y * scale,
      -centre.z * scale,
    );
    (this.uniforms.uSphereCenter.value as THREE.Vector3).copy(centre);
    this.uniforms.uSphereRadius.value = radius;
    this.calibrateFit();
  }

  /**
   * Scale the orb so its rendered silhouette fills the frame.
   *
   * Normalising by `boundingSphere` is not enough: the canonical `Orb_9.glb`
   * mesh has a bounding radius of ~1.28 around a visibly smaller ball, so
   * bounding-sphere framing leaves the orb at ~56% of the frame — the "small
   * orb inside a dark ring" this component must never produce. Measuring the
   * actual silhouette makes the guarantee hold for any geometry, including the
   * sphere fallback.
   */
  private calibrateFit(): void {
    const SAMPLE = 64;
    const target = new THREE.WebGLRenderTarget(SAMPLE, SAMPLE);
    const pixels = new Uint8Array(SAMPLE * SAMPLE * 4);
    const previousTarget = this.renderer.getRenderTarget();

    try {
      // Two passes: measure, correct, then confirm the correction landed.
      for (let pass = 0; pass < 2; pass++) {
        this.group.scale.setScalar(this.fitScale);
        this.mesh?.updateMatrixWorld();
        if (this.mesh) {
          (this.uniforms.uInvModel.value as THREE.Matrix4)
            .copy(this.mesh.matrixWorld)
            .invert();
        }

        this.renderer.setRenderTarget(target);
        this.renderer.render(this.scene, this.camera);
        this.renderer.readRenderTargetPixels(
          target,
          0,
          0,
          SAMPLE,
          SAMPLE,
          pixels,
        );

        const centre = SAMPLE / 2;
        let maxRadius = 0;
        for (let y = 0; y < SAMPLE; y++) {
          for (let x = 0; x < SAMPLE; x++) {
            if (pixels[(y * SAMPLE + x) * 4 + 3] <= 24) {
              continue;
            }
            const dx = x + 0.5 - centre;
            const dy = y + 0.5 - centre;
            maxRadius = Math.max(maxRadius, Math.hypot(dx, dy));
          }
        }

        const normalised = maxRadius / centre;
        if (normalised < 0.01) {
          break;
        }
        // Leave room for the idle pulse (peaks at ~1.04x) so the silhouette
        // stays inscribed rather than clipping against the frame.
        this.fitScale *= 0.96 / normalised;
      }
    } catch (error: unknown) {
      console.error("[deins] galaxy orb auto-fit failed", error);
    } finally {
      this.renderer.setRenderTarget(previousTarget);
      target.dispose();
      this.currentPixels = 0;
    }
  }

  register(canvas: HTMLCanvasElement, color: string): OrbHandle {
    const instance: OrbInstance = {
      canvas,
      ctx: canvas.getContext("2d"),
      color: new THREE.Color(1, 1, 1),
      pixels: 0,
    };
    setRawHex(instance.color, color);
    this.instances.add(instance);

    return {
      setColor: (next: string) => setRawHex(instance.color, next),
      // The stage deliberately outlives its instances. Orbs mount and unmount
      // on every navigation (and twice on mount under StrictMode); tearing the
      // WebGL context down each time would throw away the compiled galaxy
      // shader and the PMREM environment, and previously left remounted orbs
      // attached to a stage whose render loop had already been cancelled.
      dispose: () => {
        this.instances.delete(instance);
      },
    };
  }

  private tick = (): void => {
    // The stage runs for the lifetime of the app; the browser already pauses
    // rAF while the window is hidden, so there is nothing to cancel.
    requestAnimationFrame(this.tick);
    if (!this.mesh || this.instances.size === 0) {
      return;
    }

    const time = this.clock.getElapsedTime();
    this.uniforms.time.value = time;

    // Idle "thinking" simulation, verbatim from the canonical component.
    const target = Math.min(
      1,
      Math.max(0, 0.48 + 0.12 * Math.sin(time * 2 * 1.05 + 0.6)),
    );
    this.smoothedOutput += (target - this.smoothedOutput) * 0.2;
    this.uniforms.uAudioOut.value = this.smoothedOutput;
    this.uniforms.boost.value = this.smoothedOutput * 0.31;

    const targetScale = 1 + this.smoothedOutput * 0.31 * 0.12;
    this.smoothedScale += (targetScale - this.smoothedScale) * 0.14;
    this.group.scale.setScalar(this.smoothedScale * this.fitScale);
    this.mesh.updateMatrixWorld();
    (this.uniforms.uInvModel.value as THREE.Matrix4)
      .copy(this.mesh.matrixWorld)
      .invert();

    // Sorting by size keeps `setSize` reallocations to one per distinct size.
    const ordered = [...this.instances].sort((a, b) => a.pixels - b.pixels);
    for (const instance of ordered) {
      this.renderInstance(instance);
    }
  };

  private renderInstance(instance: OrbInstance): void {
    const { canvas, ctx } = instance;
    if (!ctx) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.max(
      1,
      Math.round(Math.max(rect.width, rect.height) * dpr),
    );
    instance.pixels = pixels;

    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = pixels;
      canvas.height = pixels;
    }

    if (this.currentPixels !== pixels) {
      this.renderer.setSize(pixels, pixels, false);
      this.currentPixels = pixels;
    }

    (this.uniforms.colorTint.value as THREE.Color).copy(instance.color);
    this.renderer.render(this.scene, this.camera);

    ctx.clearRect(0, 0, pixels, pixels);
    ctx.drawImage(this.renderer.domElement, 0, 0, pixels, pixels);
  }
}

/** Attach a canvas to the shared orb renderer. */
export function registerOrb(
  canvas: HTMLCanvasElement,
  color: string,
): OrbHandle {
  stage ??= new Stage();
  const handle = stage.register(canvas, color);
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__deinsOrbStage = stage;
  }
  return handle;
}
