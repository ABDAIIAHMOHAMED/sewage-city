// Code-driven animation for the procedural turtle skeleton.
// Blends idle ↔ walk ↔ run ↔ airborne poses and damps every bone toward its target.

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const ANIMATED = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArm.L', 'foreArm.L', 'hand.L', 'upperArm.R', 'foreArm.R', 'hand.R', 'thigh.L', 'shin.L', 'foot.L', 'thigh.R', 'shin.R', 'foot.R', 'tail'];

export class TurtleAnimator {
  constructor(rig, { walkSpeed = 3.2, runSpeed = 6, monk = false } = {}) {
    this.rig = rig;
    // The Turtle Monk model is modelled with bent arms holding a staff: skip the rest-pose
    // elbow/wrist bends (they would tilt the staff) and soften the running arm bend.
    this.armRest = monk ? 0 : 1;
    this.armBend = monk ? 0.45 : 1;
    this.walkSpeed = walkSpeed;
    this.runSpeed = runSpeed;
    this.phase = 0;
    this.time = Math.random() * 100;
    this.air = 0;
    this.move = 0;
    this.blinkIn = 1 + Math.random() * 3;
    this.blink = 0;
    this.hipsBaseY = rig.bones.hips.position.y;
    this.target = Object.fromEntries(ANIMATED.map((n) => [n, { x: 0, y: 0, z: 0 }]));
  }

