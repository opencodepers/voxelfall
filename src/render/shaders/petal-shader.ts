/** Round, soft blossom petals as points. Colours come from the palette. */

export const PETAL_VERTEX_SHADER = /* glsl */ `
  uniform float uSize;
  varying float vFade;

  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vFade = smoothstep(28.0, 4.0, -view.z) * 0.7 + 0.3;
    gl_PointSize = uSize * (240.0 / max(1.0, -view.z));
    gl_Position = projectionMatrix * view;
  }
`;

export const PETAL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  varying float vFade;

  void main() {
    vec2 point = gl_PointCoord - 0.5;
    if (dot(point, point) > 0.2) discard;
    gl_FragColor = vec4(uColor, 0.85 * vFade);
  }
`;
