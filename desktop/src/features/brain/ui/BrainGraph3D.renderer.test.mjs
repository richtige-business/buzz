import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("./BrainGraph3D.tsx", import.meta.url),
  "utf8",
);

test("BrainGraph3D uses WebGL physical glass and pointer orbit controls", () => {
  assert.match(source, /new THREE\.WebGLRenderer/);
  assert.match(source, /new THREE\.MeshPhysicalMaterial/);
  assert.match(source, /new OrbitControls/);
  assert.match(source, /enableZoom\s*=\s*true/);
  assert.match(source, /controls\.dispose\(\)/);
  assert.match(source, /renderer\.dispose\(\)/);
  assert.match(source, /controls\.addEventListener\("change", requestRender\)/);
  assert.doesNotMatch(source, /requestAnimationFrame\(render\)/);
  assert.match(source, /catch \(error\)[\s\S]*releaseResources\(\)/);
});