  update(dt, state = {}) {
    const { speed = 0, grounded = true, vy = 0 } = state;
    const b = this.rig.bones;
    const T = this.target;
    this.time += dt;
    const t = this.time;

    this.move = lerp(this.move, smooth(0.1, 1.2, speed), 1 - Math.exp(-dt * 8));
    this.air = lerp(this.air, grounded ? 0 : 1, 1 - Math.exp(-dt * (grounded ? 14 : 6)));
    const run = smooth(this.walkSpeed * 0.95, this.runSpeed, speed);
    const stride = lerp(1.25, 2.0, run); // meters per full gait cycle
    this.phase += (dt * Math.max(speed, 0.0)) / stride * Math.PI * 2;
    const p = this.phase;
    const m = this.move;
    const breath = Math.sin(t * 1.7);

    // ── idle pose ──
    const idle = {
      hips: { x: 0, y: 0, z: 0 },
      spine: { x: 0.03 + 0.015 * breath, y: 0, z: 0 },
      chest: { x: 0.01 * breath, y: 0, z: 0 },
      neck: { x: 0.06, y: 0, z: 0 },
      head: { x: -0.06 + 0.03 * Math.sin(t * 0.6), y: 0.45 * Math.sin(t * 0.23) * Math.sin(t * 0.11), z: 0.04 * Math.sin(t * 0.3) },
      'upperArm.L': { x: (0.06 + 0.02 * breath) * this.armRest + 0.02 * breath, y: 0, z: 0.14 * this.armRest },
      'foreArm.L': { x: -0.22 * this.armRest, y: 0, z: 0 },
      'hand.L': { x: -0.1 * this.armRest, y: 0, z: -0.05 * this.armRest },
      'upperArm.R': { x: (0.06 + 0.02 * breath) * this.armRest + 0.02 * breath, y: 0, z: -0.14 * this.armRest },
      'foreArm.R': { x: -0.22 * this.armRest, y: 0, z: 0 },
      'hand.R': { x: -0.1 * this.armRest, y: 0, z: 0.05 * this.armRest },
      'thigh.L': { x: -0.04, y: 0, z: 0.02 },
      'shin.L': { x: 0.08, y: 0, z: 0 },
      'foot.L': { x: -0.04, y: 0, z: 0 },
      'thigh.R': { x: -0.04, y: 0, z: -0.02 },
      'shin.R': { x: 0.08, y: 0, z: 0 },
      'foot.R': { x: -0.04, y: 0, z: 0 },
      tail: { x: 0.1, y: 0.12 * Math.sin(t * 0.9), z: 0 },
    };

    // ── locomotion ──
    const A = lerp(0.42, 0.78, run);
    const B = lerp(0.65, 1.35, run);
    const armA = lerp(0.32, 0.75, run);
    const lean = lerp(0.06, 0.24, run);
    const leg = (ph) => {
      const thigh = -Math.sin(ph) * A - 0.06 * run;
      const shin = 0.1 + B * Math.pow(Math.max(0, Math.cos(ph)), 1.3);
      const foot = -(thigh + shin) * 0.55 + 0.15 * Math.max(0, -Math.cos(ph)) * run;
      return { thigh, shin, foot };
    };
    const L = leg(p);
    const R = leg(p + Math.PI);
    const loco = {
      hips: { x: 0, y: Math.sin(p) * 0.09 * A, z: Math.cos(p) * 0.035 },
      spine: { x: lean, y: 0, z: 0 },
      chest: { x: 0.02, y: -Math.sin(p) * 0.13 * A, z: -Math.cos(p) * 0.02 },
      neck: { x: -lean * 0.55, y: 0, z: 0 },
      head: { x: -lean * 0.35 + 0.03 * Math.sin(p * 2), y: Math.sin(p) * 0.05, z: 0 },
      'upperArm.L': { x: Math.sin(p) * armA, y: 0, z: 0.16 * this.armRest },
      'foreArm.L': { x: (-lerp(0.3, 1.05, run) - Math.max(0, Math.sin(p)) * 0.3) * this.armBend, y: 0, z: 0 },
      'hand.L': { x: -0.15 * this.armRest, y: 0, z: -0.05 * this.armRest },
      'upperArm.R': { x: Math.sin(p + Math.PI) * armA, y: 0, z: -0.16 * this.armRest },
      'foreArm.R': { x: (-lerp(0.3, 1.05, run) - Math.max(0, Math.sin(p + Math.PI)) * 0.3) * this.armBend, y: 0, z: 0 },
      'hand.R': { x: -0.15 * this.armRest, y: 0, z: 0.05 * this.armRest },
      'thigh.L': { x: L.thigh, y: 0, z: 0.03 },
      'shin.L': { x: L.shin, y: 0, z: 0 },
      'foot.L': { x: L.foot, y: 0, z: 0 },
      'thigh.R': { x: R.thigh, y: 0, z: -0.03 },
      'shin.R': { x: R.shin, y: 0, z: 0 },
      'foot.R': { x: R.foot, y: 0, z: 0 },
      tail: { x: 0.2, y: Math.sin(p) * 0.35, z: 0 },
    };

    // ── airborne ──
    const rising = vy > 0 ? 1 : 0;
    const airPose = {
      hips: { x: 0, y: 0, z: 0 },
      spine: { x: 0.1, y: 0, z: 0 },
      chest: { x: 0, y: 0, z: 0 },
      neck: { x: -0.05, y: 0, z: 0 },
      head: { x: -0.1, y: 0, z: 0 },
      'upperArm.L': { x: -0.3, y: 0, z: 0.55 },
      'foreArm.L': { x: -0.7, y: 0, z: 0 },
      'hand.L': { x: 0, y: 0, z: 0 },
      'upperArm.R': { x: -0.3, y: 0, z: -0.55 },
      'foreArm.R': { x: -0.7, y: 0, z: 0 },
      'hand.R': { x: 0, y: 0, z: 0 },
      'thigh.L': { x: -0.7 + 0.2 * rising, y: 0, z: 0.05 },
      'shin.L': { x: 1.0, y: 0, z: 0 },
      'foot.L': { x: -0.2, y: 0, z: 0 },
      'thigh.R': { x: -0.25, y: 0, z: -0.05 },
      'shin.R': { x: 0.55, y: 0, z: 0 },
      'foot.R': { x: -0.1, y: 0, z: 0 },
      tail: { x: -0.2, y: 0, z: 0 },
    };

    const air = this.air;
    for (const name of ANIMATED) {
      const i = idle[name];
      const l = loco[name];
      const a = airPose[name];
      const tg = T[name];
      tg.x = lerp(lerp(i.x, l.x, m), a.x, air);
      tg.y = lerp(lerp(i.y, l.y, m), a.y, air);
      tg.z = lerp(lerp(i.z, l.z, m), a.z, air);
    }

    if (state.dead) {
      // limp, splayed pose (the body component lays the turtle on its back)
      Object.assign(T.head, { x: 0.35, y: 0.9, z: 0.3 });
      Object.assign(T.neck, { x: 0.3, y: 0.3, z: 0 });
      Object.assign(T.spine, { x: -0.1, y: 0, z: 0 });
      Object.assign(T.chest, { x: 0, y: 0, z: 0 });
      Object.assign(T['upperArm.L'], { x: -0.4, y: 0, z: 1.25 });
      Object.assign(T['upperArm.R'], { x: -0.2, y: 0, z: -1.1 });
      Object.assign(T['foreArm.L'], { x: -0.6, y: 0, z: 0 });
      Object.assign(T['foreArm.R'], { x: -0.9, y: 0, z: 0 });
      Object.assign(T['thigh.L'], { x: -0.5, y: 0, z: 0.35 });
      Object.assign(T['thigh.R'], { x: -0.9, y: 0, z: -0.3 });
      Object.assign(T['shin.L'], { x: 0.4, y: 0, z: 0 });
      Object.assign(T['shin.R'], { x: 0.9, y: 0, z: 0 });
      Object.assign(T.tail, { x: 0.5, y: 0, z: 0 });
    }

    const k = 1 - Math.exp(-dt * 16);
    for (const name of ANIMATED) {
      const bone = b[name];
      const tg = T[name];
      bone.rotation.x += (tg.x - bone.rotation.x) * k;
      bone.rotation.y += (tg.y - bone.rotation.y) * k;
      bone.rotation.z += (tg.z - bone.rotation.z) * k;
    }

    // vertical bob + crouch while running
    const bob = (Math.cos(p * 2) * 0.018 * (1 + run) - 0.025 * run) * m * (1 - air) + 0.006 * breath * (1 - m);
    b.hips.position.y += (this.hipsBaseY + bob - b.hips.position.y) * k;

    // blinking
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) {
      this.blink = 1;
      this.blinkIn = 2 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const closed = state.dead ? 1 : Math.sin(this.blink * Math.PI);
    for (const lid of this.rig.eyelids) {
      lid.upper.rotation.x = lerp(0.5, 1.45, closed);
      lid.lower.rotation.x = lerp(-0.3, -0.6, closed);
    }
  }
}
