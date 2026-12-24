import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

/** Sky dome. It mirrors itself below the horizon so the ground can reflect it. */
export function buildSky(radius: number) {
  const uniforms = {
    uTop: { value: new Color() },
    uMid: { value: new Color() },
    uHorizon: { value: new Color() },
    uSun: { value: new Color() },
    uSunDir: { value: new Vector3(0, 0, -1) },
    uSunSize: { value: 0 },
    uGlow: { value: 0 },
    uStars: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop, uMid, uHorizon, uSun, uSunDir;
      uniform float uSunSize, uGlow, uStars;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        d.y = abs(d.y);
        vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.2, d.y));
        c = mix(c, uTop, smoothstep(0.12, 0.62, d.y));
        float a = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
        c = mix(c, uSun, uGlow * exp(-a * 3.2) * 0.85);
        float edge = max(fwidth(a), 0.0008);
        c = mix(c, uSun * 1.25, (1.0 - smoothstep(uSunSize - edge, uSunSize + edge, a)) * step(0.0001, uSunSize));
        if (uStars > 0.0) {
          vec3 cell = floor(d * 190.0);
          float h = hash(cell);
          float r = length(fract(d * 190.0) - 0.5);
          c += uStars * step(0.9965, h) * (1.0 - smoothstep(0.05, 0.32, r)) * smoothstep(0.05, 0.35, d.y);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(radius, 48, 32), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
