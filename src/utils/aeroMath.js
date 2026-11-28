export function computeMetrics(p) {
  const wb = p.L * p.wheelbaseRatio;
  const totalOverhang = p.L - wb;
  const frontOverhang = totalOverhang * p.frontOverhangShare;
  const rearOverhang = totalOverhang - frontOverhang;

  const bodyH = p.H - p.hg;
  const tumbleFactor = 1 - (p.tumblehome / 180) * 0.55;
  const fillFactor = 0.81 * tumbleFactor + 0.04 * (1 - p.frontTaper);
  const frontalAreaM2 = ((p.W / 1000) * (bodyH / 1000) * fillFactor) + ((p.wheelArchDiameter / 1000) * 0.24 * 0.35);

  const finenessRatio = (p.L / 1000) / Math.sqrt(Math.max(0.5, frontalAreaM2));

  let cd = 0.34;
  cd += (p.windshieldAngle - 30) * 0.0022;
  cd += (p.rearGlassAngle - 50) * 0.0014;
  cd += (p.grilleTilt - 72) * 0.0018;
  cd += (p.hg - 180) * 0.00035;
  cd -= (p.rearTaper - 0.08) * 0.18;
  cd -= (p.frontTaper - 0.10) * 0.10;
  if (p.roofRails === 'raised') cd += 0.014;
  else if (p.roofRails === 'flush') cd += 0.004;
  if (p.spareTirePod) cd += 0.018;
  if (p.roofSpoilerLength > 60) cd -= 0.006;
  if (p.diffuserFins >= 3) cd -= 0.005;
  cd = Math.max(0.26, Math.min(0.56, cd));

  const breakoverRad = Math.atan((2 * p.hg) / Math.max(1000, wb - p.wheelArchDiameter * 0.7));
  const breakoverAngle = (breakoverRad * 180) / Math.PI;

  const cabinH = Math.max(250, p.H * (1 - p.beltlineRatio));
  const roofInset = cabinH * Math.tan((p.tumblehome * Math.PI) / 180);
  const roofWidth = Math.max(p.W * 0.55, p.W - 2 * roofInset);
  const tumblehomeRatio = roofWidth / p.W;

  const cdA = cd * frontalAreaM2;

  return {
    L: Math.round(p.L),
    W: Math.round(p.W),
    H: Math.round(p.H),
    hg: Math.round(p.hg),
    wb: Math.round(wb),
    wbRatio: p.wheelbaseRatio,
    frontOverhang: Math.round(frontOverhang),
    rearOverhang: Math.round(rearOverhang),
    approachAngle: p.approachAngle,
    departureAngle: p.departureAngle,
    breakoverAngle: Number(breakoverAngle.toFixed(1)),
    frontalAreaM2: Number(frontalAreaM2.toFixed(2)),
    finenessRatio: Number(finenessRatio.toFixed(2)),
    estimatedCd: Number(cd.toFixed(3)),
    cdA: Number(cdA.toFixed(2)),
    tumblehomeRatio: Number(tumblehomeRatio.toFixed(2)),
    roofWidth: Math.round(roofWidth),
  };
}
