import * as THREE from 'three';

export function deg2rad(deg) {
  return (deg * Math.PI) / 180;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Mirrors a half-body quad grid (z >= 0) across Z = 0 and creates a watertight
 * closed Three.js BufferGeometry in millimeters.
 */
export function buildMirroredLoftGeometry(stations) {
  const numStations = stations.length;
  const ringLen = stations[0].length;
  const fullRingLen = (ringLen - 1) * 2;

  const positions = [];
  const indices = [];

  for (let i = 0; i < numStations; i++) {
    const ring = stations[i];
    for (let j = 0; j < ringLen; j++) {
      const [x, y, z] = ring[j];
      positions.push(x, y, z);
    }
    for (let j = ringLen - 2; j >= 1; j--) {
      const [x, y, z] = ring[j];
      positions.push(x, y, -z);
    }
  }

  for (let i = 0; i < numStations - 1; i++) {
    const rowA = i * fullRingLen;
    const rowB = (i + 1) * fullRingLen;
    for (let j = 0; j < fullRingLen; j++) {
      const jNext = (j + 1) % fullRingLen;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + jNext;
      const d = rowA + jNext;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Cap front end
  const frontCenterIdx = positions.length / 3;
  let fx = 0, fy = 0;
  for (let j = 0; j < ringLen; j++) {
    fx += stations[0][j][0];
    fy += stations[0][j][1];
  }
  positions.push(fx / ringLen, fy / ringLen, 0);
  for (let j = 0; j < fullRingLen; j++) {
    const jNext = (j + 1) % fullRingLen;
    indices.push(frontCenterIdx, j, jNext);
  }

  // Cap rear end
  const rearCenterIdx = positions.length / 3;
  const lastRow = (numStations - 1) * fullRingLen;
  let rx = 0, ry = 0;
  for (let j = 0; j < ringLen; j++) {
    rx += stations[numStations - 1][j][0];
    ry += stations[numStations - 1][j][1];
  }
  positions.push(rx / ringLen, ry / ringLen, 0);
  for (let j = 0; j < fullRingLen; j++) {
    const jNext = (j + 1) % fullRingLen;
    indices.push(rearCenterIdx, lastRow + jNext, lastRow + j);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a closed, watertight 3D curved slab (outer surface + inner surface + 4 stitched edges)
 * from two matching 2D grids of [x,y,z] points: outerGrid[nu][nv] and innerGrid[nu][nv].
 * Used for flush wrap-around windows, headlights, taillights, and grille inserts!
 */
export function buildCurvedShellSlab(outerGrid, innerGrid) {
  const nu = outerGrid.length;
  const nv = outerGrid[0].length;
  const positions = [];
  const indices = [];

  // Push outer vertices (0 .. nu*nv - 1)
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const p = outerGrid[i][j];
      positions.push(p[0], p[1], p[2]);
    }
  }
  const offsetInner = nu * nv;
  // Push inner vertices
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const p = innerGrid[i][j];
      positions.push(p[0], p[1], p[2]);
    }
  }

  const idxOut = (i, j) => i * nv + j;
  const idxIn = (i, j) => offsetInner + i * nv + j;

  // Outer surface
  for (let i = 0; i < nu - 1; i++) {
    for (let j = 0; j < nv - 1; j++) {
      const a = idxOut(i, j);
      const b = idxOut(i + 1, j);
      const c = idxOut(i + 1, j + 1);
      const d = idxOut(i, j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  // Inner surface (reversed winding)
  for (let i = 0; i < nu - 1; i++) {
    for (let j = 0; j < nv - 1; j++) {
      const a = idxIn(i, j);
      const b = idxIn(i + 1, j);
      const c = idxIn(i + 1, j + 1);
      const d = idxIn(i, j + 1);
      indices.push(a, c, b, a, d, c);
    }
  }

  // Stitch 4 perimeter borders
  for (let j = 0; j < nv - 1; j++) {
    // i = 0 edge
    indices.push(idxOut(0, j), idxOut(0, j + 1), idxIn(0, j + 1));
    indices.push(idxOut(0, j), idxIn(0, j + 1), idxIn(0, j));
    // i = nu-1 edge
    indices.push(idxOut(nu - 1, j), idxIn(nu - 1, j + 1), idxOut(nu - 1, j + 1));
    indices.push(idxOut(nu - 1, j), idxIn(nu - 1, j), idxIn(nu - 1, j + 1));
  }
  for (let i = 0; i < nu - 1; i++) {
    // j = 0 edge
    indices.push(idxOut(i, 0), idxIn(i + 1, 0), idxOut(i + 1, 0));
    indices.push(idxOut(i, 0), idxIn(i, 0), idxIn(i + 1, 0));
    // j = nv-1 edge
    indices.push(idxOut(i, nv - 1), idxOut(i + 1, nv - 1), idxIn(i + 1, nv - 1));
    indices.push(idxOut(i, nv - 1), idxIn(i + 1, nv - 1), idxIn(i, nv - 1));
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function createBoxMM(sx, sy, sz, cx, cy, cz, rotX = 0, rotY = 0, rotZ = 0) {
  const geom = new THREE.BoxGeometry(sx, sy, sz);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ));
  m.compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(1, 1, 1));
  geom.applyMatrix4(m);
  return geom;
}
