// Blind play: masks for names, places and dates in the decision text, so a crisis can be played without hindsight.
// No new content: each entry swaps a name that already appears in counterfactuals.js or branch-options.js for a
// generic stand-in, shown in [brackets] so the reader can see the text was altered. Source notes and quotes are not
// masked; blind play hides them until the debrief, where everything is shown as written.
// Order matters: longer terms first, so "U.S.-Soviet" is masked before "Soviet".
export const MASKS = {
  cuba: [['Khrushchev', 'the rival leader'], ['Kennedy', 'your leader'], ['ExComm', 'your advisers'], ['Black Saturday', 'The worst day'],
    ['Soviet', 'rival'], ['Cuba', 'the island'], ['Turkey', 'an allied country'], ['Jupiter', 'forward-based'], ['U-2', 'spy plane'],
    ['the UN', 'the world body'], ['Moscow', 'the rival capital'], ['United States', 'your country'], ['U.S.', 'your']],
  sino1969: [['Richardson', 'A senior official'], ['Kosygin', 'the rival premier'], ['Zhou Enlai', 'the third state\'s premier'], ['Zhou', 'the third state\'s premier'], ['KGB', 'rival intelligence'], ['State Department', 'foreign ministry'], ['United States', 'your country'],
    ['Soviet', 'rival'], ['Chinese', 'the third state\'s'], ['China', 'a third state'], ['Moscow', 'the rival capital'],
    ['Washington', 'your capital'], ['Pacific', 'regional'], ['U.S.', 'your']],
  lance: [['Moscow and Hanoi', 'the rival and its client'], ['North Vietnam', 'the client state'], ['Hanoi', 'the client state'],
    ['Duck Hook', 'Operation X'], ['Vietnamization', 'handing the war to local forces'], ['Nixon and Kissinger', 'your leaders'],
    ['the Paris talks', 'the peace talks'], ['NSC', 'your staff'], ['November 1', 'a set date'], ['United States', 'your country']],
  defcon73: [['Kissinger', 'your senior adviser'], ['Nixon', 'your leader'], ['Brezhnev', 'the rival leader'], ['U.S.-Soviet', 'joint'],
    ['Egyptian Third Army', 'trapped client army'], ['Egypt', 'the client state'], ['Israel', 'your partner'], ['Soviet', 'rival'],
    ['Moscow', 'the rival capital'], ['DEFCON III', 'a higher alert level'], ['DEFCON II', 'the next alert level'],
    ['82nd Airborne', 'airborne division'], ['United States', 'your country'], ['U.S.', 'your']],
  able83: [['Able Archer 83', 'the exercise'], ['East Germany and Poland', 'its allies\' territory'], ['NATO', 'your alliance'],
    ['Soviet', 'rival'], ['Western', 'your'], ['Europe', 'the theater'], ['Moscow', 'the rival capital'], ['United States', 'your country']],
  kargil: [['Line of Control', 'line of control'], ['Pakistani', 'rival'], ['Pakistan', 'the rival'], ['Indian', 'your'],
    ['India', 'your country'], ['LOC', 'line']],
  korea2017: [['Kim Jong Un', 'The rival leader'], ['North Korea', 'The rival'], ['South Korea', 'your ally'], ['Hwasong-15', 'new ICBM'],
    ['Winter Olympics', 'a sporting event'], ['Olympic', 'sporting-event'], ['inter-Korean', 'direct'], ['Pyongyang', 'the rival capital'], ['Trump', 'Your leader'],
    ['United States', 'your country'], ['the South', 'your ally']],
  balakot: [['Mukherjee', 'An analyst'], ['Jaish-e-Mohammad', 'militant group'], ['Pulwama', 'the attack'], ['CRPF', 'police'], ['Kashmir', 'the disputed region'],
    ['Mumbai', 'a city'], ['Balakot', 'a camp'], ['Cold Start', 'Rapid offensive'], ['Indian', 'your'], ['Pakistani', 'rival'], ['Pakistan', 'the rival'], ['India\'s', 'your'],
    ['India', 'your country'], ['LOC', 'line']],
  russia2022: [['Iskander-M', 'nuclear-capable missiles'], ['Belarus', 'a neighbor'], ['Oreshnik', 'new missile'], ['Dnipro', 'a city'], ['Russia', 'the rival'], ['Ukraine', 'the invaded state'], ['Putin', 'the rival leader'], ['NATO', 'your alliance'],
    ['ATACMS', 'long-range'], ['Kyiv', 'the invaded state'], ['Moscow', 'the rival capital'], ['United States', 'your country'], ['U.S.', 'your']],
};

const MONTH = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b\.?/g;
const YEAR = /\b(19|20)\d\d\b/g;

/** Mask one string for crisis id. Masked spans are bracketed. */
export function mask(id, str) {
  let s = String(str ?? '');
  const marks = [];
  for (const [term, alias] of MASKS[id] || []) {
    s = s.split(term).join(`\u0000${marks.length}\u0000`);
    marks.push(`[${alias}]`);
  }
  s = s.replace(MONTH, '[month]').replace(YEAR, '[year]');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => marks[i]);
  return s.replace(/(^|[.!?]["”']?\s+)\[([a-z])/g, (_, a, b) => a + '[' + b.toUpperCase());   // capitalize at a sentence start
}

/** Who you play in blind mode. */
export const BLIND_PLAYER = 'the side defending against the rival';
