/**
 * Separate translucent water pass. Animated waves, distorted normals,
 * shallow-to-deep turquoise/cobalt colour, animated shore foam, a sun glitter
 * and an approximate sky reflection. Submerged views tint and fog to deep water.
 */

export const WATER_VERTEX_SHADER = /* glsl */ `
  attribute float aSky;
  attribute float aBlock;
  attribute float aDepth;

  uniform float uTime;
  uniform float uWave;
  uniform float uWaterQuality;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vDepth;
  varying float vSky;
  varying float vBlock;
  varying float vViewDepth;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    float phase = world.x * 0.64 + world.z * 0.47;
    float amount = uWave * (uWaterQuality > 1.5 ? 1.0 : 0.55);
    float wave = sin(phase + uTime * 1.45) * 0.7 + sin(world.z * 1.1 - uTime * 1.1) * 0.3;
    world.y += wave * 0.032 * amount * clamp(normal.y, 0.0, 1.0);
    world.x += sin(phase * 0.8 + uTime * 0.9) * 0.012 * amount * (1.0 - abs(normal.y));
    world.z += cos(phase * 0.9 - uTime * 1.05) * 0.012 * amount;

    vec4 viewPosition = viewMatrix * world;
    vViewDepth = -viewPosition.z;
    vWorldPos = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vDepth = aDepth;
    vSky = aSky;
    vBlock = aBlock;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uShallow;
  uniform vec3 uMid;
  uniform vec3 uDeep;
  uniform vec3 uFoam;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform vec3 uTorchColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uUnderwater;
  uniform float uWave;
  uniform float uClarity;
  uniform float uReflection;
  uniform float uPackStyle;
  uniform float uPosterize;
  uniform float uSaturation;
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vDepth;
  varying float vSky;
  varying float vBlock;
  varying float vViewDepth;

  void main() {
    vec3 normal = normalize(vNormal);
    float ripple1 = sin(vWorldPos.x * 1.35 + uTime * 1.7);
    float ripple2 = cos(vWorldPos.z * 1.12 - uTime * 1.35);
    normal.x += ripple1 * 0.16 * uWave;
    normal.z += ripple2 * 0.16 * uWave;
    normal = normalize(normal);

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float depth = clamp(vDepth, 0.0, 12.0);
    float shallowMix = smoothstep(0.12, 1.35, depth);
    float deepMix = smoothstep(1.45, 4.4, depth);
    vec3 water = mix(uShallow, uMid, shallowMix);
    vec3 cobalt = uDeep * vec3(0.72, 0.82, 1.24) * 0.55;
    water = mix(water, cobalt, deepMix);
    water *= 1.22 * (0.74 + 0.26 * clamp(vSky, 0.0, 1.0));
    water += uTorchColor * clamp(vBlock, 0.0, 1.0) * 0.25;

    float ndl = max(dot(normal, uSunDir), 0.0);
    vec3 halfDir = normalize(uSunDir + viewDir);
    float sunSpec = pow(max(dot(normal, halfDir), 0.0), 460.0);
    float sparkle = smoothstep(0.985, 0.9995, sin(vWorldPos.x * 5.3 + uTime * 2.8) * cos(vWorldPos.z * 4.7 - uTime * 2.1)) * uWave;
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
    vec3 reflection = uSkyColor * (0.3 + fresnel * 0.62) * uReflection * 0.82;
    vec3 color = water + reflection + uSunColor * (sunSpec * 0.55 + sparkle * 0.1) * (0.4 + ndl);
    color += uAmbient * 0.08;

    // Shore foam: thin depth, animated streaks, strongest at grazing angles.
    float shore = 1.0 - smoothstep(0.05, 2.2, depth);
    float bands = smoothstep(0.22, 0.82, sin(vWorldPos.x * 2.3 + vWorldPos.z * 1.9 + uTime * 1.9) * 0.5 + 0.5);
    float foam = shore * (0.58 + bands * 0.42);
    color = mix(color, uFoam, foam * 0.96);

    float alpha = mix(0.88, 0.97, deepMix);
    alpha = mix(alpha, 0.62, shore * 0.38);
    alpha = mix(alpha, 0.96, uUnderwater);
    if (uClarity > 1.05) alpha *= 0.94;
    if (uUnderwater > 0.5) color = mix(color, uDeep * 0.72, 0.48);

    color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uSaturation);
    if (uPackStyle > 2.5) {
      float steps = max(4.0, uPosterize);
      color = floor(color * steps + 0.5) / steps;
    } else if (uPackStyle > 0.5 && uPackStyle < 1.5) {
      color = mix(color, floor(color * 18.0 + 0.5) / 18.0, 0.3);
    }

    float fog = uUnderwater > 0.5 ? smoothstep(0.5, 16.0, vViewDepth) : smoothstep(uFogNear, uFogFar, vViewDepth);
    color = mix(color, uFogColor, fog);
    alpha = mix(alpha, 1.0, fog * 0.7);

    gl_FragColor = vec4(color, alpha);
  }
`;
