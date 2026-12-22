import * as THREE from 'three/webgpu';
import './style.css';
import { buildCity, nodePos } from './city';
import { Bike, Input } from './bike';
import { Traffic } from './traffic';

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
const input = new Input();
const bike = new Bike(scene);
const traffic = new Traffic(scene, 72, 8);
bike.reset(nodePos(4, 4).add(new THREE.Vector3(-3, 0, 10)), 0);
bike.updateCamera(camera, 0, true);

const timer = new THREE.Timer();
renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.05);
  bike.update(dt, input, 9);
  traffic.update(dt, bike);
  traffic.collide(bike);
  if (input.takeHonk()) traffic.honk(bike);
  bike.updateCamera(camera, dt);
  sun.target.position.copy(bike.pos);
  sun.position.set(bike.pos.x + 45, 110, bike.pos.z + 30);
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

if (import.meta.env.DEV) Object.assign(window, { game: { bike, traffic, camera, renderer } });
