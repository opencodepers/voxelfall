/**
 * Final grade: saturation/contrast toward the references, pack dither,
 * vignette, film grain and the submerged tint. ACES tone mapping happens in
 * OutputPass after this pass.
 */

export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: [1, 1] },
    uAmount: { value: 0.03 },
    uVignette: { value: 0.2 },
    uSaturation: { value: 1.02 },
    uContrast: { value: 1.01 },
    uGrain: { value: 0.012 },
    uTime: { value: 0 },
    uUnderwater: { value: 0 },
    uUnderwaterColor: { value: null },
    uWarmColor: { value: null },
    uWarmMix: { value: 0 },
    uPosterize: { value: 0 },
    uPackStyle: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uAmount;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uGrain;
    uniform float uTime;
    uniform float uUnderwater;
    uniform vec3 uUnderwaterColor;
    uniform vec3 uWarmColor;
    uniform float uWarmMix;
    uniform float uPosterize;
    uniform float uPackStyle;

    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p + 19.19);
      return fract(p.x * p.y);
    }

    float bayer2(vec2 point) {
      point = floor(point);
      return fract(point.x * 0.5 + point.y * point.y * 0.75);
    }

    float bayer4(vec2 point) {
      return bayer2(point * 0.5) * 0.25 + bayer2(point);
    }

    void main() {
      vec2 uv = vUv;
      if (uUnderwater > 0.5) {
        uv += vec2(
          sin(uv.y * 22.0 + uTime * 1.9),
          cos(uv.x * 18.0 - uTime * 1.4)
        ) * 0.0013;
      }

      vec3 color = texture2D(tDiffuse, uv).rgb;
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);
      color = max(vec3(0.0), (color - 0.5) * uContrast + 0.5);

      float gradedLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float skyMask = smoothstep(0.45, 0.65, gradedLuma) * (1.0 - smoothstep(0.55, 0.75, color.g));
      color = mix(vec3(gradedLuma), color, 1.0 + skyMask * 0.6);

      float warmMask = smoothstep(0.12, 0.38, gradedLuma) * (1.0 - smoothstep(0.66, 0.9, gradedLuma));
      color = mix(color, uWarmColor, warmMask * uWarmMix * 0.4);

      // Split tone: cool in the shade, warm in the highlights, then a soft
      // shoulder and a lifted toe so nothing clips white or crushes black.
      float toneLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color *= mix(vec3(0.975, 0.99, 1.02), vec3(1.03, 1.0, 0.965), smoothstep(0.22, 0.72, toneLuma));
      color = color / (1.0 + max(color - 0.82, vec3(0.0)) * 0.5);
      color = max(color, vec3(0.0)) * 0.985 + vec3(0.012, 0.011, 0.009);

      if (uPosterize > 1.5 && uPackStyle > 2.5) {
        color = floor(color * uPosterize + 0.5) / uPosterize;
      }

      if (uUnderwater > 0.5) {
        color = mix(color, uUnderwaterColor, 0.34);
        color *= vec3(0.7, 0.9, 1.1);
      }

      float threshold = bayer4(gl_FragCoord.xy) - 0.5;
      color += threshold * uAmount;

      float grain = hash(gl_FragCoord.xy + vec2(uTime * 73.0, uTime * 41.0)) - 0.5;
      color += grain * uGrain;

      vec2 centered = vUv - 0.5;
      float edge = smoothstep(0.34, 0.92, length(centered));
      color *= 1.0 - uVignette * edge * (uUnderwater > 0.5 ? 1.7 : 1.0);

      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `,
};

export const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreen: { value: null },
    uIntensity: { value: 0.0 },
    uSunColor: { value: null },
    uAspect: { value: 1 },
    uDecay: { value: 0.92 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreen;
    uniform float uIntensity;
    uniform vec3 uSunColor;
    uniform float uAspect;
    uniform float uDecay;

    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uIntensity < 0.001) {
        gl_FragColor = base;
        return;
      }

      vec2 delta = (uSunScreen - vUv) * 0.072;
      vec2 coord = vUv;
      float illumination = 0.0;
      float weight = 1.0;
      for (int i = 0; i < 22; i += 1) {
        coord += delta;
        vec2 sampleUv = clamp(coord, vec2(0.0), vec2(1.0));
        vec3 sampleColor = texture2D(tDiffuse, sampleUv).rgb;
        float luma = dot(sampleColor, vec3(0.2126, 0.7152, 0.0722));
        illumination += max(luma - 0.62, 0.0) * weight;
        weight *= uDecay;
      }
      illumination /= 22.0;

      vec2 sunOffset = (vUv - uSunScreen) * vec2(uAspect, 1.0);
      float mask = smoothstep(0.95, 0.12, length(sunOffset));
      vec3 rays = uSunColor * illumination * uIntensity * 2.3 * mask;
      gl_FragColor = vec4(base.rgb + rays, base.a);
    }
  `,
};
