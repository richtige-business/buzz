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

export type OrbOptions = {
  /**
   * Show the orb's glasses accessory. `glasses_2` is the variant the
   * agent-workspace dashboard uses.
   */
  glasses?: boolean;
  /**
   * Follow the cursor and shrink slightly on hover, as on the agent-workspace
   * dashboard. Off for the small orbs in the agent bar.
   */
  interactive?: boolean;
};

type OrbInstance = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  color: THREE.Color;
  /** Device-pixel size of this orb's backing store. */
  pixels: number;
  glasses: boolean;
  interactive: boolean;
  /** Normalised cursor target, spring-smoothed into `rot`. */
  target: { x: number; y: number };
  rot: { x: number; y: number };
  hovered: boolean;
  springScale: number;
  detach: () => void;
};

type OrbGeometrySet = {
  orb: THREE.BufferGeometry;
  /** The `glasses_2` accessory, already in the orb's local space. */
  glasses: THREE.Object3D | null;
};

let stage: Stage | null = null;
let geometryPromise: Promise<OrbGeometrySet> | null = null;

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

/**
 * The round beige glasses. In the agent-workspace orb this is the `glasses`
 * variant, which is the one that gets re-materialled to beige — the other
 * variants keep the mesh's own materials.
 */
const GLASSES_NODE = "glasses";
const GLASSES_COLOUR = "#EAAD89";

