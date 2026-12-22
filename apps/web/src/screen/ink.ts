import { gsap } from "gsap";
import {
  Geometry,
  Mesh,
  RenderTexture,
  Shader,
  Sprite,
  UniformGroup,
} from "pixi.js";
import type { Renderer } from "pixi.js";

import * as Motion from "./motion.ts";

const vertex = `#version 300 es
in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const fragment = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 finalColor;

uniform float uTime;
uniform float uPulse;
uniform vec2 uCenter;
uniform vec2 uSize;

float grain(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

vec3 inkColor(float v) {
  vec3 night = vec3(0.10, 0.06, 0.20);
  vec3 violet = vec3(0.25, 0.14, 0.48);
  vec3 plum = vec3(0.47, 0.16, 0.45);
  vec3 coral = vec3(0.76, 0.28, 0.27);
  vec3 sand = vec3(0.78, 0.49, 0.30);

  if (v < 0.30) return mix(night, violet, v / 0.30);
  if (v < 0.58) return mix(violet, plum, (v - 0.30) / 0.28);
  if (v < 0.80) return mix(plum, coral, (v - 0.58) / 0.22);
  return mix(coral, sand, (v - 0.80) / 0.20);
}

void main() {
  float scale = max(uSize.x, uSize.y);
  vec2 p = (vUv - 0.5) * uSize / scale * 3.2;

  vec2 fromCenter = (vUv - uCenter) * uSize / scale;
  float distanceToCenter = length(fromCenter);
  float ring = exp(-pow((distanceToCenter - uPulse * 0.7) * 7.0, 2.0));
  float push = ring * (1.0 - uPulse) * step(0.001, uPulse);
  p += normalize(fromCenter + 0.0001) * push * 0.22;

  // Un remolino descentrado y luego vetas cada vez más finas.
  float angle = 4.2 * exp(-length(p - vec2(-0.4, 0.2)) * 0.8) + uTime * 0.03;
  p = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p;

  for (int i = 1; i < 6; i++) {
    float n = float(i);
    p.x += 0.75 / n * sin(n * 1.35 * p.y + uTime * 0.10 + n * 1.7);
    p.y += 0.75 / n * cos(n * 1.20 * p.x - uTime * 0.08 + n * 2.3);
  }

  // Onda triangular: reparte por igual los colores, sin manchas planas.
  float v = acos(cos(p.x * 2.0 + 1.6 * cos(p.y * 1.3))) / 3.14159;
  v = pow(v, 1.15) * 0.98;

  float bands = v * 11.0;
  float edge = fwidth(bands) * 1.2;
  float stepped = (floor(bands) + smoothstep(1.0 - edge, 1.0, fract(bands))) / 11.0;

  vec3 color = inkColor(clamp(stepped, 0.0, 1.0));
  color += push * 0.12;
  color *= 0.94 + 0.09 * grain(floor(gl_FragCoord.xy / 1.5));
  color *= 1.0 - 0.32 * pow(length(vUv - 0.5) * 1.3, 2.0);

  finalColor = vec4(color, 1.0);
}
`;

/** Lo que corre la tinta: que se vea fluir sin quitar ojo a las cartas. */
const FLOW = 1.5;

/** Más píxeles que en una pantalla de 1920 × 1080 no se notan en la tinta. */
const MOST_PIXELS = 1920 * 1080;

/** Un fotograma más largo que esto ya se nota: menos de unos 45 por segundo. */
const SLOW = 1 / 45;

/** Fotogramas que se miran antes de decidir que la pantalla va lenta. */
const SAMPLE = 90;

const LEAST_DENSITY = 0.5;

/**
 * El fondo de tinta, pintado en cada fotograma. Va en una textura aparte, a un
 * píxel por punto como mucho: es lo más caro de la pantalla. Si aun así va
 * lento, pierde detalle antes que fotogramas.
 */
export const make = (renderer: Renderer) => {
  const ink = new UniformGroup({
    uCenter: { type: "vec2<f32>", value: new Float32Array([0.5, 0.5]) },
    uPulse: { type: "f32", value: 0 },
    uSize: { type: "vec2<f32>", value: new Float32Array([1, 1]) },
    uTime: { type: "f32", value: 20 },
  });

  const shader = Shader.from({
    gl: { fragment, vertex },
    resources: { ink },
  });

  const mesh = new Mesh({
    geometry: new Geometry({
      attributes: { aPosition: [-1, -1, 1, -1, 1, 1, -1, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    }),
    shader,
  });

  const values = ink.uniforms;
  const canvas = RenderTexture.create({ height: 1, width: 1 });
  const sprite = new Sprite(canvas);

  let width = 1;
  let height = 1;
  let density = 1;
  let watched = 0;
  let elapsed = 0;

  const paint = () => {
    renderer.render({ container: mesh, target: canvas });
  };

  const fit = () => {
    const scale =
      density * Math.min(1, Math.sqrt(MOST_PIXELS / (width * height)));

    canvas.resize(Math.ceil(width * scale), Math.ceil(height * scale));
    sprite.setSize(width, height);
  };

  const easeIfSlow = (seconds: number) => {
    watched += 1;
    elapsed += seconds;

    if (watched < SAMPLE) {
      return;
    }

    if (elapsed / watched > SLOW && density > LEAST_DENSITY) {
      density = Math.max(LEAST_DENSITY, density * 0.7);
      fit();
    }

    watched = 0;
    elapsed = 0;
  };

  return {
    advance: (seconds: number) => {
      if (Motion.isReduced()) {
        return;
      }

      values.uTime += seconds * FLOW;
      easeIfSlow(seconds);
      paint();
    },
    /** Una onda en la tinta desde donde cae la carta. */
    pulse: (x: number, y: number) => {
      if (Motion.isReduced()) {
        return;
      }

      values.uCenter.set([x, y]);
      gsap.fromTo(
        values,
        { uPulse: 0.02 },
        { duration: 0.9, ease: "power2.out", overwrite: true, uPulse: 1 }
      );
    },
    resize: (nextWidth: number, nextHeight: number) => {
      width = nextWidth;
      height = nextHeight;
      values.uSize.set([width, height]);
      fit();
      paint();
    },
    sprite,
  };
};
