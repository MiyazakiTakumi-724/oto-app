// ゼロ依存の物理スプリング・ジェスチャー補助モジュール
// Apple「Designing Fluid Interfaces」の設計原則（中断可能・初速引き継ぎ・運動量予測・ゴム引き）に基づく

const prefersReduced = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 離した瞬間の速度から、慣性で止まるまでの移動距離を予測する（指数減衰モデル）
 * @param {number} velocityPxPerSec - 初速 (px/s)
 * @param {number} decelerationRate - 減衰率 (0.998: 標準、0.99: きびきび)
 * @returns {number} 予測移動距離 (px)
 */
export function project(velocityPxPerSec, decelerationRate = 0.998) {
  return ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
}

/**
 * 境界を超えたドラッグ量に対して、進むほど重くなるゴム引き抵抗を返す
 * @param {number} overshoot - 境界を超えた距離 (px)
 * @param {number} dimension - 基準サイズ (px)
 * @param {number} constant - 弾性係数 (既定 0.55)
 * @returns {number} 抵抗後の変位 (px)
 */
export function rubberband(overshoot, dimension, constant = 0.55) {
  const d = Math.max(1, dimension);
  return (overshoot * d * constant) / (d + constant * Math.abs(overshoot));
}

/**
 * 1フレーム分のスプリング物理計算（シンプレクティックオイラー 2サブステップ）
 * @param {{ value: number, velocity: number }} state
 * @param {number} target
 * @param {{ damping?: number, response?: number, dt?: number, precision?: number }} [opts]
 * @returns {{ value: number, velocity: number, done: boolean }}
 */
export function stepSpring(state, target, opts = {}) {
  const damping = opts.damping ?? 1.0;
  const response = Math.max(0.05, opts.response ?? 0.36);
  const dt = Math.min(0.032, Math.max(0.001, opts.dt ?? 1 / 60));
  const precision = opts.precision ?? 0.25;

  const omega = (2 * Math.PI) / response;
  const stiffness = omega * omega;
  const c = 2 * damping * omega;

  let v = state.value;
  let vel = state.velocity;
  const h = dt * 0.5;

  for (let i = 0; i < 2; i++) {
    const acc = stiffness * (target - v) - c * vel;
    vel += acc * h;
    v += vel * h;
  }

  const velTol = Math.max(1, precision * 4);
  if (Math.abs(target - v) < precision && Math.abs(vel) < velTol) {
    return { value: target, velocity: 0, done: true };
  }
  return { value: v, velocity: vel, done: false };
}

/**
 * 中断・再目標化・初速引き継ぎに対応した物理スプリングコントローラ
 */
export function createSpring({
  value = 0,
  damping = 1.0,
  response = 0.36,
  precision = 0.25,
  onUpdate,
  onComplete,
} = {}) {
  let curValue = value;
  let curVelocity = 0;
  let targetValue = value;
  let curDamping = damping;
  let curResponse = response;
  let completeCb = onComplete || null;
  let rafId = 0;
  let lastTime = 0;

  const cancel = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTime = 0;
  };

  const tick = (now) => {
    if (!lastTime) {
      lastTime = now;
      rafId = requestAnimationFrame(tick);
      return;
    }
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    const next = stepSpring(
      { value: curValue, velocity: curVelocity },
      targetValue,
      { damping: curDamping, response: curResponse, dt, precision },
    );
    curValue = next.value;
    curVelocity = next.velocity;
    onUpdate?.(curValue);

    if (next.done) {
      rafId = 0;
      lastTime = 0;
      const cb = completeCb;
      completeCb = onComplete || null;
      cb?.();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  return {
    get value() { return curValue; },
    get velocity() { return curVelocity; },
    get running() { return rafId !== 0; },

    set(v) {
      cancel();
      curValue = v;
      targetValue = v;
      curVelocity = 0;
      onUpdate?.(curValue);
    },

    stop() {
      cancel();
      curVelocity = 0;
    },

    to(target, opts = {}) {
      targetValue = target;
      if (opts.velocity !== undefined) curVelocity = opts.velocity;
      if (opts.damping !== undefined) curDamping = opts.damping;
      else curDamping = damping;
      if (opts.response !== undefined) curResponse = opts.response;
      else curResponse = response;
      completeCb = opts.onComplete ?? onComplete ?? null;

      if (prefersReduced()) {
        cancel();
        curValue = target;
        curVelocity = 0;
        onUpdate?.(curValue);
        const cb = completeCb;
        completeCb = onComplete || null;
        cb?.();
        return;
      }

      if (Math.abs(target - curValue) < precision && Math.abs(curVelocity) < Math.max(1, precision * 4)) {
        cancel();
        curValue = target;
        curVelocity = 0;
        onUpdate?.(curValue);
        const cb = completeCb;
        completeCb = onComplete || null;
        cb?.();
        return;
      }

      if (!rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(tick);
      }
    },
  };
}

/**
 * 直近 ~90ms のポインター移動履歴から速度 (px/s) を算出する
 */
export class VelocityTracker {
  constructor(windowMs = 90) {
    this.windowMs = windowMs;
    this.samples = [];
  }

  reset(t, x, y) {
    this.samples = [{ t, x, y }];
  }

  add(t, x, y) {
    this.samples.push({ t, x, y });
    const cutoff = t - this.windowMs;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }
  }

  velocity() {
    if (this.samples.length < 2) return { vx: 0, vy: 0 };
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const dtSec = Math.max(0.004, (last.t - first.t) / 1000);
    return {
      vx: (last.x - first.x) / dtSec,
      vy: (last.y - first.y) / dtSec,
    };
  }
}

/**
 * ユーザー操作直後のみ安全に軽い振動を鳴らす
 */
export function haptic(ms = 6) {
  if (
    typeof navigator !== 'undefined' &&
    navigator.vibrate &&
    navigator.userActivation?.hasBeenActive !== false
  ) {
    try {
      navigator.vibrate(ms);
    } catch {
      /* 非対応端末は無視 */
    }
  }
}
