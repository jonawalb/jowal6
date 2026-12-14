// Optics helpers for the not-medical-advice prescription estimator.
// Conventions:
//   - "patient frame" angles: degrees counterclockwise from the viewer's right (3 o'clock), as seen on screen.
//   - Prescription axes use the standard TABO convention (as an examiner facing the person sees it), 1..180.
//   - Distances are in cm, powers in dioptres (negative = nearsighted).

export const SLOAN = "CDHKNORSVZ";

export function arcminToPx(arcmin, dCm, pxPerMm) {
  return Math.tan((arcmin / 60) * Math.PI / 180) * dCm * 10 * pxPerMm;
}

export function powerFromFar(dCm) {
  return -100 / dCm;
}

// A screen line at patient-frame angle phiP has TABO angle 180 - phiP (mirror between viewer and examiner).
export function meridianTABO(phiP) {
  const a = (((180 - phiP) % 180) + 180) % 180;
  return a === 0 ? 180 : a;
}

// Clock-dial "rule of 30": if the line at patient-frame angle theta looks darkest,
// the minus-cylinder axis is perpendicular to it, in TABO terms.
export function axisFromDarkestLine(thetaP) {
  return meridianTABO(thetaP + 90);
}

// Clock label for a line at patient-frame angle theta (lower hour first, e.g. "1–7").
export function clockLabel(thetaP) {
  const t = ((thetaP % 180) + 180) % 180;
  let h = (3 - t / 30 + 12) % 12; // hour position of the upper end
  if (h < 1) h += 12;
  const other = ((h + 6 - 1) % 12) + 1;
  const fmt = (x) => (Number.isInteger(x) ? String(x) : (Math.floor(x) + ":30"));
  const [a, b] = [h, other].sort((x, y) => x - y);
  return fmt(a) + "–" + fmt(b);
}

// Fogging distance: put the eye ~0.75 D past its best-sphere far point so every meridian is blurred
// and accommodation cannot help. Capped at maxCm.
export function fogDistance(seCm, maxCm = 300) {
  const v = 100 / seCm - 0.75;
  if (v <= 100 / maxCm) return maxCm;
  return Math.min(maxCm, 100 / v);
}

export function roundQ(x) {
  const r = Math.round(x * 4) / 4;
  return Object.is(r, -0) ? 0 : r;
}

export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return NaN;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

// Combine one eye's measurements into a minus-cylinder estimate.
// letterCm: far point for letters (best sphere). letterOpen: letters never blurred up to letterCm.
// theta: patient-frame angle of the darkest dial line, or null if all looked the same.
// parCm / perpCm: far points for gratings parallel / perpendicular to that line (open flags as above).
// duo: "red" | "green" | "same" | null from the red-green check.
export function solveEye(m) {
  const notes = [];
  const se = powerFromFar(m.letterCm);
  let sphere = se, cyl = 0, axis = null;
  if (m.letterOpen) notes.push("Letters stayed sharp to " + Math.round(m.letterCm) + " cm, so this eye is at most about " + roundQ(se).toFixed(2) + " (or farsighted; this test can't tell).");
  if (m.theta != null && Number.isFinite(m.parCm) && Number.isFinite(m.perpCm)) {
    const A = { p: powerFromFar(m.parCm), phi: m.theta + 90 }; // lines parallel to theta measure meridian theta+90
    const B = { p: powerFromFar(m.perpCm), phi: m.theta };
    const [hi, lo] = A.p >= B.p ? [A, B] : [B, A];
    sphere = hi.p;
    cyl = lo.p - hi.p;
    axis = meridianTABO(hi.phi);
    if (B.p > A.p) notes.push("The line you picked as darkest came out as the weaker direction on the line tests; treat the axis loosely.");
  } else if (m.theta != null) {
    // A dark line but no grating data: axis only.
    axis = axisFromDarkestLine(m.theta);
  }
  if (m.letterOpen && cyl === 0) sphere = 0; // no blur point found: report plano, with the note above
  if (m.duo === "red") { sphere -= 0.25; notes.push("Red looked sharper, so the estimate was nudged 0.25 stronger."); }
  if (m.duo === "green") { sphere += 0.25; notes.push("Green looked sharper, so the estimate was nudged 0.25 weaker."); }
  let S = roundQ(sphere), C = roundQ(cyl);
  if (C > -0.25) { C = 0; axis = null; }
  if (S > 0) S = 0; // the method cannot measure farsightedness
  return { sphere: S, cyl: C, axis, se: roundQ(S + C / 2), notes };
}

// Spread of repeated far-point runs, in dioptres.
export function spreadD(cms) {
  const p = cms.filter(Number.isFinite).map(powerFromFar);
  if (p.length < 2) return 0;
  return Math.max(...p) - Math.min(...p);
}
