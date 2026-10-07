import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ==========================================
// 1. ИНИЦИАЛИЗАЦИЯ ШЕЙДЕРА БИРЮЗОВОГО ПЛАМЕНИ
// ==========================================
function initFlameShader() {
  const canvas = document.getElementById('flameCanvas');
  if (!canvas) return;

  const gl = canvas.getContext('webgl', { powerPreference: 'high-performance' });
  if (!gl) {
    console.warn('WebGL не поддерживается браузером для фона пламени');
    return;
  }

  const vsSource = `
    attribute vec2 a_position;
    void main() {
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `;

  const fsSource = `
    precision mediump float;
    uniform vec2 u_resolution;
    uniform float u_time;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      vec2 shift = vec2(100.0);
      mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
      for (int i = 0; i < 4; ++i) {
        v += a * noise(p);
        p = rot * p * 2.0 + shift;
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / u_resolution.xy;
      
      float horizon = 0.110;
      bool isReflection = uv.y < horizon;
      float yNorm = isReflection ? (horizon - uv.y) : (uv.y - horizon);
      vec2 p = vec2(uv.x * 3.5, yNorm * 3.2);

      float speed = u_time * 1.4;
      vec2 flow = vec2(0.0, -speed);
      
      vec2 q = vec2(fbm(p + flow), fbm(p + vec2(5.2, 1.3) + flow * 0.5));
      vec2 r = vec2(fbm(p + 4.0 * q + vec2(1.7, 9.2) + flow * 0.8),
                    fbm(p + 4.0 * q + vec2(8.3, 2.8) + flow * 0.6));
      
      float flame = fbm(p + 3.0 * r);
      flame *= exp(-yNorm * 2.2);
      flame = smoothstep(0.08, 0.7, flame);

      vec3 colDark = vec3(0.0, 0.25, 0.35);
      vec3 colMid  = vec3(0.0, 0.9, 0.8);
      vec3 colCore = vec3(0.85, 1.0, 0.95);

      vec3 color = mix(colDark, colMid, flame);
      color = mix(color, colCore, pow(flame, 3.2));

      if (isReflection) {
        color *= 0.35;
        color *= smoothstep(0.0, horizon, uv.y);
      }

      gl_FragColor = vec4(color, 1.0);
    }
  `;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }

  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vsSource));
  gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fsSource));
  gl.linkProgram(program);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  const posLocation = gl.getAttribLocation(program, 'a_position');
  gl.enableVertexAttribArray(posLocation);
  gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);

  const resLocation = gl.getUniformLocation(program, 'u_resolution');
  const timeLocation = gl.getUniformLocation(program, 'u_time');

  function resizeFlame() {
    const container = canvas.parentElement;
    const w = container ? container.clientWidth : window.innerWidth;
    const h = container ? container.clientHeight : window.innerHeight;
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  window.addEventListener('resize', resizeFlame);
  resizeFlame();

  function renderFlame(time) {
    gl.uniform2f(resLocation, canvas.width, canvas.height);
    gl.uniform1f(timeLocation, time * 0.0003);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    requestAnimationFrame(renderFlame);
  }
  requestAnimationFrame(renderFlame);
}

// ==========================================
// 2. ИНИЦИАЛИЗАЦИЯ THREE.JS С 3D-ЛОГОТИПОМ
// ==========================================
function createGradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createLinearGradient(25, 276, 256, 0);
  gradient.addColorStop(0.0, '#009b68');
  gradient.addColorStop(0.28, '#1d78c9');
  gradient.addColorStop(1.0, '#3584e4');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function init3DLogo() {
  const canvas = document.getElementById('logo3dCanvas');
  if (!canvas) return;

  const container = canvas.parentElement;
  const getWidth = () => (container ? container.clientWidth : window.innerWidth);
  const getHeight = () => (container ? container.clientHeight : window.innerHeight);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, getWidth() / getHeight(), 0.1, 1000);
  camera.position.set(0, 0, 15);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setSize(getWidth(), getHeight());
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
  scene.add(ambientLight);

  const frontLight = new THREE.DirectionalLight(0xffffff, 1.0);
  frontLight.position.set(0, 2, 8);
  scene.add(frontLight);

  const logoGroup = new THREE.Group();
  scene.add(logoGroup);

  const gradientMap = createGradientTexture();

  const loader = new GLTFLoader();
  loader.load(
    '/public/img/logo-3d.glb',
    (gltf) => {
      const model = gltf.scene;
      model.rotation.x = Math.PI / 2;

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);

      model.position.x = -center.x;
      model.position.y = -center.y;
      model.position.z = -center.z;

      model.traverse((child) => {
        if (child.isMesh && child.geometry) {
          const geo = child.geometry;
          const pos = geo.attributes.position;
          const uvArray = new Float32Array(pos.count * 2);

          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            uvArray[i * 2] = (x - box.min.x) / (box.max.x - box.min.x || 1.0);
            uvArray[i * 2 + 1] = (y - box.min.y) / (box.max.y - box.min.y || 1.0);
          }

          geo.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
          geo.attributes.uv.needsUpdate = true;

          child.material = new THREE.MeshStandardMaterial({
            map: gradientMap,
            metalness: 0.3,
            roughness: 0.15
          });
        }
      });

      const maxDim = Math.max(size.x, size.y, size.z);
      if (maxDim > 0) {
        const targetSize = 11.5;
        const scale = targetSize / maxDim;
        logoGroup.scale.set(scale, scale, scale);
      }

      logoGroup.rotation.x = 2.15;
      logoGroup.rotation.y = 2.80;
      logoGroup.position.y = 1.5;

      logoGroup.add(model);
    },
    undefined,
    (err) => {
      console.error('Ошибка загрузки модели /img/logo-3d.glb:', err);
    }
  );

  function animate() {
    requestAnimationFrame(animate);
    if (logoGroup) {
      logoGroup.rotation.z -= 0.005;
    }
    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener('resize', () => {
    const w = getWidth();
    const h = getHeight();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
}

// Запуск шейдера и 3D-модели через requestIdleCallback для разгрузки процессора
function initAll() {
  initFlameShader();
  init3DLogo();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    if ('requestIdleCallback' in window) {
      requestIdleCallback(() => { initAll(); }, { timeout: 1500 });
    } else {
      setTimeout(() => { initAll(); }, 400);
    }
  });
} else {
  initAll();
}