function loadOrbGeometry(): Promise<OrbGeometrySet> {
  if (geometryPromise) {
    return geometryPromise;
  }

  geometryPromise = new Promise((resolve) => {
    // The shader raymarches an analytic sphere, so a smooth sphere is a
    // faithful stand-in if the mesh is unavailable (e.g. asset not deployed).
    const fallback = () =>
      resolve({ orb: new THREE.SphereGeometry(1, 96, 96), glasses: null });
    try {
      const draco = new DRACOLoader();
      draco.setDecoderPath(DRACO_PATH);
      const loader = new GLTFLoader();
      loader.setDRACOLoader(draco);
      loader.load(
        MODEL_URL,
        (gltf) => {
          let orb: THREE.BufferGeometry | null = null;
          let glasses: THREE.Object3D | null = null;
          gltf.scene.traverse((object) => {
            if (object.name === GLASSES_NODE && !glasses) {
              glasses = object;
            }
            if (!orb && (object as THREE.Mesh).isMesh) {
              const mesh = object as THREE.Mesh;
              if (mesh.name === "orb" || !orb) {
                orb = mesh.geometry;
              }
            }
          });
          draco.dispose();
          resolve({
            orb: orb ?? new THREE.SphereGeometry(1, 96, 96),
            glasses,
          });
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
  /** Outer group: carries per-instance rotation and scale. */
  private readonly group = new THREE.Group();
  /** Inner group: carries the fixed normalisation onto a unit sphere. */
  private readonly modelGroup = new THREE.Group();
  private readonly clock = new THREE.Clock();
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly instances = new Set<OrbInstance>();

  private mesh: THREE.Mesh | null = null;
  private glasses: THREE.Object3D | null = null;
  private currentPixels = 0;
  private smoothedOutput = 0;
  private smoothedScale = 1;
  /** Silhouette-derived scale that makes the bare orb fill its frame. */
  private fitScale = 1;
  /**
   * Fit for orbs wearing the glasses. The accessory sits proud of the sphere,
   * so at full cursor rotation it would otherwise be clipped by the frame.
   */
  private glassesFitScale = 1;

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
    this.group.add(this.modelGroup);
    this.scene.add(this.group);

    // Start on an analytic sphere so the orb is never invisible, then swap in
    // the canonical mesh once the 3 MB Draco asset has decoded.
    this.buildMesh(new THREE.SphereGeometry(1, 96, 96));
    void loadOrbGeometry()
      .then((set) => this.applyGeometry(set))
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
    this.modelGroup.add(mesh);
    this.mesh = mesh;
    this.fitMeshToUnitSphere(geometry);
  }

  /** Swap the mesh geometry in place, keeping the compiled galaxy material. */
  private applyGeometry(set: OrbGeometrySet): void {
    if (!this.mesh) {
      return;
    }
    this.mesh.geometry = set.orb;

    // The glasses live in the same local space as the orb mesh, so parenting
    // them to the model group makes them inherit the normalisation for free.
    if (set.glasses && !this.glasses) {
      this.glasses = set.glasses;
      this.glasses.visible = false;
      // Beige, matching the agent-workspace treatment of this variant.
      const material = new THREE.MeshStandardMaterial({
        color: GLASSES_COLOUR,
        roughness: 0.3,
        metalness: 0,
      });
      // The accessory arrives without bounding volumes, which throws inside
      // three's frustum check. It is always on screen anyway, so culling it is
      // pointless — compute the sphere and opt out.
      this.glasses.traverse((child) => {
        child.frustumCulled = false;
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.material = material;
          if (!mesh.geometry.boundingSphere) {
            mesh.geometry.computeBoundingSphere();
          }
        }
      });
      this.modelGroup.add(this.glasses);
    }

    this.fitMeshToUnitSphere(set.orb);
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

    // Applied to the model group so the glasses inherit the same transform.
    this.modelGroup.scale.setScalar(scale);
    this.modelGroup.position.set(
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
    const wasVisible = this.glasses?.visible ?? false;

    /** Measure the silhouette radius as a fraction of the half-frame. */
    const measure = (scale: number, rotX: number, rotY: number): number => {
      this.group.rotation.set(rotX, rotY, 0);
      this.group.scale.setScalar(scale);
      this.group.updateMatrixWorld(true);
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
          maxRadius = Math.max(
            maxRadius,
            Math.hypot(x + 0.5 - centre, y + 0.5 - centre),
          );
        }
      }
      return maxRadius / centre;
    };

    try {
      // Bare orb, head-on. Two passes: measure, correct, confirm.
      if (this.glasses) {
        this.glasses.visible = false;
      }
      for (let pass = 0; pass < 2; pass++) {
        const normalised = measure(this.fitScale, 0, 0);
        if (normalised < 0.01) {
          break;
        }
        // Leave room for the idle pulse (peaks at ~1.04x) so the silhouette
        // stays inscribed rather than clipping against the frame.
        this.fitScale *= 0.96 / normalised;
      }

      // With glasses, measured at the extremes of the cursor rotation so the
      // accessory never clips as the orb turns to follow the pointer.
      if (this.glasses) {
        this.glasses.visible = true;
        this.glassesFitScale = this.fitScale;
        const MAX_ROT = 0.35;
        for (let pass = 0; pass < 2; pass++) {
          let worst = 0;
          for (const [rx, ry] of [
            [0, 0],
            [MAX_ROT, MAX_ROT],
            [-MAX_ROT, -MAX_ROT],
            [MAX_ROT, -MAX_ROT],
            [-MAX_ROT, MAX_ROT],
          ]) {
            worst = Math.max(worst, measure(this.glassesFitScale, rx, ry));
          }
          if (worst < 0.01) {
            break;
          }
          this.glassesFitScale *= 0.96 / worst;
        }
      }
    } catch (error: unknown) {
      console.error("[deins] galaxy orb auto-fit failed", error);
    } finally {
      if (this.glasses) {
        this.glasses.visible = wasVisible;
      }
      this.group.rotation.set(0, 0, 0);
      this.renderer.setRenderTarget(previousTarget);
      target.dispose();
      this.currentPixels = 0;
    }
  }

  register(
    canvas: HTMLCanvasElement,
    color: string,
    options: OrbOptions,
  ): OrbHandle {
    const instance: OrbInstance = {
      canvas,
      ctx: canvas.getContext("2d"),
      color: new THREE.Color(1, 1, 1),
      pixels: 0,
      glasses: options.glasses ?? false,
      interactive: options.interactive ?? false,
      target: { x: 0, y: 0 },
      rot: { x: 0, y: 0 },
      hovered: false,
      springScale: 1,
      detach: () => {},
    };
    setRawHex(instance.color, color);

    if (instance.interactive) {
      // Cursor tracking, verbatim from the agent-workspace dashboard orb: the
      // target is the pointer position relative to the orb's centre,
      // normalised against half the window so the orb "looks" toward the
      // pointer wherever it is on screen.
      const clamp = (value: number) => Math.max(-1, Math.min(1, value));
      const onMove = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        instance.target.x = clamp(
          (event.clientX - cx) / (window.innerWidth / 2),
        );
        instance.target.y = clamp(
          (event.clientY - cy) / (window.innerHeight / 2),
        );
      };
      const onEnter = () => {
        instance.hovered = true;
      };
      const onLeave = () => {
        instance.hovered = false;
      };

      window.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerenter", onEnter);
      canvas.addEventListener("pointerleave", onLeave);
      instance.detach = () => {
        window.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerenter", onEnter);
        canvas.removeEventListener("pointerleave", onLeave);
      };
    }

    this.instances.add(instance);

    return {
      setColor: (next: string) => setRawHex(instance.color, next),
      // The stage deliberately outlives its instances. Orbs mount and unmount
      // on every navigation (and twice on mount under StrictMode); tearing the
      // WebGL context down each time would throw away the compiled galaxy
      // shader and the PMREM environment, and previously left remounted orbs
      // attached to a stage whose render loop had already been cancelled.
      dispose: () => {
        instance.detach();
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

    // Advance each instance's own cursor spring. Values are taken from the
    // agent-workspace dashboard orb: 0.06 rotation lerp, 0.35 rotation range,
    // 0.95 hover scale on a 0.14 spring.
    for (const instance of this.instances) {
      if (!instance.interactive) {
        continue;
      }
      instance.rot.x += (instance.target.y * 0.35 - instance.rot.x) * 0.06;
      instance.rot.y += (instance.target.x * 0.35 - instance.rot.y) * 0.06;
      const hoverScale = instance.hovered ? 0.95 : 1;
      instance.springScale += (hoverScale - instance.springScale) * 0.14;
    }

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

    // Per-instance state is applied just before this orb's pass, since every
    // instance shares one scene.
    if (this.glasses) {
      this.glasses.visible = instance.glasses;
    }
    this.group.rotation.set(instance.rot.x, instance.rot.y, 0);
    this.group.scale.setScalar(
      this.smoothedScale *
        (instance.glasses ? this.glassesFitScale : this.fitScale) *
        instance.springScale,
    );
    this.group.updateMatrixWorld(true);
    if (this.mesh) {
      (this.uniforms.uInvModel.value as THREE.Matrix4)
        .copy(this.mesh.matrixWorld)
        .invert();
    }

    this.renderer.render(this.scene, this.camera);

    ctx.clearRect(0, 0, pixels, pixels);
    ctx.drawImage(this.renderer.domElement, 0, 0, pixels, pixels);
  }
}

/** Attach a canvas to the shared orb renderer. */
export function registerOrb(
  canvas: HTMLCanvasElement,
  color: string,
  options: OrbOptions = {},
): OrbHandle {
  stage ??= new Stage();
  const handle = stage.register(canvas, color, options);
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__deinsOrbStage = stage;
  }
  return handle;
}
