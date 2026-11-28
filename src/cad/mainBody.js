import { deg2rad, lerp, clamp, smoothstep, buildMirroredLoftGeometry } from './geometryUtils.js';
import { evaluateWheelArchHeight } from './wheelArch.js';

/**
 * V2 Organic Automotive SUV Profile Evaluator:
 *  - Plan-view longitudinal bow (curved front nose, wrap-around windshield, curved tailgate)
 *  - Smooth C1/C2 blended side silhouette (no sharp polygonal kinks)
 *  - Superellipse fender/hood/roof shoulder roll
 *  - Crease-free wheel arch cutout transitions
 */
export function createSUVProfileEvaluator(p) {
  const L = p.L;
  const W = p.W;
  const H = p.H;
  const hg = p.hg;
  const halfWBase = W / 2;

  const wb = L * p.wheelbaseRatio;
  const frontOverhang = (L - wb) * p.frontOverhangShare;
  const xFrontAxle = frontOverhang;
  const xRearAxle = frontOverhang + wb;
  const archR = p.wheelArchDiameter / 2;

  // Longitudinal landmarks (0 = front tip, L = rear tip)
  const noseH = H * p.noseHeightRatio;
  const grilleDx = Math.max(40, (noseH - hg) / Math.tan(deg2rad(p.grilleTilt)));
  const xNoseTop = Math.min(L * 0.13, grilleDx);

  const xA_base = L * p.hoodRatio;
  const yHoodEnd = Math.min(
    H * p.beltlineRatio + 12,
    noseH + Math.max(0, xA_base - xNoseTop) * Math.tan(deg2rad(p.hoodAngle))
  );

  const windshieldH = Math.max(220, H - yHoodEnd);
  const wsDxRaw = windshieldH / Math.tan(deg2rad(p.windshieldAngle));
  const xA_top = Math.min(L * 0.56, xA_base + wsDxRaw);

  const xD_top = Math.min(L * 0.93, Math.max(xA_top + L * 0.16, xA_top + L * p.roofRatio));

  const yBeltFront = H * p.beltlineRatio;
  const yBeltRear = Math.min(H - 180, yBeltFront + (L * 0.7) * Math.tan(deg2rad(p.beltlineRake)));
  const rearGlassH = Math.max(180, H - yBeltRear);
  const rearGlassDx = rearGlassH / Math.tan(deg2rad(p.rearGlassAngle));
  const xTailBelt = Math.min(L - 25, xD_top + rearGlassDx);

  // Plan-view bow magnitudes (mm) — eliminates flat front/rear walls!
  const frontBowMag = lerp(220, 105, p.edgeSharpness) * (0.7 + p.frontTaper * 2.2);
  const wsBowMag = lerp(135, 70, p.edgeSharpness);
  const rearBowMag = lerp(175, 80, p.edgeSharpness) * (0.7 + p.rearTaper * 2.0);

  function getBeltlineY(x) {
    const t = clamp((x - xA_base) / Math.max(1, L - xA_base), 0, 1);
    return lerp(yBeltFront, yBeltRear, t);
  }

  function getBottomY(x) {
    let y = hg;
    const frontCutStart = Math.max(120, xFrontAxle - archR * 0.92);
    if (x < frontCutStart) {
      const dist = frontCutStart - x;
      const t = dist / Math.max(1, frontCutStart);
      y = Math.max(y, hg + dist * Math.tan(deg2rad(p.approachAngle)) * 0.72 + t * t * 35);
    }
    const rearCutStart = Math.min(L - 120, xRearAxle + archR * 0.92);
    if (x > rearCutStart) {
      const dist = x - rearCutStart;
      const t = dist / Math.max(1, L - rearCutStart);
      y = Math.max(y, hg + dist * Math.tan(deg2rad(p.departureAngle)) * 0.68 + t * t * 28);
    }
    return Math.min(y, noseH - 90);
  }

  function rawTopY(x) {
    if (x <= xNoseTop) {
      const t = clamp(x / Math.max(1, xNoseTop), 0, 1);
      // Rounded bullnose front bumper profile
      return lerp(getBottomY(0) + 55, noseH, Math.pow(t, 0.52));
    } else if (x <= xA_base) {
      const t = (x - xNoseTop) / Math.max(1, xA_base - xNoseTop);
      const hoodCrown = Math.sin(t * Math.PI) * lerp(32, 12, p.edgeSharpness);
      return lerp(noseH, yHoodEnd, t) + hoodCrown;
    } else if (x <= xA_top) {
      const t = (x - xA_base) / Math.max(1, xA_top - xA_base);
      // Slight aerodynamic windshield curvature
      const wsCurve = Math.sin(t * Math.PI) * 16;
      return lerp(yHoodEnd, H - p.roofCrown * 0.35, t) + wsCurve;
    } else if (x <= xD_top) {
      const t = (x - xA_top) / Math.max(1, xD_top - xA_top);
      const crown = Math.sin(t * Math.PI) * p.roofCrown;
      const rearDrop = p.rearGlassAngle < 42 ? t * t * 55 : t * 14;
      return H - p.roofCrown * 0.35 + crown - rearDrop;
    } else if (x <= xTailBelt) {
      const t = (x - xD_top) / Math.max(1, xTailBelt - xD_top);
      const yD = H - p.roofCrown * 0.35 - (p.rearGlassAngle < 42 ? 55 : 14);
      const rgCurve = Math.sin(t * Math.PI) * 14;
      return lerp(yD, yBeltRear, Math.pow(t, 0.92)) + rgCurve;
    } else {
      const t = clamp((x - xTailBelt) / Math.max(1, L - xTailBelt), 0, 1);
      return lerp(yBeltRear, getBottomY(L) + 110, Math.pow(t, 1.7));
    }
  }

  // Smooth Gaussian-filtered silhouette so nose->hood, hood->windshield, windshield->roof, roof->D-pillar flow organically
  function getTopY(x) {
    const r = lerp(110, 42, p.edgeSharpness);
    // Don't over-smooth very close to front/rear tips
    const edgeFactor = smoothstep(0, 80, x) * smoothstep(L, L - 80, x);
    const radius = r * edgeFactor;
    if (radius < 4) return Math.max(getBottomY(x) + 45, rawTopY(x));

    const y =
      0.12 * rawTopY(clamp(x - radius, 0, L)) +
      0.22 * rawTopY(clamp(x - radius * 0.5, 0, L)) +
      0.32 * rawTopY(x) +
      0.22 * rawTopY(clamp(x + radius * 0.5, 0, L)) +
      0.12 * rawTopY(clamp(x + radius, 0, L));
    return Math.max(getBottomY(x) + 45, y);
  }

  function getPlanHalfWidth(x) {
    let hw = halfWBase;

    // Front plan-view taper (smooth elliptical curve around front corners)
    if (x < xFrontAxle) {
      const t = 1 - x / Math.max(1, xFrontAxle);
      hw *= 1 - p.frontTaper * Math.pow(t, 1.65);
    }

    // Rear boat-tailing taper
    if (x > xRearAxle) {
      const t = (x - xRearAxle) / Math.max(1, L - xRearAxle);
      hw *= 1 - p.rearTaper * Math.pow(t, 1.55);
    }

    // Muscular rear haunch over rear axle + subtle coke-bottle waist
    const haunchSpread = wb * 0.38;
    const distRear = Math.abs(x - xRearAxle);
    if (distRear < haunchSpread) {
      const k = Math.cos((distRear / haunchSpread) * (Math.PI / 2));
      hw += p.rearHaunch * k * k;
    }

    const midX = (xFrontAxle + xRearAxle) * 0.5;
    const distMid = Math.abs(x - midX);
    if (distMid < wb * 0.34) {
      const k = Math.cos((distMid / (wb * 0.34)) * (Math.PI / 2));
      hw -= p.rearHaunch * 0.22 * k * k;
    }

    // Slight front fender flare fullness over front axle
    const frontSpread = wb * 0.22;
    const distFront = Math.abs(x - xFrontAxle);
    if (distFront < frontSpread) {
      const k = Math.cos((distFront / frontSpread) * (Math.PI / 2));
      hw += 16 * k * k;
    }

    return Math.max(halfWBase * 0.52, hw);
  }

  /**
   * Computes longitudinal plan-view bow offset (dx in mm) for a given (x, y, zRatio).
   * zRatio = |z| / maxHalfWidth in [0..1].
   * Keeps wheel arch zones untouched so arches stay geometrically pure.
   */
  function getLongitudinalBow(x, y, yBelt, zRatio) {
    const z2 = zRatio * zRatio;
    let dx = 0;

    // 1. Front nose sweep-back (active ahead of front wheel arch)
    const frontZone = smoothstep(xFrontAxle - archR * 0.65, 0, x);
    dx += frontBowMag * frontZone * z2;

    // 2. Wrap-around windshield & rear glass bow (active only above beltline)
    const aboveBelt = smoothstep(yBelt - 40, yBelt + 120, y);
    if (aboveBelt > 0.001) {
      const wsZone = Math.exp(-Math.pow((x - (xA_base + xA_top) * 0.5) / Math.max(180, (xA_top - xA_base) * 0.9), 2));
      dx += wsBowMag * wsZone * aboveBelt * z2;

      const rgZone = Math.exp(-Math.pow((x - (xD_top + xTailBelt) * 0.5) / Math.max(160, (xTailBelt - xD_top) * 0.9), 2));
      dx -= wsBowMag * 0.85 * rgZone * aboveBelt * z2;
    }

    // 3. Rear bumper & tailgate sweep-forward (active behind rear wheel arch)
    const rearZone = smoothstep(xRearAxle + archR * 0.65, L, x);
    dx -= rearBowMag * rearZone * z2;

    return dx;
  }

  function evaluateStation(x) {
    const yBot = getBottomY(x);
    const yTop = getTopY(x);
    const yBelt = Math.min(yTop - 22, getBeltlineY(x));
    const hw = getPlanHalfWidth(x);

    const archF = evaluateWheelArchHeight(x, xFrontAxle, archR, p.wheelArchShape, hg);
    const archR_h = evaluateWheelArchHeight(x, xRearAxle, archR, p.wheelArchShape, hg);
    const archY = archF !== null ? archF : archR_h;

    const isGreenhouseZone = x > xA_base + 30 && x < xTailBelt - 15;
    const isDoorZone = x > xFrontAxle + archR * 0.92 && x < xRearAxle - archR * 0.92;

    // Smooth hood/fender rounding factor ahead of A-pillar
    const hoodWeight = smoothstep(xA_base + 120, xA_base - 80, x);

    function halfWidthAt(y) {
      if (y <= yBelt) {
        const t = clamp((y - yBot) / Math.max(1, yBelt - yBot), 0, 1);
        // Organic barrel-sided lower body (rocker tuck-in + gentle convex belly)
        const tuck = p.rockerTuckIn * Math.pow(1 - t, 1.65);
        const belly = lerp(0.055, 0.025, p.edgeSharpness) * Math.sin(t * Math.PI);
        let z = hw * (1 - tuck + belly);

        // Smooth fender shoulder roll at the top of the hood (eliminates boxy hood corners!)
        if (hoodWeight > 0.01 && t > 0.65) {
          const u = (t - 0.65) / 0.35;
          const rollAmt = lerp(0.14, 0.055, p.edgeSharpness) * hoodWeight;
          z *= 1 - rollAmt * Math.pow(u, 2.2);
        }

        // Lower door scallop (light-catching concave sculpture)
        if (isDoorZone && t > 0.14 && t < 0.64) {
          const sY = Math.sin(((t - 0.14) / 0.50) * Math.PI);
          const sX = Math.sin(
            ((x - (xFrontAxle + archR * 0.92)) /
              Math.max(1, xRearAxle - archR * 0.92 - (xFrontAxle + archR * 0.92))) *
              Math.PI
          );
          z -= p.doorScallop * sY * sX;
        }
        return Math.max(hw * 0.35, z);
      } else {
        const hAbove = y - yBelt;
        const cabinH = Math.max(1, yTop - yBelt);
        const t = clamp(hAbove / cabinH, 0, 1);

        // Smooth S-curve shoulder shelf step above beltline
        const shelfStep = isGreenhouseZone
          ? p.shoulderShelf * smoothstep(0, 0.24, t)
          : p.shoulderShelf * 0.35 * smoothstep(0, 0.4, t);

        // Tumblehome with gentle glass curvature (barrel glass)
        const tumbleInset = hAbove * Math.tan(deg2rad(p.tumblehome));
        const glassBarrel = 18 * Math.sin(t * Math.PI) * (1 - p.edgeSharpness * 0.4);

        // Superellipse roof-rail shoulder roll
        const roofFilletFactor = lerp(0.22, 0.08, p.edgeSharpness);
        const roofRoll = hw * roofFilletFactor * Math.pow(t, 3.2);

        let z = hw - shelfStep - tumbleInset + glassBarrel - roofRoll;

        // Subtle flush glass recess
        if (p.glassRecess && isGreenhouseZone && t > 0.16 && t < 0.88) {
          z -= 10 * Math.sin(((t - 0.16) / 0.72) * Math.PI);
        }

        return Math.max(hw * 0.22, z);
      }
    }

    return {
      x,
      yBot,
      yTop,
      yBelt,
      hw,
      archY,
      isGreenhouseZone,
      isDoorZone,
      halfWidthAt,
    };
  }

  return {
    landmarks: {
      L,
      W,
      H,
      hg,
      wb,
      xFrontAxle,
      xRearAxle,
      archR,
      xNoseTop,
      noseH,
      xA_base,
      yHoodEnd,
      xA_top,
      xD_top,
      xTailBelt,
      yBeltFront,
      yBeltRear,
    },
    getBottomY,
    getTopY,
    getBeltlineY,
    getPlanHalfWidth,
    getLongitudinalBow,
    evaluateStation,
  };
}

