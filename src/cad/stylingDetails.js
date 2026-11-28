import * as THREE from 'three';
import { buildCurvedShellSlab, createBoxMM, deg2rad, lerp, clamp } from './geometryUtils.js';
import { buildFenderFlares } from './wheelArch.js';

/**
 * Evaluates a point directly on the sculpted SUV outer skin at (x, y, sideSign)
 * with an outward normal offset (offsetMM).
 */
function surfacePointSide(evaluator, x, y, side, offsetMM = 0) {
  const { L } = evaluator.landmarks;
  const st = evaluator.evaluateStation(x);
  const zBase = st.halfWidthAt(y);
  const zRatio = clamp(zBase / Math.max(1, st.hw), 0, 1);
  const bowDx = evaluator.getLongitudinalBow(x, y, st.yBelt, zRatio);
  return [x + bowDx - L / 2, y, side * (zBase + offsetMM)];
}

/**
 * Evaluates a point on the front/rear curved bow surface at (x, y, zFrac in [-1..1]).
 */
function surfacePointEnd(evaluator, x, y, zFrac, offsetX = 0) {
  const { L } = evaluator.landmarks;
  const st = evaluator.evaluateStation(x);
  const zMax = st.halfWidthAt(y);
  const z = zMax * zFrac;
  const zRatio = clamp(Math.abs(z) / Math.max(1, st.hw), 0, 1);
  const bowDx = evaluator.getLongitudinalBow(x, y, st.yBelt, zRatio);
  return [x + bowDx - L / 2 + offsetX, y, z];
}

