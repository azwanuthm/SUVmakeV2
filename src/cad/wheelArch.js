import * as THREE from 'three';

/**
 * Evaluates smooth wheel arch height at longitudinal coordinate x (0..L).
 * Guarantees C0 continuity down to hg at the arch rim (u = 1) to eliminate shading creases.
 */
export function evaluateWheelArchHeight(x, axleX, archRadius, shape, hg) {
  const dx = Math.abs(x - axleX);
  if (dx >= archRadius) return null;

  const u = dx / archRadius; // 0 at axle center, 1 at arch rim
  const archCenterY = archRadius * 0.45 + hg * 0.25;
  const peakY = archCenterY + archRadius * 0.90;

  if (shape === 'trapezoid') {
    const flatTopHalf = 0.42;
    if (u <= flatTopHalf) {
      // Very gentle dome on flat top for clean highlights
      return peakY - 6 * (u / flatTopHalf) * (u / flatTopHalf);
    }
    const t = (u - flatTopHalf) / (1 - flatTopHalf);
    // Smooth shoulder into angled side down to hg
    const smoothT = t * t * (2.2 - 1.2 * t);
    return Math.max(hg, peakY - 6 - smoothT * (peakY - 6 - hg));
  }

  // Smooth circular arch blending cleanly into hg at u = 1
  const h = Math.sqrt(Math.max(0, 1 - u * u));
  return hg + h * (peakY - hg);
}

/**
 * Builds watertight protruding SUV Fender Flares conforming smoothly to the body side.
 */
export function buildFenderFlares(p, evaluator) {
  if (p.fenderFlareWidth <= 1) return [];

  const { L, xFrontAxle, xRearAxle, archR, hg } = evaluator.landmarks;
  const axles = [xFrontAxle, xRearAxle];
  const flareW = p.fenderFlareWidth;
  const flareThick = p.fenderFlareThickness;
  const segments = 32;
  const geometries = [];

  for (const axleX of axles) {
    for (const side of [1, -1]) {
      const positions = [];
      const indices = [];

      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const angle = Math.PI * (1 - t); // PI -> 0
        const u = Math.cos(angle);
        const localX = axleX + u * (archR + 4);
        const worldX = localX - L / 2;

        const innerY =
          evaluateWheelArchHeight(localX, axleX, archR + 6, p.wheelArchShape, hg) ?? hg;
        const archSin = Math.sin(angle);
        const outerY = innerY + flareThick * (0.35 + 0.65 * archSin);

        const st = evaluator.evaluateStation(localX);
        const baseZ = st.halfWidthAt(innerY);
        const outerZ = baseZ + flareW * (0.25 + 0.75 * Math.pow(archSin, 0.55));

        // 6-point rounded cross-section for sleek overfender profile
        const pts = [
          [worldX, innerY, side * (baseZ - 22)],
          [worldX, innerY, side * (outerZ - 4)],
          [worldX, innerY + flareThick * 0.22, side * outerZ],
          [worldX, outerY - flareThick * 0.18, side * (outerZ - flareW * 0.22)],
          [worldX, outerY, side * (baseZ + 4)],
          [worldX, outerY, side * (baseZ - 18)],
        ];

        for (const pt of pts) {
          positions.push(pt[0], pt[1], pt[2]);
        }
      }

      const ringPts = 6;
      for (let i = 0; i < segments; i++) {
        const a = i * ringPts;
        const b = (i + 1) * ringPts;
        for (let k = 0; k < ringPts; k++) {
          const kNext = (k + 1) % ringPts;
          if (side === 1) {
            indices.push(a + k, b + k, b + kNext);
            indices.push(a + k, b + kNext, a + kNext);
          } else {
            indices.push(a + k, b + kNext, b + k);
            indices.push(a + k, a + kNext, b + kNext);
          }
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.setIndex(indices);
      geom.computeVertexNormals();
      geometries.push(geom);
    }
  }

  return geometries;
}
