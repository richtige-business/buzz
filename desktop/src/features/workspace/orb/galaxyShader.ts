/**
 * Galaxy orb shader — verbatim port of the canonical Cortex source at
 * `cortex/brains/products-brain/agent-workspace-brain/design/terminal-nocturne/orb-galaxy.js`
 * (itself a port of `src/components/orb/{Orb.tsx,materials/GalaxyMaterial.tsx}`).
 *
 * Do not re-tune these numbers. The orb is a fixed brand asset; the only
 * per-instance knobs are `colorTint` and the audio/boost uniforms driven by
 * `orbStage`.
 */

/** Injected after `#include <common>` in the standard-material fragment shader. */
export const GALAXY_FRAGMENT_PRELUDE = `
uniform float time;
uniform vec3  colorTint;
uniform float boost;
uniform mat4  uInvModel;
uniform float uCoreBrightness;
uniform float uCoreSize;
uniform float uCorePulse;
uniform float uStarBrightness;
uniform float uStreakSpeed;
uniform float uIriStrength;
uniform float uRimPower;
uniform float uRimBrightness;
uniform vec3  uSphereCenter;
uniform float uSphereRadius;
uniform float uBgIntensity;
uniform float uBgScale;
uniform float uBgEmissive;
uniform float uBgDarkness;
uniform float uCrystalIOR;
uniform float uCrystalExt;
uniform float uCrystalRefl;
uniform vec3  uCrystalCore;
uniform float uCrystalStrength;
uniform float uCrystalNoiseScale;
uniform float uCrystalNoiseAmp;
uniform float uAudioOut;
uniform float uAudioReactivity;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;

float h11(float p){ p=fract(p*0.1031); p*=p+33.33; return fract(p*p*2.0); }
float h31(vec3 p){
  p=fract(p*vec3(0.1031,0.1030,0.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float vn(vec3 p){
  vec3 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);
  return mix(
    mix(mix(h31(i),            h31(i+vec3(1,0,0)),u.x),
        mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),u.x),u.y),
    mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),u.x),
        mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),u.x),u.y),
    u.z);
}
float fbmRich(vec3 p){
  float v=0.0,a=0.5;
  mat3 R=mat3(0.0,0.8,0.6,-0.8,0.36,-0.48,-0.6,-0.48,0.64);
  for(int i=0;i<6;i++){ v+=a*vn(p); p=R*p*2.05; a*=0.46; }
  return v;
}
vec2 raySphere(vec3 ro, vec3 rd, vec3 center, float radius) {
  vec3  oc = ro - center;
  float b  = dot(oc, rd);
  float c  = dot(oc, oc) - radius * radius;
  float d  = b * b - c;
  if (d < 0.0) return vec2(-1.0);
  d = sqrt(d);
  return vec2(-b - d, -b + d);
}
vec3 thinFilmIri(float nDotV){
  float ph=pow(1.0-nDotV,1.6)*6.5+time*0.10;
  return vec3(0.5+0.5*sin(ph), 0.5+0.5*sin(ph+2.094), 0.5+0.5*sin(ph+4.189));
}

vec3 galaxyMarchRay(vec3 localRayOrigin, vec3 rd) {
  vec3  C = uSphereCenter;
  float R = uSphereRadius;
  vec2 tHit = raySphere(localRayOrigin, rd, C, R);
  if (tHit.y < 0.0) return vec3(0.0);
  float t0 = max(tHit.x, 0.001);
  float t1 = tHit.y;
  if (t1 <= t0) return vec3(0.0);

  float tCore   = dot(C - localRayOrigin, rd);
  float span    = t1 - t0;
  float stepSize = span / 32.0;

  vec3  bgAcc   = vec3(0.0);
  float accAlpha = 0.0;
  for (int i = 0; i < 32; i++) {
    if (accAlpha > 0.98) break;
    float tt = t0 + (float(i) + 0.5) * stepSize;
    vec3 p   = localRayOrigin + rd * tt;
    vec3 pU  = (p - C) / R;
    float depthMask = smoothstep(tCore - 0.1*R, tCore + 0.4*R, tt);
    if (depthMask > 0.01) {
      float tilt = 2.7;
      float sa = sin(tilt), ca = cos(tilt);
      vec3 rp = vec3(pU.x*ca - pU.y*sa, pU.x*sa + pU.y*ca, pU.z);
      float bandShape = mix(0.5, 1.0, pow(1.0 - abs(rp.y), 2.0));
      vec3  gas_p     = rp * uBgScale + vec3(12.3, 45.6, time * 0.02);
      float gasFBM    = fbmRich(gas_p);
      float milkyWay  = (gasFBM + 0.1) * bandShape * 1.2;
      float dustMask  = smoothstep(0.4, 0.6, abs(gasFBM - 0.5) * 2.0);
      milkyWay *= (1.0 - dustMask * 0.8);
      milkyWay = max(0.0, milkyWay);

      vec3 baseGas   = pow(colorTint, vec3(2.2));
      vec3 darkFloor = mix(baseGas * 0.05, vec3(0.0), uBgDarkness);
      vec3 midBlue   = baseGas * 0.25;
      vec3 brightBlue= baseGas * 0.6;
      vec3 bgCol     = mix(darkFloor, midBlue,    smoothstep(0.05, 0.4, milkyWay));
      bgCol          = mix(bgCol,     brightBlue, smoothstep(0.35, 0.8, milkyWay));
      bgCol         *= (1.0 + uBgEmissive * 0.2);

      float density = milkyWay * uBgIntensity * depthMask * 1.5;
      float alpha   = clamp(density * stepSize / R, 0.0, 1.0);
      bgAcc     += bgCol * alpha * (1.0 - accAlpha);
      accAlpha  += alpha * (1.0 - accAlpha);
    }
  }

  vec3 starAcc = vec3(0.0);
  for (int i = 0; i < 100; i++) {
    float fi = float(i);
    float h1 = h11(fi * 1.3174);
    float h2 = h11(fi * 2.7841 + 0.5);
    float theta = h1 * 6.2832;
    float phi   = acos(2.0 * h2 - 1.0);
    vec3  dir   = normalize(vec3(sin(phi)*cos(theta), cos(phi), sin(phi)*sin(theta)));
    float speed   = 0.2 + h11(fi * 3.1 + 0.2) * 0.02;
    float phase   = fract(time * speed * uStreakSpeed * 4.0 + h11(fi * 7.3));
    vec3  starPos = C + dir * phase * 0.95 * R;
    float tStar   = clamp(dot(starPos - localRayOrigin, rd), t0, t1);
    vec3  closest = localRayOrigin + rd * tStar;
    vec3  delta   = closest - starPos;
    float proj    = dot(delta, dir);
    vec3  perp    = delta - dir * proj;
    float tailLen = 0.15 * R;
    float frontLen= 0.02 * R;
    float lineDist= length(perp);
    if (lineDist > 0.08*R || proj > frontLen || proj < -tailLen) continue;
    float blink      = 0.6 + 0.4 * sin(time * 12.0 + h11(fi) * 6.28);
    float sizeCurve  = sin(phase * 3.14159) * blink;
    float starRadius = (0.003 + h11(fi*5.7)*0.005) * R;
    float forwardFade= smoothstep(frontLen, 0.0, proj);
    float backFade   = smoothstep(-tailLen, 0.0, proj);
    float alongFade  = proj > 0.0 ? forwardFade : backFade;
    float coreWidth  = starRadius * sizeCurve;
    float streakAlpha= smoothstep(coreWidth, 0.0, lineDist) * alongFade * 2.0;
    streakAlpha     += (coreWidth / (lineDist + coreWidth + 0.0001)) * alongFade;
    float dist3d     = length(delta);
    float bloom      = exp(-dist3d*dist3d / (starRadius*starRadius*10.0)) * sizeCurve;
    float cSeed = h11(fi * 11.3);
    vec3 col = cSeed < 0.75
      ? pow(vec3(0.702, 0.965, 1.0),  vec3(2.2))
      : cSeed < 0.95
        ? pow(vec3(0.988, 0.941, 1.0), vec3(2.2))
        : pow(vec3(1.0, 0.859, 0.745), vec3(2.2));
    starAcc += clamp(streakAlpha + bloom, 0.0, 4.0) * col * uStarBrightness * 0.3;
  }

  for (int i = 0; i < 150; i++) {
    float fi  = float(i);
    float h1  = h11(fi * 4.1234 + 100.0);
    float h2  = h11(fi * 8.5678 + 200.0);
    float h3  = h11(fi * 2.3456 + 300.0);
    float r   = 0.15 + h3 * 0.82;
    float th  = h1 * 6.2832;
    float ph  = acos(2.0 * h2 - 1.0);
    vec3  pos = C + vec3(sin(ph)*cos(th), cos(ph), sin(ph)*sin(th)) * r * R;
    float tStar   = clamp(dot(pos - localRayOrigin, rd), t0, t1);
    vec3  closest = localRayOrigin + rd * tStar;
    float dist3d  = length(closest - pos);
    if (dist3d > 0.08*R) continue;
    float pulse = 0.4 + 0.6 * sin(time * (0.8 + h11(fi*3.3)*1.5) + h11(fi*9.1)*6.28);
    float size  = (0.0015 + h11(fi*6.1+400.0)*0.003) * R * pulse;
    vec3  delta = closest - pos;
    float dDiam = abs(delta.x) + abs(delta.y) + abs(delta.z) + 0.00001;
    float diamond = size / dDiam;
    float bloom   = exp(-dist3d*dist3d/(size*size*8.0)) * pulse * 0.4;
    float cS = h11(fi * 7.77 + 500.0);
    vec3 col = cS < 0.75
      ? pow(vec3(0.702, 0.965, 1.0),  vec3(2.2))
      : cS < 0.95
        ? pow(vec3(0.988, 0.941, 1.0), vec3(2.2))
        : pow(vec3(1.0, 0.859, 0.745), vec3(2.2));
    starAcc += clamp(diamond + bloom, 0.0, 3.0) * col * uStarBrightness * 0.2;
  }

  vec3 coreAcc = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec3 offset = vec3(
      h11(fi*1.1+10.)*2.-1.,
      h11(fi*2.2+20.)*2.-1.,
      h11(fi*3.3+30.)*2.-1.
    ) * uCoreSize * 1.8;
    vec3  corePos = C + offset * R;
    float tC      = clamp(dot(corePos - localRayOrigin, rd), t0, t1);
    vec3  closest = localRayOrigin + rd * tC;
    float dist    = length(closest - corePos) / R;
    float pulse   = 1. + uCorePulse * sin(time*(2.0+fi)+fi*3.14);
    float c1 = exp(-dist/(uCoreSize*1.5)) * pulse;
    float c2 = exp(-dist/(uCoreSize*0.6)) * pulse;
    coreAcc += vec3(1.0, 0.98, 0.95) * c1 * uCoreBrightness * 0.3;
    vec3 baseGas = pow(colorTint, vec3(2.2));
    coreAcc += mix(baseGas*1.5, baseGas*0.8, h11(fi*5.)) * c2 * uCoreBrightness * 0.25;
  }

  return bgAcc + starAcc * (1.0 - accAlpha * 0.3) + coreAcc;
}

vec3 galaxyMarch() {
  vec3 localCam = (uInvModel * vec4(cameraPosition, 1.0)).xyz;
  vec3 localHit = (uInvModel * vec4(vWorldPos,      1.0)).xyz;
  vec3 rd = normalize(localHit - localCam);
  return galaxyMarchRay(localCam, rd);
}

vec3 crystalGlass(vec3 worldN, vec3 worldV) {
  vec3 localCam = (uInvModel * vec4(cameraPosition, 1.0)).xyz;
  vec3 localHit = (uInvModel * vec4(vWorldPos,      1.0)).xyz;
  vec3 localN   = normalize(mat3(uInvModel) * worldN);
  vec3 incident = normalize(localHit - localCam);

  vec3 noisePos = localHit * uCrystalNoiseScale + vec3(0.0, time * 0.07, time * 0.04);
  vec3 noiseTangent = vec3(
    vn(noisePos)             - 0.5,
    vn(noisePos + vec3(3.7)) - 0.5,
    vn(noisePos + vec3(7.3)) - 0.5
  );
  noiseTangent -= localN * dot(noiseTangent, localN);
  vec3 perturbedN = normalize(localN + noiseTangent * uCrystalNoiseAmp);

  vec3 refractedIn = refract(incident, perturbedN, 1.0 / uCrystalIOR);
  if (length(refractedIn) < 0.001) refractedIn = incident;

  vec2 tExit   = raySphere(localHit, refractedIn, uSphereCenter, uSphereRadius);
  float exitT  = max(tExit.y, 0.0);
  vec3  exitPt = localHit + refractedIn * exitT;
  vec3  exitN  = normalize(exitPt - uSphereCenter);

  float normThick   = exitT / (2.0 * uSphereRadius);
  float attenuation = exp(-normThick * uCrystalExt * 6.0);

  vec3 refractedOut = refract(refractedIn, -exitN, uCrystalIOR);
  if (length(refractedOut) < 0.001) refractedOut = refractedIn;
  vec3 refractGalaxy = galaxyMarchRay(exitPt, refractedOut);
  vec3 transmitted = mix(uCrystalCore * colorTint, refractGalaxy, attenuation);

  vec3 internalReflDir = reflect(refractedIn, -exitN);
  vec3 rNoisePos = exitPt * uCrystalNoiseScale * 0.7 + vec3(time * 0.05);
  vec3 rPerturb  = vec3(
    vn(rNoisePos)             - 0.5,
    vn(rNoisePos + vec3(4.1)) - 0.5,
    vn(rNoisePos + vec3(8.6)) - 0.5
  );
  internalReflDir = normalize(internalReflDir + rPerturb * uCrystalNoiseAmp * 0.5);
  vec3 internalReflGalaxy = galaxyMarchRay(exitPt, internalReflDir);

  float fresnel = clamp(1.0 + dot(incident, perturbedN), 0.0, 1.0);
  float filmPhase = normThick * 18.0 + time * 0.15;
  float filmShimmer = 0.5 + 0.5 * sin(filmPhase);
  fresnel = fresnel * mix(0.7, 1.0, filmShimmer) * uCrystalRefl;

  return uCrystalRefl * fresnel * internalReflGalaxy + transmitted;
}
`;

