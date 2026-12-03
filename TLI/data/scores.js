// Behavioral scores for the scenario panel. EMPTY until Leadership Trait Analysis (LTA) and
// operational-code scores pass benchmark checks. Do not fill with placeholders.
//
// Planned shape (the page reads this and draws a 10th–90th percentile band per actor; it never
// draws a point estimate):
//   export const SCORES = {
//     meta: { method: 'LTA + OpCode, Profiler Plus', validated: '2027-..', scale: ['De-escalate', 'Escalate'], source: 'https://...' },
//     actors: {
//       'CHN-some-person': { validated: true, n_texts: 42,
//         crises: { 'taiwan-blockade': { p10: 0.31, p90: 0.58 }, 'sts-grayzone': { p10: .., p90: .. } } }
//     }
//   };
// p10/p90 are on a 0–1 scale between the two ends of meta.scale.
export const SCORES = {};
