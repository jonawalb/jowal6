// Leadership Trait Analysis readings for tier-1 leaders: conceptual complexity (CC) and task focus (TASK) only.
// GENERATED 2026-11-02 by the frozen in-house scorer v3 (sha256 in meta). Method and exclusions: scoring/TRAIT_RUN.md.
export const TRAITS = {
 "meta": {
  "instrument": "Leadership Trait Analysis (Hermann), in-house scorer v3",
  "scorer_sha256": "f9bdacef19aab57410ec7197915a87e78f31401a8103b68acb115719ba69310e",
  "validated": "comparable-text validated on prepared native-English speeches (10 holdout leaders), 2026-11-02",
  "caveats": [
   "Only conceptual complexity (CC) and task focus (TASK) passed the v3 holdout gate; no other LTA trait or operational-code index is shown.",
   "The validation covers prepared speeches by US and Philippine presidents in native English. Readings with basis 'pooled' include spontaneous material (press Q&A, interviews, congressional testimony), which the validation did not test.",
   "translated = true means the reading rests on official English translations (e.g. en.kremlin.ru, fmprc.gov.cn, japan.kantei.go.jp, president.gov.tw, KCNA via GlobalSecurity.org, baochinhphu.vn). The scorer is not validated on translated text; treat these as provisional.",
   "Corpora are small (minimum 5,000 words across 3 documents; Hermann asks for 50+ spontaneous responses). p10/p90 are the 10th and 90th percentiles of 1,000 bootstrap resamples over documents (fixed seed) and reflect document-to-document variation only, not scorer error (holdout MAE CC .011, TASK .036; TASK bias +.032).",
   "Categories compare a score with the norm mean +/- 1 SD (Profiler Plus world leaders, n = 284). The norm was coded by Profiler Plus, not this scorer.",
   "Scripted and spontaneous texts can differ by more than .10 for the same leader (Donald Trump: CC .508 scripted vs .657 spontaneous; TASK .483 vs .394). A CC gap that large is a warning sign that genre, not personality, drives the reading."
  ],
  "norm": {
   "name": "Profiler Plus world leaders (n = 284), Thiers & Wehner 2022, Tables 3-4",
   "citation": "Thiers, Consuelo, and Leslie E. Wehner. 2022. \"The Personality Traits of Populist Leaders and Their Foreign Policies: Hugo Chávez and Donald Trump.\" International Studies Quarterly 66 (1): sqab083. doi:10.1093/isq/sqab083"
  },
  "indices": {
   "CC": {
    "name": "Conceptual complexity",
    "mean": 0.59,
    "sd": 0.06,
    "holdout_mae": 0.011
   },
   "TASK": {
    "name": "Task focus",
    "mean": 0.63,
    "sd": 0.07,
    "holdout_mae": 0.036
   }
  }
 },
 "people": {
  "AUS-albanese-anthony": {
   "CC": {
    "score": 0.58,
    "p10": 0.554,
    "p90": 0.606,
    "cat": "average",
    "basis": "pooled",
    "n_words": 24236,
    "n_docs": 16,
    "n_spontaneous_docs": 14,
    "translated": false
   },
   "TASK": {
    "score": 0.607,
    "p10": 0.572,
    "p90": 0.639,
    "cat": "average",
    "basis": "pooled",
    "n_words": 24236,
    "n_docs": 16,
    "n_spontaneous_docs": 14,
    "translated": false
   }
  },
  "AUS-marles-richard": {
   "CC": {
    "score": 0.544,
    "p10": 0.509,
    "p90": 0.591,
    "cat": "average",
    "basis": "scripted",
    "n_words": 6525,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": false
   },
   "TASK": {
    "score": 0.649,
    "p10": 0.616,
    "p90": 0.693,
    "cat": "average",
    "basis": "scripted",
    "n_words": 6525,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": false
   }
  },
  "CHN-wang-yi": {
   "CC": {
    "score": 0.436,
    "p10": 0.387,
    "p90": 0.515,
    "cat": "low",
    "basis": "scripted",
    "n_words": 6431,
    "n_docs": 4,
    "n_spontaneous_docs": 0,
    "translated": true
   },
   "TASK": {
    "score": 0.714,
    "p10": 0.66,
    "p90": 0.766,
    "cat": "high",
    "basis": "scripted",
    "n_words": 6431,
    "n_docs": 4,
    "n_spontaneous_docs": 0,
    "translated": true
   }
  },
  "IND-s-jaishankar": {
   "CC": {
    "score": 0.708,
    "p10": 0.69,
    "p90": 0.726,
    "cat": "high",
    "basis": "pooled",
    "n_words": 29606,
    "n_docs": 10,
    "n_spontaneous_docs": 10,
    "translated": false
   },
   "TASK": {
    "score": 0.648,
    "p10": 0.628,
    "p90": 0.67,
    "cat": "average",
    "basis": "pooled",
    "n_words": 29606,
    "n_docs": 10,
    "n_spontaneous_docs": 10,
    "translated": false
   }
  },
  "JPN-ishiba-shigeru": {
   "CC": {
    "score": 0.576,
    "p10": 0.534,
    "p90": 0.618,
    "cat": "average",
    "basis": "pooled",
    "n_words": 6763,
    "n_docs": 3,
    "n_spontaneous_docs": 2,
    "translated": true
   },
   "TASK": {
    "score": 0.568,
    "p10": 0.543,
    "p90": 0.625,
    "cat": "average",
    "basis": "pooled",
    "n_words": 6763,
    "n_docs": 3,
    "n_spontaneous_docs": 2,
    "translated": true
   }
  },
  "PRK-kim-jong-un": {
   "CC": {
    "score": 0.458,
    "p10": 0.42,
    "p90": 0.472,
    "cat": "low",
    "basis": "scripted",
    "n_words": 13431,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   },
   "TASK": {
    "score": 0.826,
    "p10": 0.79,
    "p90": 0.86,
    "cat": "high",
    "basis": "scripted",
    "n_words": 13431,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   }
  },
  "RUS-sergei-lavrov": {
   "CC": {
    "score": 0.559,
    "p10": 0.54,
    "p90": 0.58,
    "cat": "average",
    "basis": "pooled",
    "n_words": 22122,
    "n_docs": 10,
    "n_spontaneous_docs": 10,
    "translated": true
   },
   "TASK": {
    "score": 0.737,
    "p10": 0.716,
    "p90": 0.758,
    "cat": "high",
    "basis": "pooled",
    "n_words": 22122,
    "n_docs": 10,
    "n_spontaneous_docs": 10,
    "translated": true
   }
  },
  "RUS-vladimir-putin": {
   "CC": {
    "score": 0.557,
    "p10": 0.542,
    "p90": 0.598,
    "cat": "average",
    "basis": "pooled",
    "n_words": 28532,
    "n_docs": 6,
    "n_spontaneous_docs": 5,
    "translated": true
   },
   "TASK": {
    "score": 0.711,
    "p10": 0.675,
    "p90": 0.726,
    "cat": "high",
    "basis": "pooled",
    "n_words": 28532,
    "n_docs": 6,
    "n_spontaneous_docs": 5,
    "translated": true
   }
  },
  "TWN-chen-chien-jen": {
   "CC": {
    "score": 0.59,
    "p10": 0.552,
    "p90": 0.626,
    "cat": "average",
    "basis": "scripted",
    "n_words": 10174,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   },
   "TASK": {
    "score": 0.7,
    "p10": 0.683,
    "p90": 0.723,
    "cat": "high",
    "basis": "scripted",
    "n_words": 10174,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   }
  },
  "TWN-cho-jung-tai": {
   "CC": {
    "score": 0.646,
    "p10": 0.597,
    "p90": 0.721,
    "cat": "average",
    "basis": "scripted",
    "n_words": 11268,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   },
   "TASK": {
    "score": 0.733,
    "p10": 0.724,
    "p90": 0.747,
    "cat": "high",
    "basis": "scripted",
    "n_words": 11268,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   }
  },
  "TWN-lai-ching-te": {
   "CC": {
    "score": 0.503,
    "p10": 0.49,
    "p90": 0.516,
    "cat": "low",
    "basis": "scripted",
    "n_words": 14479,
    "n_docs": 5,
    "n_spontaneous_docs": 0,
    "translated": true
   },
   "TASK": {
    "score": 0.544,
    "p10": 0.522,
    "p90": 0.57,
    "cat": "low",
    "basis": "scripted",
    "n_words": 14479,
    "n_docs": 5,
    "n_spontaneous_docs": 0,
    "translated": true
   }
  },
  "USA-antony-blinken": {
   "CC": {
    "score": 0.583,
    "p10": 0.559,
    "p90": 0.61,
    "cat": "average",
    "basis": "pooled",
    "n_words": 38191,
    "n_docs": 4,
    "n_spontaneous_docs": 3,
    "translated": false
   },
   "TASK": {
    "score": 0.658,
    "p10": 0.65,
    "p90": 0.666,
    "cat": "average",
    "basis": "pooled",
    "n_words": 38191,
    "n_docs": 4,
    "n_spontaneous_docs": 3,
    "translated": false
   }
  },
  "USA-donald-trump": {
   "CC": {
    "score": 0.508,
    "p10": 0.472,
    "p90": 0.532,
    "cat": "low",
    "basis": "scripted",
    "n_words": 18348,
    "n_docs": 4,
    "n_spontaneous_docs": 0,
    "translated": false
   },
   "TASK": {
    "score": 0.483,
    "p10": 0.455,
    "p90": 0.526,
    "cat": "low",
    "basis": "scripted",
    "n_words": 18348,
    "n_docs": 4,
    "n_spontaneous_docs": 0,
    "translated": false
   }
  },
  "USA-jake-sullivan": {
   "CC": {
    "score": 0.544,
    "p10": 0.525,
    "p90": 0.562,
    "cat": "average",
    "basis": "scripted",
    "n_words": 12414,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": false
   },
   "TASK": {
    "score": 0.698,
    "p10": 0.636,
    "p90": 0.748,
    "cat": "average",
    "basis": "scripted",
    "n_words": 12414,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": false
   }
  },
  "USA-joe-biden": {
   "CC": {
    "score": 0.511,
    "p10": 0.492,
    "p90": 0.526,
    "cat": "low",
    "basis": "scripted",
    "n_words": 8830,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": false
   },
   "TASK": {
    "score": 0.477,
    "p10": 0.338,
    "p90": 0.588,
    "cat": "low",
    "basis": "scripted",
    "n_words": 8830,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": false
   }
  },
  "USA-lloyd-austin": {
   "CC": {
    "score": 0.551,
    "p10": 0.53,
    "p90": 0.567,
    "cat": "average",
    "basis": "pooled",
    "n_words": 32300,
    "n_docs": 3,
    "n_spontaneous_docs": 3,
    "translated": false
   },
   "TASK": {
    "score": 0.647,
    "p10": 0.644,
    "p90": 0.651,
    "cat": "average",
    "basis": "pooled",
    "n_words": 32300,
    "n_docs": 3,
    "n_spontaneous_docs": 3,
    "translated": false
   }
  },
  "USA-marco-rubio": {
   "CC": {
    "score": 0.643,
    "p10": 0.612,
    "p90": 0.651,
    "cat": "average",
    "basis": "pooled",
    "n_words": 42901,
    "n_docs": 8,
    "n_spontaneous_docs": 8,
    "translated": false
   },
   "TASK": {
    "score": 0.682,
    "p10": 0.669,
    "p90": 0.717,
    "cat": "average",
    "basis": "pooled",
    "n_words": 42901,
    "n_docs": 8,
    "n_spontaneous_docs": 8,
    "translated": false
   }
  },
  "USA-pete-hegseth": {
   "CC": {
    "score": 0.591,
    "p10": 0.528,
    "p90": 0.605,
    "cat": "average",
    "basis": "pooled",
    "n_words": 16175,
    "n_docs": 3,
    "n_spontaneous_docs": 3,
    "translated": false
   },
   "TASK": {
    "score": 0.646,
    "p10": 0.586,
    "p90": 0.653,
    "cat": "average",
    "basis": "pooled",
    "n_words": 16175,
    "n_docs": 3,
    "n_spontaneous_docs": 3,
    "translated": false
   }
  },
  "VNM-to-lam": {
   "CC": {
    "score": 0.516,
    "p10": 0.37,
    "p90": 0.61,
    "cat": "low",
    "basis": "scripted",
    "n_words": 5697,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   },
   "TASK": {
    "score": 0.519,
    "p10": 0.417,
    "p90": 0.598,
    "cat": "low",
    "basis": "scripted",
    "n_words": 5697,
    "n_docs": 3,
    "n_spontaneous_docs": 0,
    "translated": true
   }
  }
 }
};