/**
 * Generates V2 sculpted, watertight SUV main body BufferGeometry (in mm).
 */
export function buildMainBodyGeometry(p) {
  const evaluator = createSUVProfileEvaluator(p);
  const { L, xFrontAxle, xRearAxle, archR, xNoseTop, xA_base } = evaluator.landmarks;

  // High-resolution longitudinal stations with extra density at nose, arches, and tail
  const xSet = new Set();
  // Smooth nose cap rounding stations
  for (const fx of [0, 14, 34, 65, 110]) xSet.add(fx);
  // Smooth tail cap rounding stations
  for (const rx of [L - 110, L - 65, L - 34, L - 14, L]) xSet.add(rx);

  const baseSteps = 96;
  for (let i = 0; i <= baseSteps; i++) {
    xSet.add((i / baseSteps) * L);
  }
  // Dense wheel arch sampling for crease-free arches
  for (const ax of [xFrontAxle, xRearAxle]) {
    for (let k = -14; k <= 14; k++) {
      const xx = ax + (k / 14) * (archR + 28);
      if (xx > 15 && xx < L - 15) xSet.add(xx);
    }
  }
  const xStations = Array.from(xSet).sort((a, b) => a - b);

  const stations = [];
  for (const x of xStations) {
    const st = evaluator.evaluateStation(x);
    const ring = [];

    const yBot = st.yBot;
    const yTop = st.yTop;
    const yBelt = st.yBelt;
    const archY = st.archY !== null ? Math.min(yBelt - 22, st.archY) : yBot;
    const isArch = st.archY !== null && archY > yBot + 2;
    const innerZ = Math.max(85, st.hw - p.wheelArchDepth);

    // End-cap nose/tail longitudinal taper scale (rounds the very tips cleanly!)
    const tipScale =
      x < 50
        ? 0.55 + 0.45 * Math.sqrt(x / 50)
        : x > L - 50
        ? 0.55 + 0.45 * Math.sqrt((L - x) / 50)
        : 1.0;

    const pushPt = (y, zRaw) => {
      const z = Math.max(0, zRaw * tipScale);
      const zRatio = clamp(z / Math.max(1, st.hw), 0, 1);
      const bowDx = evaluator.getLongitudinalBow(x, y, yBelt, zRatio);
      const wx = x + bowDx - L / 2;
      ring.push([wx, y, z]);
    };

    // 1. Bottom center & underbody floor
    pushPt(yBot, 0);
    pushPt(yBot, innerZ * 0.55);
    pushPt(yBot, innerZ);

    // 2. Smooth wheel arch cavity OR rounded lower rocker (fixed 5-point topology -> zero creasing!)
    if (isArch) {
      const outerArchZ = st.halfWidthAt(archY);
      pushPt(lerp(yBot, archY, 0.5), innerZ);
      pushPt(archY, innerZ);
      pushPt(archY, lerp(innerZ, outerArchZ, 0.55));
      pushPt(archY, outerArchZ);
    } else {
      const sillZ = st.halfWidthAt(yBot + 24);
      pushPt(yBot, lerp(innerZ, sillZ * 0.90, 0.55));
      pushPt(yBot + 10, sillZ * 0.95);
      pushPt(yBot + 28, sillZ);
      pushPt(lerp(yBot + 28, yBelt, 0.18), st.halfWidthAt(lerp(yBot + 28, yBelt, 0.18)));
    }

    // 3. Lower door up to beltline (8 samples)
    const lowerStartY = isArch ? archY : lerp(yBot + 28, yBelt, 0.18);
    for (let k = 1; k <= 8; k++) {
      const y = lerp(lowerStartY, yBelt, k / 8);
      pushPt(y, st.halfWidthAt(y));
    }

    // 4. Shoulder shelf & Greenhouse up to roof/hood roll (10 samples)
    const shoulderTopY = yTop - lerp(28, 12, p.edgeSharpness);
    for (let k = 1; k <= 10; k++) {
      const y = lerp(yBelt, shoulderTopY, k / 10);
      pushPt(y, st.halfWidthAt(y));
    }

    // 5. Rounded roof/hood edge & crown back to center z = 0 (8 samples)
    const edgeZ = st.halfWidthAt(shoulderTopY);
    const isHood = x > xNoseTop + 20 && x < xA_base - 15;
    const hoodT = isHood
      ? Math.sin(((x - (xNoseTop + 20)) / Math.max(1, xA_base - 15 - (xNoseTop + 20))) * Math.PI)
      : 0;

    for (let k = 1; k <= 8; k++) {
      const u = 1 - k / 8; // 0.875 -> 0.0
      const z = edgeZ * u;
      // Smooth superellipse crown roll from shoulderTopY up to yTop + crown
      const rollRise = Math.sqrt(Math.max(0, 1 - Math.pow(u, lerp(2.2, 3.6, p.edgeSharpness))));
      let y = lerp(shoulderTopY, yTop + 18, rollRise);

      if (isHood && p.hoodStyle === 'dome') {
        const dome = Math.max(0, 1 - Math.pow(u / 0.52, 2));
        y += 28 * dome * hoodT;
      } else if (isHood && p.hoodStyle === 'dual') {
        const crease = Math.exp(-Math.pow((u - 0.50) / 0.15, 2));
        y += 24 * crease * hoodT;
      }

      pushPt(y, z);
    }

    stations.push(ring);
  }

  const geometry = buildMirroredLoftGeometry(stations);
  return { geometry, evaluator };
}
