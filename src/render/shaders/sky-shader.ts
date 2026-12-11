/**
 * Atmospheric sky dome: sun-height gradient, horizon haze, sun and moon,
 * two scrolling cloud layers with golden-hour tint, stars and four pack looks.
 */

export const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDirection;

  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uCloudColor;
  uniform vec3 uStarColor;
  uniform vec3 uMoonColor;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uNight;
  uniform float uSunset;
  uniform float uTime;
  uniform float uStyle;
  uniform float uCloudCover;
  uniform float uCloudSpeed;
  uniform float uVividness;

  varying vec3 vDirection;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 4; i += 1) {
      value += noise(p) * amplitude;
      p *= 2.04;
      amplitude *= 0.5;
    }
    return value;
  }

  vec3 quantize(vec3 color, float steps) {
    return floor(color * steps + 0.5) / steps;
  }

  void main() {
    vec3 direction = normalize(vDirection);
    float height = max(direction.y, 0.0);
    // Three stops, not two: a straight cream-to-blue lerp goes grey in the
    // middle. The cream hugs the horizon, a pale warm blue takes the middle
    // and the deeper blue sits overhead.
    float h = clamp(height, 0.0, 1.0);
    vec3 lowSky = mix(uHorizon, uZenith, 0.75);
    vec3 sky = mix(mix(uHorizon, lowSky, smoothstep(0.0, 0.1, h)), uZenith, smoothstep(0.1, 0.6, h));

    // Wide warm band, not a hard line: the cream horizon reaches about thirty
    // degrees up and fades into the blue without an edge.
    float band = pow(1.0 - clamp(height, 0.0, 1.0), 2.4);
    sky = mix(sky, mix(uHorizon, uSunColor, 0.1 + uSunset * 0.3), band * (0.32 + uSunset * 0.4));

    float sunDot = max(dot(direction, uSunDir), 0.0);
    float disc = smoothstep(0.9989, 0.99945, sunDot);
    // A broad halo near the sun ties the sky to the directional light.
    float glow = pow(sunDot, 3.5) * 0.09 + pow(sunDot, 18.0) * 0.15 * (0.5 + uSunset) + pow(sunDot, 150.0) * 0.3;
    sky += uSunColor * (disc * 1.9 + glow) * (1.0 - uNight * 0.65);
    sky += uMoonColor * disc * 0.85 * (1.0 - uNight);

    // A readable moon opposite the sun at night.
    float moonDot = max(dot(direction, uMoonDir), 0.0);
    float moonDisc = smoothstep(0.99905, 0.99946, moonDot);
    float moonGlow = pow(moonDot, 80.0) * 0.2;
    sky += uMoonColor * (moonDisc * 2.2 + moonGlow) * uNight;

    // Two projected cloud planes: broad low cloud and smaller high wisps.
    if (direction.y > 0.006) {
      vec2 planeUv = direction.xz / (direction.y + 0.2);
      vec2 drift = vec2(uTime * 0.0037, uTime * 0.0013) * uCloudSpeed;
      if (uStyle > 0.5 && uStyle < 1.5) {
        planeUv += vec2(noise(planeUv * 0.5 + uTime * 0.006), noise(planeUv * 0.5 - uTime * 0.004)) * 0.22;
      }
      if (uStyle > 2.5) planeUv = floor(planeUv * 22.0) / 22.0;
      // Blocky puffs: a coarse cell field shapes the low cloud, while the
      // smooth field keeps the edges soft instead of pixel-hard.
      vec2 puffUv = floor(planeUv * 13.0) / 13.0;
      float lowCloud = mix(fbm(planeUv * 0.9 + drift), fbm(puffUv * 0.9 + drift), 0.45);
      // A second, bigger cell layer sits under the low cloud and gives it depth.
      vec2 turned = vec2(planeUv.x * 0.8 - planeUv.y * 0.6, planeUv.x * 0.6 + planeUv.y * 0.8);
      vec2 baseUv = floor(turned * 5.0) / 5.0;
      float baseCloud = fbm(baseUv * 0.55 + drift * 0.7 + 7.3);
      float highCloud = fbm(planeUv * 1.55 - drift * 1.7 + 4.1);
      float cutLow = mix(0.68, 0.52, uCloudCover);
      float coverageLow = smoothstep(cutLow, cutLow + 0.08, lowCloud);
      float coverageHigh = smoothstep(0.61, 0.76, highCloud) * 0.55;
      // Ramp the cloud in over the first degrees instead of clipping it into a
      // hard band across the sky.
      coverageLow *= smoothstep(0.0, 0.22, direction.y) * (1.0 - smoothstep(0.7, 0.99, direction.y));
      coverageHigh *= smoothstep(0.05, 0.2, direction.y) * (1.0 - smoothstep(0.5, 0.9, direction.y));
      coverageLow *= mix(1.0, 0.62, uNight);
      coverageHigh *= mix(1.0, 0.5, uNight);
      float sunGap = smoothstep(0.86, 0.985, sunDot);
      coverageLow *= 1.0 - sunGap * 0.72;
      coverageHigh *= 1.0 - sunGap * 0.55;
      float coverageBase = smoothstep(cutLow + 0.06, cutLow + 0.1, baseCloud);
      coverageBase *= smoothstep(0.0, 0.18, direction.y) * (1.0 - smoothstep(0.6, 0.95, direction.y));
      coverageBase *= mix(1.0, 0.55, uNight) * (1.0 - sunGap * 0.6);

      // Bright warm cloud, not grey smoke: the base sits high and the bank
      // near the horizon keeps the cream of the sky instead of going brown.
      vec3 cloudLight = uCloudColor * (0.88 + 0.26 * smoothstep(cutLow, cutLow + 0.22, lowCloud));
      cloudLight = mix(cloudLight, uSunColor, uSunset * 0.5 * (1.0 - direction.y));
      cloudLight *= mix(1.0, uNight, 0.82);
      cloudLight = mix(cloudLight, uHorizon, (1.0 - smoothstep(0.0, 0.12, direction.y)) * 0.22);
      // Light the puffs from the sun side: the half of the sky nearer the sun
      // is brighter and warmer, the far side keeps a cool shade.
      float sunSide = dot(direction, uSunDir);
      cloudLight *= 0.98 + 0.16 * smoothstep(-0.3, 0.95, sunSide);
      cloudLight = mix(cloudLight, uSunColor, smoothstep(0.4, 1.0, sunSide) * (0.14 + uSunset * 0.18));
      sky = mix(sky, cloudLight * 0.94, coverageBase * 0.3);
      sky = mix(sky, cloudLight, coverageLow * 0.7);
      sky = mix(sky, cloudLight * 1.04, coverageHigh * 0.35);
    }

    // Stars: clipped at the horizon, hidden by day and by thick cloud.
    float starFade = smoothstep(0.3, 0.8, uNight);
    if (starFade > 0.02) {
      vec3 cell = floor(direction * (uStyle > 2.5 ? 150.0 : 230.0));
      float star = step(0.9972, hash(cell.xy + cell.z * 17.0));
      float twinkle = 0.6 + 0.4 * sin(uTime * 1.6 + hash(cell.yz) * 30.0);
      star *= smoothstep(0.02, 0.25, direction.y);
      sky += uStarColor * star * twinkle * starFade;
    }

    sky += uSunColor * uSunset * pow(1.0 - clamp(height, 0.0, 1.0), 5.0) * 0.11;
    sky = mix(vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))), sky, uVividness);

    if (uStyle > 0.5 && uStyle < 1.5) {
      sky = mix(sky, quantize(sky, 26.0), 0.35);
    } else if (uStyle > 2.5) {
      sky = quantize(sky, 9.0);
    }

    gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
  }
`;
