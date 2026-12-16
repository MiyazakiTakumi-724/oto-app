// アルバムジャケットから調和するアンビエント背景色とアクセント色を抽出する
// 抽出色は暗色背景上のテキストコントラスト（WCAG AA 4.5:1 以上）を常に満たすよう調整する

export const DEFAULT_ACCENT = { r: 255, g: 90, b: 95 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function srgbToLinear(c) {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

export function relativeLuminance({ r, g, b }) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h, s, l };
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

/**
 * 暗色背景上での白文字(#f5f5f7)と補助文字(#9e9ea8)のコントラストを保ちつつ
 * アンビエント背景色とアクセント色を導出する
 * @param {{ r: number, g: number, b: number }} raw
 */
export function clampForDarkBackdrop(raw) {
  const { h, s } = rgbToHsl(
    clamp(raw?.r ?? DEFAULT_ACCENT.r, 0, 255),
    clamp(raw?.g ?? DEFAULT_ACCENT.g, 0, 255),
    clamp(raw?.b ?? DEFAULT_ACCENT.b, 0, 255),
  );
  // 無彩色に近い画像はほのかに暖色/寒色を残しつつ彩度を抑える
  const bgSat = s < 0.08 ? 0.14 : clamp(s, 0.35, 0.72);
  const accentSat = s < 0.08 ? 0.25 : clamp(s, 0.52, 0.88);

  // 相対輝度 <= 0.036 を保証し、補助文字 (#9e9ea8) でも 4.5:1 以上を確保する
  let lo = 0.04;
  let hi = 0.28;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    if (relativeLuminance(hslToRgb(h, bgSat, mid)) <= 0.035) lo = mid;
    else hi = mid;
  }
  const bgRgb = hslToRgb(h, bgSat, lo);
  const deepRgb = hslToRgb(h, clamp(bgSat * 0.8, 0.1, 0.65), Math.max(0.035, lo * 0.45));
  const accentRgb = hslToRgb(h, accentSat, 0.62);

  return {
    bgRgb,
    deepRgb,
    accentRgb,
    bg: `rgb(${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b})`,
    bgDeep: `rgb(${deepRgb.r}, ${deepRgb.g}, ${deepRgb.b})`,
    accent: `rgb(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b})`,
    rgb: `${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}`,
  };
}

/**
 * 曲名などの文字列から決定論的で心地よい色を作る（CORS等で画像を読めないとき用）
 * @param {string} seed
 */
export function hashColor(seed = '') {
  const str = String(seed || 'oto');
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const h = ((hash >>> 0) % 360) / 360;
  return hslToRgb(h, 0.65, 0.52);
}

let sampleCanvas = null;
let sampleCtx = null;

/**
 * ジャケット画像要素から支配的な色を抽出してテーマオブジェクトを返す
 * @param {HTMLImageElement | null} imgEl
 * @param {string} [fallbackSeed]
 */
export function extractArtworkTheme(imgEl, fallbackSeed = '') {
  const src = imgEl?.currentSrc || imgEl?.src || '';
  const isDefaultSvg = !src || src.startsWith('data:image/svg+xml');
  if (!imgEl || !imgEl.complete || !imgEl.naturalWidth || isDefaultSvg) {
    return clampForDarkBackdrop(DEFAULT_ACCENT);
  }

  try {
    if (!sampleCanvas) {
      sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = 24;
      sampleCanvas.height = 24;
      sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    sampleCtx.clearRect(0, 0, 24, 24);
    sampleCtx.drawImage(imgEl, 0, 0, 24, 24);
    const { data } = sampleCtx.getImageData(0, 0, 24, 24);

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (max + min) / 510;
      if (l < 0.08 || l > 0.92) continue;
      const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
      const w = 0.25 + sat * 2.2;
      rSum += r * w;
      gSum += g * w;
      bSum += b * w;
      weightSum += w;
    }

    if (weightSum <= 0) {
      return clampForDarkBackdrop(fallbackSeed ? hashColor(fallbackSeed) : DEFAULT_ACCENT);
    }

    return clampForDarkBackdrop({
      r: Math.round(rSum / weightSum),
      g: Math.round(gSum / weightSum),
      b: Math.round(bSum / weightSum),
    });
  } catch {
    return clampForDarkBackdrop(fallbackSeed ? hashColor(fallbackSeed) : DEFAULT_ACCENT);
  }
}
