import * as THREE from 'three/webgpu';
import './style.css';
import { buildCity } from './city';

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.querySelector('#app')!.appendChild(renderer.domElement);

const SKY = 0xf0b98d;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 50, 210);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
scene.add(new THREE.HemisphereLight(0xfff0d8, 0x5a5560, 1.7));
const sun = new THREE.DirectionalLight(0xffd6a0, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
scene.add(sun, sun.target);

buildCity(scene);

let t = 0;
renderer.setAnimationLoop(() => {
  t += 1 / 60;
  camera.position.set(Math.sin(t * 0.1) * 120, 55, Math.cos(t * 0.1) * 120);
  camera.lookAt(0, 0, 0);
  sun.target.position.set(0, 0, 0);
  sun.position.set(60, 110, 40);
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
