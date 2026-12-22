// Bildverarbeitung: Szene mit Kantenglättung rendern → weiche Schatten in Ecken (AO aus der Tiefe,
// halbe Auflösung) → Leuchten → Tonwerte. AO nutzt nur die Tiefe, damit Gras und Blätter stimmen.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const TIEFE = `
  uniform sampler2D tDepth; uniform vec2 nf;
  float linear(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x)); }`;

export function erzeugeBild(renderer, scene, camera, { ao = true, bloom = true } = {}) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const aoRt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, depthBuffer: false });
  const uniforms = {
    tDepth: { value: rt.depthTexture }, nf: { value: new THREE.Vector2(camera.near, camera.far) },
    proj: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() },
  };
  const aoQuad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: `varying vec2 vUv; uniform vec2 proj; uniform vec2 px; ${TIEFE}
      vec3 pos(vec2 uv){ uv = (floor(uv * 2.0 / px) + 0.5) * px * 0.5; float z = linear(uv); return vec3((uv * 2.0 - 1.0) * proj * z, -z); }
      void main(){
        vec3 p = pos(vUv);
        if (-p.z > 90.0) { gl_FragColor = vec4(1.0); return; }
        vec3 r = pos(vUv + vec2(px.x, 0.0)) - p, l = p - pos(vUv - vec2(px.x, 0.0));
        vec3 u = pos(vUv + vec2(0.0, px.y)) - p, d = p - pos(vUv - vec2(0.0, px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float rot = 6.2832 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
        float radius = 0.75, occ = 0.0;
        for (int i = 0; i < 14; i++) {
          float k = (float(i) + 0.5) / 14.0, a = rot + float(i) * 2.39996;
          vec2 o = vec2(cos(a), sin(a)) * k * radius / (-p.z * proj);
          vec3 v = pos(vUv + clamp(o, -0.12, 0.12)) - p;
          float len = length(v);
          occ += max(0.0, dot(v / max(len, 1e-4), n) - 0.12) * (1.0 - smoothstep(radius * 0.6, radius * 1.6, len));
        }
        float f = 1.0 - smoothstep(50.0, 90.0, -p.z);
        gl_FragColor = vec4(vec3(1.0 - f * min(1.0, occ / 14.0 * 2.1)), 1.0);
      }`,
  }));

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  const mische = new ShaderPass(new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tScene: { value: rt.texture }, tAo: { value: aoRt.texture }, tDepth: uniforms.tDepth, nf: uniforms.nf, px: uniforms.px, an: { value: ao ? 1 : 0 } },
    vertexShader: VERT,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tScene, tAo; uniform vec2 px; uniform float an; ${TIEFE}
      void main(){
        vec4 c = texture2D(tScene, vUv);
        float z = linear(vUv), sum = 0.0, w = 0.0;
        for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
          vec2 uv = vUv + vec2(float(x), float(y)) * px;
          float k = 1.0 / (0.02 + abs(linear(uv) - z) / (0.02 * z + 0.05));
          sum += texture2D(tAo, uv).r * k; w += k;
        }
        float ao = mix(1.0, sum / w, an);
        // farbige statt grauer Verschattung (wirkt satter)
        c.rgb *= mix(vec3(0.20, 0.16, 0.34), vec3(1.0), ao);
        gl_FragColor = vec4(min(c.rgb, vec3(12.0)), 1.0);
      }`,
  }), 'tDiffuse');
  mische.uniforms.tScene.value = rt.texture; // ShaderPass übernimmt das Material direkt
  composer.addPass(mische);
  const glow = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.55, 1.05);
  glow.enabled = bloom;
  composer.addPass(glow);
  composer.addPass(new OutputPass());
  return {
    setSize(w, h) {
      rt.setSize(w, h);
      aoRt.setSize(w >> 1, h >> 1);
      uniforms.px.value.set(2 / w, 2 / h);
      composer.setPixelRatio(1);
      composer.setSize(w, h);
    },
    render() {
      const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      uniforms.proj.value.set(t * camera.aspect, t);
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      this.info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
      if (ao) { renderer.setRenderTarget(aoRt); aoQuad.render(renderer); }
      renderer.setRenderTarget(null);
      composer.render();
    },
  };
}
