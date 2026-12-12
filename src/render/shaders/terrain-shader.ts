/**
 * Voxel terrain shader, phase 3.
 * - cascaded sun shadows with PCF and normal-offset bias
 * - wind sway for leaves, blossoms, flowers and torches
 * - PBR-lite specular from the block roughness/specular fields
 * - emissive bloom hook, water fog when submerged and four pack looks
 */

import { BIOME_ORDER, BIOME_TINT } from '../../art/biome-tint';
import { hexToRgb, PALETTE, TINT_RAMP, type PaletteKey } from '../../art/palette';

/** sRGB palette value as a linear GLSL colour, so the mix matches the texture. */
function linearChannel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function tintVector(key: PaletteKey): string {
  const { r, g, b } = hexToRgb(PALETTE[key]);
  return `vec3(${linearChannel(r).toFixed(4)}, ${linearChannel(g).toFixed(4)}, ${linearChannel(b).toFixed(4)})`;
}

const TINT_DEEP = tintVector(TINT_RAMP[0]);
const TINT_BASE = tintVector(TINT_RAMP[1]);
const TINT_LIGHT = tintVector(TINT_RAMP[2]);
const TINT_WARM = tintVector(TINT_RAMP[3]);

/**
 * One GLSL function per mask kind, built from the biome table so the mesher's
 * biome index and the shader's colour always agree. GLSL ES 1.00 cannot index
 * a const array with a varying, so this is a small if-chain.
 */
function biomeTintGlsl(name: string, kind: 'grass' | 'foliage'): string {
  const lines = BIOME_ORDER.map(
    (biome, index) => `    if (id < ${index + 0.5}) return ${tintVector(BIOME_TINT[biome][kind])};`,
  );
  return `  vec3 ${name}(float id) {\n${lines.join('\n')}\n    return ${tintVector(BIOME_TINT['meadow'][kind])};\n  }`;
}

const BIOME_GRASS_GLSL = biomeTintGlsl('biomeGrass', 'grass');
const BIOME_FOLIAGE_GLSL = biomeTintGlsl('biomeFoliage', 'foliage');

