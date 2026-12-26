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
      music: null,
      narration: null,
      data: { kind: "family_tree", direction: "descendants", rootId: founder, nodes, edges, unions, totalPeople: size, notes: {} },
    },
  };
}
