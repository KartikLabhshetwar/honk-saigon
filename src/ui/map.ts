import { CELL, lineAt, nodePos } from '../city';
import type { Place } from '../nav';
import type { Dot } from '../twist';

const REACH = 105;
const BELOW = 0.66;
/** How many streets on every side of the rider are drawn. */
const AROUND = 5;

/** Street map that turns with the rider: the way ahead is up, and its rim fades into the picture. */
export class StreetMap {
  private g: CanvasRenderingContext2D;
  private yaw = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  draw(me: Place, yaw: number, way: Place[], to: Place, color: string, dots: Dot[], dt: number) {
    const { g } = this;
    const { width: w, height: h } = g.canvas;
    const turn = yaw - this.yaw;
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (dt > 0 ? 1 - Math.exp(-dt * 7) : 1);
    const k = w / 2 / REACH;
    const c = Math.cos(this.yaw) * k;
    const s = Math.sin(this.yaw) * k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(-c, -s, s, -c, w / 2 + c * me.x - s * me.z, h * BELOW + s * me.x + c * me.z);
    g.lineCap = g.lineJoin = 'round';
    const stroke = (style: string, width: number) => {
      g.strokeStyle = style;
      g.lineWidth = width / k;
      g.stroke();
    };
    g.beginPath();
    const { x, z } = nodePos(lineAt(me.x), lineAt(me.z));
    const far = AROUND * CELL;
    for (let off = -far; off <= far; off += CELL) {
      g.moveTo(x + off, z - far);
      g.lineTo(x + off, z + far);
      g.moveTo(x - far, z + off);
      g.lineTo(x + far, z + off);
    }
    stroke('rgba(26,18,13,0.42)', 13);
    stroke('rgba(255,247,232,0.5)', 6);
    g.beginPath();
    for (const p of way) g.lineTo(p.x, p.z);
    g.lineTo(to.x, to.z);
    stroke('rgba(26,18,13,0.7)', 17);
    stroke(color, 9);
    g.beginPath();
    g.arc(to.x, to.z, 11 / k, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    stroke('rgba(26,18,13,0.85)', 5);
    for (const dot of dots) {
      g.beginPath();
      g.arc(dot.x, dot.z, 9 / k, 0, Math.PI * 2);
      g.fillStyle = dot.color;
      stroke('rgba(26,18,13,0.85)', 8);
      g.fill();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const fade = g.createRadialGradient(w / 2, h * 0.52, w * 0.28, w / 2, h * 0.52, w * 0.5);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, 'transparent');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = fade;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    g.translate(w / 2, h * BELOW);
    g.beginPath();
    for (const [x, y] of [[0, -21], [14, 15], [0, 7], [-14, 15]]) g.lineTo(x, y);
    g.closePath();
    g.fillStyle = '#fffaf0';
    g.strokeStyle = 'rgba(26,18,13,0.85)';
    g.lineWidth = 5;
    g.stroke();
    g.fill();
  }
}
