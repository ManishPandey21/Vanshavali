// Synthetic families for trials, tests and benchmarks (ADR-0051). Every name is invented by
// combining common given names; no real family is described.
const MEN = ["Arjun", "Vikram", "Suresh", "Ramesh", "Mohan", "Karan", "Rohit", "Ashok", "Dinesh", "Harish", "Gopal", "Shankar", "Naveen", "Prakash", "Yashwardhan", "Subramanian"];
const WOMEN = ["Meera", "Kamla", "Lakshmi", "Sunita", "Asha", "Radha", "Priya", "Neha", "Anjali", "Savitri", "Parvati", "Rukmini", "Vaidehi", "Mrinalini", "Annapurna", "Sharmila"];
const MEN_HI = ["अर्जुन", "विक्रम", "सुरेश", "रमेश", "मोहन", "करण", "रोहित", "अशोक", "दिनेश", "हरीश", "गोपाल", "शंकर", "नवीन", "प्रकाश", "यशवर्धन", "श्रीकृष्ण"];
const WOMEN_HI = ["मीरा", "कमला", "लक्ष्मी", "सुनीता", "आशा", "राधा", "प्रिया", "नेहा", "अंजलि", "सावित्री", "पार्वती", "रुक्मिणी", "वैदेही", "मृणालिनी", "अन्नपूर्णा", "शर्मिला"];

/** A payload of exactly `size` people: descendants of one couple, with the relationships real records have. */
export function syntheticFamily(size, { locale = "en", theme = "heritage" } = {}) {
  const hi = locale === "hi";
  const surname = hi ? "शर्मा" : "Sharma";
  const nodes = [], edges = [], unions = [];
  let n = 0;
  const person = (generation, sex, partner = false) => {
    const names = sex === "male" ? (hi ? MEN_HI : MEN) : hi ? WOMEN_HI : WOMEN;
    const birthYear = 1880 + generation * 27 + (n % 9);
    const living = birthYear > 1950;
    const id = `p${n}`;
    nodes.push({
      id, generation, hidden: false, partner, sex,
      person: { id, name: `${names[n % names.length]} ${surname}`, years: living ? null : `${birthYear}–${birthYear + 62 + (n % 20)}`, birthYear: living ? null : birthYear, status: living ? "living" : "deceased", living },
    });
    n++;
    return id;
  };
  const wed = (a, b, type = "spouse", startYear = null) => unions.push({ a, b, type, startYear });
  const born = (child, parents, type = "biological_parent", lineage = null) => parents.forEach((p) => edges.push({ source: p, target: child, type, lineage }));
  const founder = person(0, "male");
  const wife = person(0, "female", true);
  wed(founder, wife, "spouse", 1901);
  const queue = [{ parents: [founder, wife], generation: 1 }];
  let family = 0;
  while (n < size) {
    const { parents, generation } = queue.shift();
    family++;
    for (let c = 0; c < 3 && n < size; c++) {
      const sex = (family + c) % 2 ? "male" : "female";
      const child = person(generation, sex);
      // one child in the third family is adopted by the father and biological of the mother
      if (family === 3 && c === 1) {
        born(child, [parents[1]]);
        born(child, [parents[0]], "adoptive_parent");
      } else if (family === 4 && c === 0) born(child, parents, "adoptive_parent");
      else if (family === 5 && c === 0) born(child, [parents[0]]); // only one parent recorded
      else born(child, parents);
      if (n >= size) break;
      const partner = person(generation, sex === "male" ? "female" : "male", true);
      if (family % 5 === 0 && c === 2) wed(child, partner, "divorced_spouse");
      // one couple of parents has no recorded marriage
      else if (family !== 2 || c !== 1) wed(child, partner, "spouse", 1880 + generation * 27 + 24);
      queue.push({ parents: sex === "male" ? [child, partner] : [partner, child], generation: generation + 1 });
      // a second marriage with its own children
      if (family % 7 === 2 && c === 0 && n < size) {
        const second = person(generation, sex === "male" ? "female" : "male", true);
        wed(child, second);
        queue.push({ parents: sex === "male" ? [child, second] : [second, child], generation: generation + 1 });
      }
    }
  }
  return {
    composition: "FamilyTree",
    props: {
      schema: 2,
      locale,
      theme,
      generatedAt: "2026-12-26T00:00:00Z",
      branding: { title: hi ? "शर्मा परिवार" : "The Sharma family", subtitle: hi ? "काल्पनिक परिवार" : "An invented family", treeName: hi ? "नमूना वृक्ष" : "Sample tree", footer: hi ? "नमूना" : "Sample" },
      music: { piece: "bhupali" },
      narration: null,
      data: { kind: "family_tree", direction: "descendants", rootId: founder, nodes, edges, unions, totalPeople: size, notes: {} },
    },
  };
}

