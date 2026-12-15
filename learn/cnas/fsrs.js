// Minimal FSRS-4.5 scheduler (default weights). Stability S and intervals in days.
// Ratings: 1 Again, 2 Hard, 3 Good, 4 Easy.
(function () {
  'use strict';
  var W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367,
    1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
  var DECAY = -0.5, FACTOR = 19 / 81, RETENTION = 0.9, DAY = 86400000;
  var clampD = function (d) { return Math.min(10, Math.max(1, d)); };
  var initD = function (g) { return clampD(W[4] - (g - 3) * W[5]); };

  function retrievability(card, now) {
    if (!card || !card.last) return null;
    var t = Math.max(0, (now - card.last) / DAY);
    return Math.pow(1 + FACTOR * t / card.s, DECAY);
  }
  function interval(s) {
    return Math.max(1, Math.round(s / FACTOR * (Math.pow(RETENTION, 1 / DECAY) - 1)));
  }
  /** Returns the updated item state after a review with rating g at time now. */
  function review(card, g, now) {
    var c = card && card.last ? Object.assign({}, card) : null;
    if (!c) {
      c = { s: W[g - 1], d: initD(g), reps: 0, lapses: 0 };
    } else {
      var r = retrievability(c, now);
      var d2 = clampD(W[7] * initD(4) + (1 - W[7]) * (c.d - W[6] * (g - 3)));
      if (g === 1) {
        c.s = Math.min(c.s, W[11] * Math.pow(c.d, -W[12]) * (Math.pow(c.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
        c.lapses += 1;
      } else {
        var hard = g === 2 ? W[15] : 1, easy = g === 4 ? W[16] : 1;
        c.s = c.s * (Math.exp(W[8]) * (11 - c.d) * Math.pow(c.s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
      }
      c.d = d2;
    }
    c.reps += 1;
    c.last = now;
    // Failed items come back within the session day (10 min); others after the FSRS interval.
    c.due = g === 1 ? now + 10 * 60000 : now + interval(c.s) * DAY;
    return c;
  }
  window.FSRS = { review: review, retrievability: retrievability, interval: interval, DAY: DAY };
})();
