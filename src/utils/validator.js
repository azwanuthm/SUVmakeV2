import { PARAM_LIMITS } from '../config/limits.js';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function sanitizeParams(raw) {
  const p = { ...raw };

  for (const [key, lim] of Object.entries(PARAM_LIMITS)) {
    if (typeof p[key] === 'number' && !Number.isNaN(p[key])) {
      p[key] = clamp(p[key], lim.min, lim.max);
    }
  }

  const wb = p.L * p.wheelbaseRatio;
  const maxWheelD = Math.min(880, wb * 0.34, p.H * 0.52);
  p.wheelArchDiameter = Math.min(p.wheelArchDiameter, maxWheelD);
  p.wheelArchDepth = Math.min(p.wheelArchDepth, p.W * 0.22);

  const maxHoodPlusRoof = 0.78;
  if (p.hoodRatio + p.roofRatio > maxHoodPlusRoof) {
    const excess = p.hoodRatio + p.roofRatio - maxHoodPlusRoof;
    p.roofRatio = Math.max(0.20, p.roofRatio - excess);
  }

  const minBeltHeight = Math.max(p.hg + 360, p.wheelArchDiameter * 0.78);
  const minBeltRatio = minBeltHeight / p.H;
  if (p.beltlineRatio < minBeltRatio) {
    p.beltlineRatio = Math.min(0.68, minBeltRatio);
  }

  const maxNoseRatio = p.beltlineRatio - 0.04;
  if (p.noseHeightRatio > maxNoseRatio) {
    p.noseHeightRatio = Math.max(0.36, maxNoseRatio);
  }

  return p;
}