export function buildStylingDetails(p, evaluator) {
  const {
    L,
    H,
    hg,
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
    yBeltRear,
  } = evaluator.landmarks;

  const trimGeoms = [];
  const glassGeoms = [];
  const accentGeoms = [];
  const lightRearGeoms = [];
  const bodyAddonGeoms = [];

  // 1. Fender Flares (contour-hugging)
  trimGeoms.push(...buildFenderFlares(p, evaluator));

  // 2. Flush Side Sill / Rocker Cladding
  if (p.sideSillCladding) {
    const xStart = xFrontAxle + archR + 8;
    const xEnd = xRearAxle - archR - 8;
    const nu = 10;
    const nv = 3;
    for (const side of [1, -1]) {
      const outer = [];
      const inner = [];
      for (let i = 0; i < nu; i++) {
        const x = lerp(xStart, xEnd, i / (nu - 1));
        const rowOut = [];
        const rowIn = [];
        for (let j = 0; j < nv; j++) {
          const y = lerp(hg + 10, hg + 85, j / (nv - 1));
          const protrude = j === 1 ? 18 : 12;
          rowOut.push(surfacePointSide(evaluator, x, y, side, protrude));
          rowIn.push(surfacePointSide(evaluator, x, y, side, -12));
        }
        outer.push(rowOut);
        inner.push(rowIn);
      }
      trimGeoms.push(buildCurvedShellSlab(outer, inner));
    }
  }

  // 3. Flush Curved Front Grille Insert (follows plan-view bow!)
  if (p.grilleDepth > 0) {
    const nu = 5;
    const nv = 12;
    const yBotG = evaluator.getBottomY(0) + 115;
    const yTopG = noseH - 55;
    const halfSpan = p.grilleStyle === 'boxy' ? 0.56 : p.grilleStyle === 'hexagon' ? 0.48 : 0.52;

    const outer = [];
    const inner = [];
    for (let i = 0; i < nu; i++) {
      const vFrac = i / (nu - 1);
      const y = lerp(yBotG, yTopG, vFrac);
      const xSurf = lerp(12, xNoseTop * 0.85, vFrac);
      // Shape width modulation for hexagon / trapezoid grille
      let widthMod = 1.0;
      if (p.grilleStyle === 'hexagon') {
        widthMod = 1.0 - 0.18 * Math.abs(vFrac - 0.5) * 2;
      } else if (p.grilleStyle === 'trapezoid') {
        widthMod = lerp(0.82, 1.05, vFrac);
      }
      const rowOut = [];
      const rowIn = [];
      for (let j = 0; j < nv; j++) {
        const zFrac = lerp(-halfSpan * widthMod, halfSpan * widthMod, j / (nv - 1));
        rowOut.push(surfacePointEnd(evaluator, xSurf, y, zFrac, -10));
        rowIn.push(surfacePointEnd(evaluator, xSurf, y, zFrac, Math.max(18, p.grilleDepth)));
      }
      outer.push(rowOut);
      inner.push(rowIn);
    }
    trimGeoms.push(buildCurvedShellSlab(outer, inner));
  }

  // 4. Flush Wrap-Around Headlight Brows (curves around front corners!)
  if (p.headlightBrow) {
    const yBotL = noseH - 115;
    const yTopL = noseH - 42;
    for (const side of [1, -1]) {
      const outer = [];
      const inner = [];
      const nu = 3;
      const nv = 6;
      for (let i = 0; i < nu; i++) {
        const vFrac = i / (nu - 1);
        const y = lerp(yBotL, yTopL, vFrac);
        const xSurf = lerp(xNoseTop * 0.55, xNoseTop * 0.92, vFrac);
        const rowOut = [];
        const rowIn = [];
        for (let j = 0; j < nv; j++) {
          const zFrac = side * lerp(0.56, 0.92, j / (nv - 1));
          rowOut.push(surfacePointEnd(evaluator, xSurf, y, zFrac, -10));
          rowIn.push(surfacePointEnd(evaluator, xSurf, y, zFrac, 22));
        }
        outer.push(rowOut);
        inner.push(rowIn);
      }
      accentGeoms.push(buildCurvedShellSlab(outer, inner));
    }
  }

  // 5. Flush Curved Front Skid Plate
  if (p.frontSkidPlate) {
    const outer = [];
    const inner = [];
    const nu = 4;
    const nv = 8;
    for (let i = 0; i < nu; i++) {
      const t = i / (nu - 1);
      const x = lerp(18, 165, t);
      const y = evaluator.getBottomY(x) + lerp(32, -8, t);
      const rowOut = [];
      const rowIn = [];
      for (let j = 0; j < nv; j++) {
        const zFrac = lerp(-0.46, 0.46, j / (nv - 1));
        rowOut.push(surfacePointEnd(evaluator, x, y, zFrac, -14));
        rowIn.push(surfacePointEnd(evaluator, x, y + 24, zFrac, 18));
      }
      outer.push(rowOut);
      inner.push(rowIn);
    }
    accentGeoms.push(buildCurvedShellSlab(outer, inner));
  }

  // 6. Contour-Conforming Tinted Glass Panels (Zero protruding boxes!)
  if (p.glassRecess) {
    // 6a. Wrap-Around Windshield
    {
      const nu = 8;
      const nv = 12;
      const outer = [];
      const inner = [];
      for (let i = 0; i < nu; i++) {
        const t = lerp(0.08, 0.90, i / (nu - 1));
        const x = lerp(xA_base, xA_top, t);
        const y = evaluator.getTopY(x);
        const rowOut = [];
        const rowIn = [];
        for (let j = 0; j < nv; j++) {
          const zFrac = lerp(-0.84, 0.84, j / (nv - 1));
          rowOut.push(surfacePointEnd(evaluator, x, y - 10, zFrac, -8));
          rowIn.push(surfacePointEnd(evaluator, x, y - 22, zFrac, 14));
        }
        outer.push(rowOut);
        inner.push(rowIn);
      }
      glassGeoms.push(buildCurvedShellSlab(outer, inner));
    }

    // 6b. Flush Side Windows (follow beltline rake, tumblehome, and D-pillar angle!)
    {
      const nu = 14;
      const nv = 6;
      const xWinStart = xA_base + (xA_top - xA_base) * 0.48;
      const xWinEnd = xD_top + (xTailBelt - xD_top) * 0.36;

      for (const side of [1, -1]) {
        const outer = [];
        const inner = [];
        for (let i = 0; i < nu; i++) {
          const u = i / (nu - 1);
          const x = lerp(xWinStart, xWinEnd, u);
          const st = evaluator.evaluateStation(x);
          const yLow = st.yBelt + 42;
          const yHigh = Math.max(yLow + 80, st.yTop - 75);
          const rowOut = [];
          const rowIn = [];
          for (let j = 0; j < nv; j++) {
            const v = j / (nv - 1);
            const y = lerp(yLow, yHigh, v);
            // Flush outward by 6mm, backed 14mm inside body
            rowOut.push(surfacePointSide(evaluator, x, y, side, 6));
            rowIn.push(surfacePointSide(evaluator, x, y, side, -14));
          }
          outer.push(rowOut);
          inner.push(rowIn);
        }
        glassGeoms.push(buildCurvedShellSlab(outer, inner));
      }
    }

    // 6c. Wrap-Around Rear Glass
    {
      const nu = 7;
      const nv = 12;
      const outer = [];
      const inner = [];
      for (let i = 0; i < nu; i++) {
        const t = lerp(0.12, 0.88, i / (nu - 1));
        const x = lerp(xD_top, xTailBelt, t);
        const y = evaluator.getTopY(x);
        const rowOut = [];
        const rowIn = [];
        for (let j = 0; j < nv; j++) {
          const zFrac = lerp(-0.80, 0.80, j / (nv - 1));
          rowOut.push(surfacePointEnd(evaluator, x, y - 10, zFrac, 10));
          rowIn.push(surfacePointEnd(evaluator, x, y - 22, zFrac, -14));
        }
        outer.push(rowOut);
        inner.push(rowIn);
      }
      glassGeoms.push(buildCurvedShellSlab(outer, inner));
    }
  }

  // 7. Roof Rails (conforming to curved roof crown!)
  if (p.roofRails !== 'none') {
    const railStart = xA_top + 130;
    const railEnd = xD_top - 100;
    const isRaised = p.roofRails === 'raised';
    const segs = 12;

    for (const side of [1, -1]) {
      const outer = [];
      const inner = [];
      for (let i = 0; i <= segs; i++) {
        const x = lerp(railStart, railEnd, i / segs);
        const st = evaluator.evaluateStation(x);
        const zCenter = st.halfWidthAt(st.yTop - 30) * 0.80;
        const yRoof = st.yTop + 8;
        const yBase = isRaised ? yRoof + p.roofRailHeight - 24 : yRoof - 6;
        const yTopBar = yRoof + (isRaised ? p.roofRailHeight : p.roofRailHeight * 0.55);

        outer.push([
          [x - L / 2, yBase, side * (zCenter + 15)],
          [x - L / 2, yTopBar, side * (zCenter + 13)],
        ]);
        inner.push([
          [x - L / 2, yBase, side * (zCenter - 15)],
          [x - L / 2, yTopBar, side * (zCenter - 13)],
        ]);
      }
      trimGeoms.push(buildCurvedShellSlab(outer, inner));

      if (isRaised) {
        const midX = (railStart + railEnd) / 2;
        for (const px of [railStart + 70, midX, railEnd - 70]) {
          const stP = evaluator.evaluateStation(px);
          const zC = stP.halfWidthAt(stP.yTop - 30) * 0.80;
          const postH = p.roofRailHeight + 6;
          trimGeoms.push(createBoxMM(52, postH, 24, px - L / 2, stP.yTop + postH * 0.42, side * zC));
        }
      }
    }
  }

  // 8. Shark Fin Antenna
  if (p.sharkFin) {
    const finX = xD_top - 165;
    const stFin = evaluator.evaluateStation(finX);
    bodyAddonGeoms.push(createBoxMM(145, 58, 22, finX - L / 2, stFin.yTop + 26, 0, 0, 0, -0.26));
  }

  // 9. Curved Integrated Roof Spoiler
  if (p.roofSpoilerLength > 5) {
    const stD = evaluator.evaluateStation(xD_top);
    const outer = [];
    const inner = [];
    const nv = 10;
    for (let i = 0; i < 2; i++) {
      const x = i === 0 ? xD_top - 30 : xD_top + p.roofSpoilerLength;
      const y = stD.yTop + (i === 0 ? 12 : -6);
      const rowOut = [];
      const rowIn = [];
      for (let j = 0; j < nv; j++) {
        const zFrac = lerp(-0.88, 0.88, j / (nv - 1));
        const z = stD.halfWidthAt(stD.yTop - 30) * zFrac;
        const bow = -45 * zFrac * zFrac;
        rowOut.push([x + bow - L / 2, y, z]);
        rowIn.push([x + bow - L / 2, y - 34, z]);
      }
      outer.push(rowOut);
      inner.push(rowIn);
    }
    bodyAddonGeoms.push(buildCurvedShellSlab(outer, inner));
  }

  // 10. Flush Curved Rear Taillights (Bar or Split)
  {
    const xTail = L - 22;
    const yBotT = yBeltRear - 82;
    const yTopT = yBeltRear - 28;
    const spans = p.taillightStyle === 'bar' ? [[-0.86, 0.86]] : [[-0.88, -0.44], [0.44, 0.88]];

    for (const [z0, z1] of spans) {
      const outer = [];
      const inner = [];
      const nu = 3;
      const nv = 10;
      for (let i = 0; i < nu; i++) {
        const y = lerp(yBotT, yTopT, i / (nu - 1));
        const rowOut = [];
        const rowIn = [];
        for (let j = 0; j < nv; j++) {
          const zFrac = lerp(z0, z1, j / (nv - 1));
          rowOut.push(surfacePointEnd(evaluator, xTail, y, zFrac, 12));
          rowIn.push(surfacePointEnd(evaluator, xTail, y, zFrac, -20));
        }
        outer.push(rowOut);
        inner.push(rowIn);
      }
      lightRearGeoms.push(buildCurvedShellSlab(outer, inner));
    }
  }

  // 11. Tailgate License Pocket
  if (p.tailgatePocket) {
    const xTail = L - 18;
    const yMid = yBeltRear - 185;
    const outer = [];
    const inner = [];
    for (let i = 0; i < 2; i++) {
      const y = i === 0 ? yMid - 60 : yMid + 60;
      const rowOut = [];
      const rowIn = [];
      for (let j = 0; j < 6; j++) {
        const zFrac = lerp(-0.24, 0.24, j / 5);
        rowOut.push(surfacePointEnd(evaluator, xTail, y, zFrac, 8));
        rowIn.push(surfacePointEnd(evaluator, xTail, y, zFrac, -16));
      }
      outer.push(rowOut);
      inner.push(rowIn);
    }
    trimGeoms.push(buildCurvedShellSlab(outer, inner));
  }

  // 12. Rear Diffuser & Fins
  if (p.diffuserFins > 0) {
    const diffY = evaluator.getBottomY(L) + 60;
    const stTail = evaluator.evaluateStation(L - 40);
    const diffW = stTail.halfWidthAt(diffY) * 1.48;
    trimGeoms.push(
      createBoxMM(105, 86, diffW, L / 2 - 55, diffY, 0, 0, 0, deg2rad(p.departureAngle * 0.45))
    );
    const count = p.diffuserFins;
    for (let i = 0; i < count; i++) {
      const fz = count === 1 ? 0 : lerp(-diffW * 0.40, diffW * 0.40, i / (count - 1));
      trimGeoms.push(
        createBoxMM(128, 82, 16, L / 2 - 48, diffY - 6, fz, 0, 0, deg2rad(p.departureAngle * 0.45))
      );
    }
  }

  // 13. Beveled Rear Spare Tire Pod (tucked cleanly into tailgate)
  if (p.spareTirePod) {
    const podR = Math.min(350, p.wheelArchDiameter * 0.43);
    const podGeom = new THREE.CylinderGeometry(podR * 0.94, podR, 195, 32);
    podGeom.rotateZ(-Math.PI / 2);
    podGeom.translate(L / 2 + 52, yBeltRear - 145, 0);
    bodyAddonGeoms.push(podGeom);
  }

  return {
    trimGeoms,
    glassGeoms,
    accentGeoms,
    lightRearGeoms,
    bodyAddonGeoms,
  };
}