/** Six generations of ancestors of one child, whose oldest lines meet in marriages (every name invented). */
export function syntheticAncestors({ locale = "en", theme = "heritage" } = {}) {
  const hi = locale === "hi";
  const nodes = [], edges = [], unions = [];
  const add = (id, en, name, sex, generation, years, status = "deceased") => nodes.push({ id, generation, hidden: false, partner: false, sex, person: { id, name: hi ? name : en, years, status } });
  const born = (child, ...parents) => parents.forEach((source) => edges.push({ source, target: child, type: "biological_parent", lineage: "biological" }));
  const wed = (a, b) => unions.push({ a, b, type: "spouse", startYear: null });
  add("me", "Tara Joshi", "तारा जोशी", "female", 0, null, "living");
  add("f", "Rohit Joshi", "रोहित जोशी", "male", -1, null, "living");
  add("m", "Neha Bhatt", "नेहा भट्ट", "female", -1, null, "living");
  add("ff", "Mohan Joshi", "मोहन जोशी", "male", -2, "1940–2015");
  add("fm", "Savitri Pathak", "सावित्री पाठक", "female", -2, "1945–2019");
  add("mf", "Dinesh Bhatt", "दिनेश भट्ट", "male", -2, null, "living");
  add("mm", "Asha Trivedi", "आशा त्रिवेदी", "female", -2, null, "living");
  add("fff", "Gopal Joshi", "गोपाल जोशी", "male", -3, "1912–1980");
  add("ffm", "Radha Dave", "राधा दवे", "female", -3, "1918–1990");
  add("fmf", "Harish Pathak", "हरीश पाठक", "male", -3, "1915–1988");
  add("fmm", "Kamla Vyas", "कमला व्यास", "female", -3, "1921–1999");
  add("mff", "Shankar Bhatt", "शंकर भट्ट", "male", -3, "1920–1995");
  add("mfm", "Lakshmi Mehta", "लक्ष्मी मेहता", "female", -3, "1925–2001");
  add("ffff", "Arjun Joshi", "अर्जुन जोशी", "male", -4, "1885–1950");
  add("mfff", "Prakash Bhatt", "प्रकाश भट्ट", "male", -4, "1890–1961");
  add("f5", "Vikram Joshi", "विक्रम जोशी", "male", -5, "1860–1921");
  add("m5", "Ashok Bhatt", "अशोक भट्ट", "male", -5, "1862–1930");
  born("me", "f", "m"); born("f", "ff", "fm"); born("m", "mf", "mm"); born("ff", "fff", "ffm"); born("fm", "fmf", "fmm"); born("mf", "mff", "mfm"); born("fff", "ffff"); born("mff", "mfff"); born("ffff", "f5"); born("mfff", "m5");
  for (const [a, b] of [["f", "m"], ["ff", "fm"], ["mf", "mm"], ["fff", "ffm"], ["fmf", "fmm"], ["mff", "mfm"]]) wed(a, b);
  const caption = hi ? "मोहन जोशी, तारा जोशी के दादा हैं" : "Mohan Joshi is Tara Joshi's दादा (dada), father's father";
  return {
    composition: "FamilyTree",
    props: {
      schema: 2, locale, theme, generatedAt: "2026-12-26T00:00:00Z",
      branding: { title: hi ? "तारा जोशी के पूर्वज" : "Ancestors of Tara Joshi", subtitle: hi ? "17 लोग" : "17 people", treeName: hi ? "नमूना वृक्ष" : "Sample tree", footer: null },
      music: { piece: "bhupali" }, narration: null,
      data: { kind: "family_tree", direction: "ancestors", rootId: "me", nodes, edges, unions, kin: { path: ["me", "f", "ff"], caption } },
    },
  };
}