export const TERRAIN_VERTEX_SHADER = /* glsl */ `
  attribute float aAo;
  attribute float aLight;
  attribute float aLayer;
  attribute float aSky;
  attribute float aBlock;
  attribute float aSway;
  attribute float aRoughness;
  attribute float aSpecular;
  attribute float aTile;

  uniform float uTime;
  uniform float uWind;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vTile;
  varying float vWide;
  varying float vAo;
  varying float vLight;
  varying float vLayer;
  varying float vSky;
  varying float vBlock;
  varying float vRoughness;
  varying float vSpecular;
  varying float vViewDepth;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float valueNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 frac = fract(p);
    frac = frac * frac * (3.0 - 2.0 * frac);
    float a = hash12(cell);
    float b = hash12(cell + vec2(1.0, 0.0));
    float c = hash12(cell + vec2(0.0, 1.0));
    float d = hash12(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, frac.x), mix(c, d, frac.x), frac.y);
  }

  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vTile = aTile;
    vAo = aAo;
    vLight = aLight;
    vLayer = aLayer;
    vSky = aSky;
    vBlock = aBlock;
    vRoughness = aRoughness;
    vSpecular = aSpecular;

    vec4 world = modelMatrix * vec4(position, 1.0);

    // Broad soft field: roughly 55, 13 and 5 blocks between light patches.
    // Nothing here is per block, so a flat meadow has no visible grid.
    vWide = valueNoise(world.xz * 0.018 + 7.3) * 0.34
      + valueNoise(world.xz * 0.075 + 19.1) * 0.36
      + valueNoise(world.xz * 0.185 + 3.7) * 0.30;

    float sway = aSway * uWind;
    float phase = modelMatrix[3].x * 0.43 + modelMatrix[3].z * 0.61 + world.x * 0.19 + world.z * 0.23;
    world.x += sin(uTime * 1.55 + phase) * 0.07 * sway;
    world.z += cos(uTime * 1.17 + phase * 1.31) * 0.05 * sway;
    world.y += sin(uTime * 2.05 + phase * 0.83) * 0.025 * sway;

    vec4 viewPosition = viewMatrix * world;
    vViewDepth = -viewPosition.z;
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

export const TERRAIN_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uAtlas;
  uniform float uAtlasWidth;
  uniform float uAtlasHeight;
  uniform float uAtlasCell;
  uniform float uAtlasPad;
  uniform float uAtlasTile;
  uniform float uAtlasColumns;

  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uTorchColor;
  uniform vec3 uFireColor;
  uniform vec3 uFirePos;
  uniform float uFirePower;
  uniform vec3 uGlowColor;
  uniform vec3 uFogColor;
  uniform vec3 uWaterFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uUnderwater;
  uniform float uSaturation;
  uniform float uContrast;
  uniform float uPosterize;
  uniform float uPackStyle;
  uniform float uEmissive;
  uniform float uTime;
  uniform float uWet;

  uniform sampler2D uShadow0;
  uniform sampler2D uShadow1;
  uniform sampler2D uShadow2;
  uniform mat4 uShadowMatrix0;
  uniform mat4 uShadowMatrix1;
  uniform mat4 uShadowMatrix2;
  uniform float uShadowSplit0;
  uniform float uShadowSplit1;
  uniform float uShadowCascadeCount;
  uniform float uShadowStrength;
  uniform float uShadowTexel;
  uniform float uShadowBias;

  // Meadow tint ramp: the only colours come from src/art/palette.ts.
  const vec3 TINT_DEEP = ${TINT_DEEP};
  const vec3 TINT_BASE = ${TINT_BASE};
  const vec3 TINT_LIGHT = ${TINT_LIGHT};
  const vec3 TINT_WARM = ${TINT_WARM};

  // Biome colours for the pack's greyscale grass and leaf masks.
${BIOME_GRASS_GLSL}
${BIOME_FOLIAGE_GLSL}

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vTile;
  varying float vWide;
  varying float vAo;
  varying float vLight;
  varying float vLayer;
  varying float vSky;
  varying float vBlock;
  varying float vRoughness;
  varying float vSpecular;
  varying float vViewDepth;

  // Same order as Three's RGBADepthPacking: red is most significant.
  const vec4 UNPACK_FACTORS = vec4(
    255.0 / 256.0,
    255.0 / (256.0 * 256.0),
    255.0 / (256.0 * 256.0 * 256.0),
    1.0 / (256.0 * 256.0 * 256.0 * 256.0)
  );

  float unpackDepth(vec4 value) {
    return dot(value, UNPACK_FACTORS);
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float valueNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 frac = fract(p);
    frac = frac * frac * (3.0 - 2.0 * frac);
    float a = hash12(cell);
    float b = hash12(cell + vec2(1.0, 0.0));
    float c = hash12(cell + vec2(0.0, 1.0));
    float d = hash12(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, frac.x), mix(c, d, frac.x), frac.y);
  }

  float shadowLookup(sampler2D map, mat4 matrix, vec3 world, vec3 normal, float bias) {
    vec4 shadowCoord = matrix * vec4(world, 1.0);
    vec3 projected = shadowCoord.xyz / max(0.0001, shadowCoord.w);
    if (projected.x < 0.002 || projected.x > 0.998 || projected.y < 0.002 || projected.y > 0.998) {
      return 1.0;
    }
    if (projected.z < 0.0 || projected.z > 1.0) return 1.0;

    float lit = 0.0;
    for (int y = -1; y <= 1; y += 1) {
      for (int x = -1; x <= 1; x += 1) {
        vec2 offset = vec2(float(x), float(y)) * uShadowTexel;
        float stored = unpackDepth(texture2D(map, projected.xy + offset));
        lit += projected.z - bias <= stored ? 1.0 : 0.0;
      }
    }
    return lit / 9.0;
  }

  void main() {
    float column = mod(vLayer, uAtlasColumns);
    float row = floor(vLayer / uAtlasColumns);
    vec2 tileOrigin = vec2(column * uAtlasCell + uAtlasPad, row * uAtlasCell + uAtlasPad);

    // Per-block orientation: quarter turns and a mirror, from the block hash.
    // Above the jitter bucket sit the biome index and the mask kind.
    float maskKind = floor(vTile / 16384.0 + 0.001);
    float restA = vTile - maskKind * 16384.0;
    float biomeId = floor(restA / 1024.0 + 0.001);
    float restB = restA - biomeId * 1024.0;
    float jitterBucket = floor(restB / 32.0 + 0.001);
    float rest = restB - jitterBucket * 32.0;
    float family = floor(rest / 8.0 + 0.001);
    float flags = rest - family * 8.0;
    float quarter = floor(flags + 0.001);
    vec2 local = fract(vUv);
    if (quarter > 0.5) local = vec2(local.y, 1.0 - local.x);
    if (quarter > 1.5) local = vec2(1.0 - local.x, 1.0 - local.y);
    if (quarter > 2.5) local = vec2(1.0 - local.y, local.x);
    if (flags > 3.5) local.x = 1.0 - local.x;
    local = clamp(local, vec2(0.0), vec2(0.9995));

    vec2 texel = tileOrigin + local * (uAtlasTile - 1.0) + 0.5;
    vec2 atlasUv = texel / vec2(uAtlasWidth, uAtlasHeight);

    vec4 sampleColor = texture2D(uAtlas, atlasUv);
    if (sampleColor.a < 0.35) discard;

    vec3 albedo = sampleColor.rgb;

    // The pack ships grass tops and oak leaves as grey masks. The bake sets
    // each mask to a linear mean of 0.25, so four times the mask is the full
    // biome colour and the mask keeps its own light and dark pixels.
    if (maskKind > 0.5) {
      float maskLuma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
      vec3 biomeColour = maskKind > 1.5 ? biomeFoliage(biomeId) : biomeGrass(biomeId);
      // The four variants of a mask tile are different noise draws, so the full
      // 4x stretch turns each block into its own bright or dark square. Pull
      // most of that detail back to the family mean: the field reads as one
      // surface, shaded by the smooth world-space field instead.
      albedo = biomeColour * mix(1.0, maskLuma * 4.0, 0.42);
    }

    // Slow meadow patches. Family 1 is turf, 2 is foliage, 3 is earth and
    // timber, so only the green surfaces take the full ramp.
    // Only a whisper of per-block variation is left; the field comes from the
    // smooth vWide noise, so no single block reads as its own square.
    float tint = clamp(vWide + (jitterBucket / 31.0 - 0.5) * 0.05, 0.0, 1.0);
    float tintStrength = family < 0.5 ? 0.0 : (family < 1.5 ? 0.13 : (family < 2.5 ? 0.1 : 0.07));
    vec3 tintColour = tint < 0.3333
      ? mix(TINT_DEEP, TINT_BASE, tint * 3.0)
      : (tint < 0.6667
        ? mix(TINT_BASE, TINT_LIGHT, (tint - 0.3333) * 3.0)
        : mix(TINT_LIGHT, TINT_WARM, (tint - 0.6667) * 3.0));
    // Pull only part of the way toward the ramp and add a soft light/dark
    // shift, so turf keeps its hue and gains patches, not new colours.
    albedo = mix(albedo, mix(albedo, tintColour, 0.55), tintStrength);
    albedo *= mix(0.95, 1.05, vWide);

    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float sky = clamp(vSky, 0.0, 1.0);
    float torch = clamp(vBlock, 0.0, 1.0);
    float glow = max(0.0, vLight - 1.0);
    float ao = mix(0.58, 1.0, vAo);

    // Wet ground: the top face darkens and cools while it rains. One uniform
    // and one multiply, so no block needs its own mesh.
    float upFace = smoothstep(0.55, 0.95, normal.y);
    albedo *= mix(1.0, 0.8, uWet * upFace);
    albedo = mix(albedo, albedo * vec3(0.88, 0.94, 1.05), uWet * upFace);

    float shadow = 1.0;
    if (uShadowStrength > 0.001 && uShadowCascadeCount > 0.5) {
      float ndlBias = 1.0 - max(dot(normal, uSunDir), 0.0);
      float bias = uShadowBias + ndlBias * 0.0018;
      if (vViewDepth < uShadowSplit0) {
        shadow = shadowLookup(uShadow0, uShadowMatrix0, vWorldPos + normal * 0.06, normal, bias);
      } else if (uShadowCascadeCount > 1.5 && vViewDepth < uShadowSplit1) {
        shadow = shadowLookup(uShadow1, uShadowMatrix1, vWorldPos + normal * 0.07, normal, bias);
      } else if (uShadowCascadeCount > 2.5) {
        shadow = shadowLookup(uShadow2, uShadowMatrix2, vWorldPos + normal * 0.08, normal, bias);
      }
      shadow = mix(1.0, shadow, uShadowStrength);
    }

    // Softer per-face directional term: the dark side keeps a little light and
    // the lit side is compressed, so wide flat faces read as one surface.
    float ndlRaw = dot(normal, uSunDir);
    float ndl = 0.14 + 0.86 * pow(max(ndlRaw, 0.0), 0.75);
    // Soft cloud shadow: slow drifting noise at about a tenth of the light, so
    // the meadow gets broad gentle shade and never straight bands.
    float cloudA = valueNoise(vWorldPos.xz * 0.011 + vec2(uTime * 0.006, uTime * 0.004));
    float cloudB = valueNoise(vWorldPos.xz * 0.027 - vec2(uTime * 0.004, uTime * 0.007) + 13.0);
    float cloudField = cloudA * 0.62 + cloudB * 0.38;
    float cloudShade = 1.0 - smoothstep(0.46, 0.86, cloudField) * 0.1;
    // KEY_GAIN and FILL_GAIN keep the light gentle: the sun colour and the
    // ambient arrive already scaled by the renderer, and a full key plus a full
    // fill blows the turf out to neon.
    const float KEY_GAIN = 0.63;
    const float FILL_GAIN = 0.6;
    vec3 sun = uSunColor * KEY_GAIN * ndl * shadow * cloudShade;
    float shadowFill = mix(0.68, 1.0, shadow);
    vec3 lit = albedo * (uAmbient * FILL_GAIN * shadowFill + sun) * (0.3 + 0.8 * sky) * ao;
    // Torch light: warm amber, and a falloff that dies by about five blocks.
    // The baked level runs 1 at the source to 0 at its edge, so the fifth power
    // keeps the near face bright and takes the far faces to the ambient dark
    // instead of washing them with one flat orange. The gain stays under 1.4 so
    // the stone keeps its own colour instead of clipping to the light's hue.
    float torchFall = pow(torch, 5.0);
    lit += albedo * uTorchColor * torchFall * (1.3 + uPackStyle * 0.08) * (0.6 + 0.4 * clamp(normal.y * 0.5 + 0.5, 0.0, 1.0));
    // Campfire point light: one distance falloff, no extra pass. The power
    // arrives already flickering from the renderer. It stays deeper orange than
    // the torch and reaches further, so the two lights never read the same.
    if (uFirePower > 0.001) {
      float fireDist = length(uFirePos - vWorldPos);
      float fireFall = uFirePower * (1.0 - smoothstep(1.5, 8.0, fireDist));
      lit += albedo * uFireColor * fireFall * 0.9 * (0.35 + 0.65 * clamp(normal.y * 0.5 + 0.5, 0.0, 1.0));
    }
    lit += albedo * uGlowColor * glow * uEmissive;

    // PBR-lite: one sun highlight, roughness controls the lobe.
    vec3 halfDir = normalize(uSunDir + viewDir);
    float specPower = mix(8.0, 96.0, 1.0 - clamp(vRoughness, 0.0, 1.0));
    float spec = pow(max(dot(normal, halfDir), 0.0), specPower) * clamp(vSpecular, 0.0, 1.0);
    lit += uSunColor * spec * (1.2 + uPackStyle * 0.35) * shadow * step(0.01, ndlRaw);

    // Flat / vibrant flattens the sky term and lifts the warm key.
    if (uPackStyle > 1.5 && uPackStyle < 2.5) {
      vec3 flatLit = albedo * (uAmbient * 0.9 + uSunColor * (0.48 * shadow + 0.12)) * mix(0.68, 1.0, vAo);
      lit = mix(flatLit, lit, 0.28);
    }

    vec3 color = lit;
    color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uSaturation);
    // Gentle around mid grey with a lifted toe: warm, never crushed.
    color = max(vec3(0.0), (color - 0.18) * uContrast + 0.18) * 1.02;

    if (uPosterize > 1.5) {
      vec3 quantized = floor(color * uPosterize + 0.5) / uPosterize;
      float amount = uPackStyle > 2.5 ? 1.0 : 0.35;
      color = mix(color, quantized, amount);
    }

    float fog;
    vec3 fogColor = uFogColor;
    if (uUnderwater > 0.5) {
      fog = smoothstep(0.4, 16.0, vViewDepth);
      fogColor = uWaterFogColor;
    } else {
      fog = smoothstep(uFogNear, uFogFar, vViewDepth);
    }
    color = mix(color, fogColor, fog);

    gl_FragColor = vec4(color, sampleColor.a);
  }
`;