/** Replaces the standard-material `vec4 diffuseColor = ...;` declaration. */
export const GALAXY_DIFFUSE_BLOCK = `
vec3 N      = normalize(vWorldNormal);
vec3 V      = normalize(cameraPosition - vWorldPos);
float nDotV = max(dot(N, V), 0.0);

vec3 galaxy  = galaxyMarch();
vec3 crystal = crystalGlass(N, V);

float orbR0   = pow((1.0 - uCrystalIOR) / (1.0 + uCrystalIOR), 2.0);
float schlick = orbR0 + (1.0 - orbR0) * pow(1.0 - nDotV, 5.0);
float blend   = uCrystalStrength * mix(0.55, 1.0, schlick);
vec3  combined = mix(galaxy, crystal, clamp(blend, 0.0, 1.0));

float ar = uAudioReactivity * uAudioOut;
float audioIriAdd = ar * 3.5;
float audioRimAdd = ar * 1.2;
float fresnel      = pow(1.0 - nDotV, uRimPower);
float audioFresnel = pow(1.0 - nDotV, max(uRimPower - ar * 3.5, 1.0));
vec3  iriCol  = thinFilmIri(nDotV) * (uIriStrength + audioIriAdd);
vec3  rimCol  = (colorTint * 0.5 + iriCol) * audioFresnel * (uRimBrightness + audioRimAdd);
vec3  specCol = vec3(0.9, 0.85, 0.65) * pow(fresnel, 2.5) * (0.5 + boost * 0.4);

vec4 diffuseColor = vec4(combined + rimCol + specCol, 1.0);
`;

/** Scalar uniform defaults, verbatim from the canonical component. */
export const GALAXY_SCALAR_DEFAULTS = {
  uCoreBrightness: 1.6,
  uCoreSize: 0.01,
  uCorePulse: 0.2,
  uStarBrightness: 2.7,
  uStreakSpeed: 0.5,
  uIriStrength: 0.21,
  uRimPower: 6.0,
  uRimBrightness: 0.2,
  uBgIntensity: 5.0,
  uBgScale: 10.0,
  uBgEmissive: 14.0,
  uBgDarkness: 0.2,
  uCrystalIOR: 3.0,
  uCrystalExt: 0.0,
  uCrystalRefl: 1.0,
  uCrystalStrength: 0.7,
  uCrystalNoiseScale: 3.5,
  uCrystalNoiseAmp: 0.18,
  uAudioReactivity: 0.6,
} as const;
