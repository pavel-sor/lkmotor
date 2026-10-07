import * as THREE from 'three';

document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('newsFlameCanvas');
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // Вычисляем начальное соотношение сторон
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const aspect = width / height;

    const flameMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uResolution: { value: new THREE.Vector2(width, height) },
            uAspect: { value: aspect }
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            varying vec2 vUv;
            uniform float uTime;
            uniform vec2 uResolution;
            uniform float uAspect;

            // Псевдослучайный генератор из logo3d.js
            float hash(vec2 p) {
                p = fract(p * vec2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return fract(p.x * p.y);
            }

            // Плавный шум
            float noise(vec2 p) {
                vec2 i = floor(p);
                vec2 f = fract(p);
                vec2 u = f * f * (3.0 - 2.0 * f);
                return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                           mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
            }

            // Фрактальный шум (FBM) с вращением из logo3d.js
            float fbm(vec2 p) {
                float v = 0.0;
                float a = 0.5;
                vec2 shift = vec2(100.0);
                mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
                for (int i = 0; i < 5; ++i) {
                    v += a * noise(p);
                    p = rot * p * 2.0 + shift;
                    a *= 0.5;
                }
                return v;
            }

            void main() {
                vec2 uv = vUv;
                
                // Корректируем UV с учетом соотношения сторон для всей ширины
                vec2 st = uv;
                if (uAspect > 1.0) {
                    st.x *= uAspect;
                } else {
                    st.y /= uAspect;
                }

                // Линия зеркала (горизонт)
                float horizon = 0.999;
                bool isReflection = uv.y < horizon;
                
                // Зеркальное отражение по оси Y относительно линии горизонта
                float yNorm = isReflection ? (horizon - uv.y) : (uv.y - horizon);

                // Масштабирование координат на всю ширину (убран лишний срез по X)
                vec2 p = vec2(st.x * 2.0, yNorm * 2.5);

                // Скорость и направление потока пламени вверх
                float speed = uTime * 0.35;
                vec2 flow = vec2(0.0, -speed);
                
                // Вихревые искажения (FBM)
                vec2 q = vec2(fbm(p + flow), fbm(p + vec2(5.2, 1.3) + flow * 0.5));
                vec2 r = vec2(fbm(p + 4.0 * q + vec2(1.7, 9.2) + flow * 0.8),
                              fbm(p + 4.0 * q + vec2(8.3, 2.8) + flow * 0.6));
                
                float flame = fbm(p + 3.0 * r);

                // Затухание пламени
                flame *= exp(-yNorm * 1.5);
                flame = smoothstep(0.05, 0.7, flame);

                // Цветовая гамма из logo3d.js
                vec3 colDark = vec3(0.0, 0.25, 0.35); // Глубокий темно-бирюзовый
                vec3 colMid  = vec3(0.0, 0.9, 0.8);   // Насыщенный ярко-бирюзовый
                vec3 colCore = vec3(0.85, 1.0, 0.95); // Светлый мятно-белый для ядер

                vec3 color = mix(colDark, colMid, flame);
                color = mix(color, colCore, pow(flame, 3.2));

                // Эффект затухания зеркального пола снизу на всю ширину
                if (isReflection) {
                    color *= 0.35;
                    color *= smoothstep(0.0, horizon, uv.y);
                }

                gl_FragColor = vec4(color, 1.0);
            }
        `,
        transparent: true,
        depthWrite: false
    });

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flameMaterial);
    scene.add(plane);


    function animate(timestamp) {
        requestAnimationFrame(animate);
        // timestamp передается в миллисекундах от начала работы страницы, переводим в секунды
        const elapsedTime = timestamp * 0.001;
        flameMaterial.uniforms.uTime.value = elapsedTime * 0.3;
        renderer.render(scene, camera);
    }
    requestAnimationFrame(animate);

    // Обработка изменения размера с обновлением пропорций
    window.addEventListener('resize', () => {
        const newWidth = canvas.clientWidth;
        const newHeight = canvas.clientHeight;
        
        renderer.setSize(newWidth, newHeight, false);
        
        flameMaterial.uniforms.uResolution.value.set(newWidth, newHeight);
        flameMaterial.uniforms.uAspect.value = newWidth / newHeight;
    });
});