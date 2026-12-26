// The camera's journey and the lines of a family film, without a browser (ADR-0051 §2-§4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { syntheticAncestors, syntheticFamily } from "./families.mjs";
import { load } from "./source.mjs";

const { drawFamily, planFamily, viewAt, keyOf, kinRoute, markup, W, CHART_H, NODE_W, NODE_H } = await load(`
  import { renderToStaticMarkup } from "react-dom/server";
  import { ConnectorLines } from "@app/components/tree/ConnectorLines";
  export { NODE_W, NODE_H } from "@app/lib/treeLayout";
  export * from "./family"; export * from "./camera"; export { keyOf } from "./LineKey";
  export const markup = (d, growth) => renderToStaticMarkup(<svg><ConnectorLines layout={d.layout} lines={d.lines} routes={d.routes} unitRoutes={d.unitRoutes} detailed onScreen={() => true} married={(y) => "m. " + y} growth={growth} /></svg>);
`);
const film = (n) => {
  const data = syntheticFamily(n).props.data;
  const drawn = drawFamily(data);
  return { data, drawn, plan: planFamily(drawn) };
};

const within = (v, c) => c.x >= v.x - v.w / 2 && c.x + NODE_W <= v.x + v.w / 2 && c.y >= v.y - (v.w * CHART_H) / W / 2 && c.y + NODE_H <= v.y + (v.w * CHART_H) / W / 2;

test("every name is read at 20 pixels or more, inside the picture, for long enough", () => {
  for (const n of [2, 8, 15, 60, 150]) {
    const { data, drawn, plan } = film(n);
    assert.equal(plan.named.size, data.nodes.length, `${n}: everybody is named`);
    assert.equal(plan.summarised, 0);
    for (const s of plan.stops) {
      const v = viewAt(plan, s.leave - 1);
      assert.ok((W / v.w) * 16 >= 19.5, `${n}: letters of ${(W / v.w) * 16}px`);
      for (const id of s.names) {
        assert.ok(within(v, drawn.layout.nodes.get(id)), `${n}: ${id} is cut off`);
        assert.ok(plan.born.get(id) + 12 <= s.leave, `${n}: ${id} comes after the camera has gone`);
      }
      assert.ok(s.leave - s.arrive >= 30 * (1.2 + 0.45 * s.names.length) - 1, `${n}: too short for ${s.names.length} names`);
    }
  }
});

test("nobody and no line is drawn before its turn: parents, marriage, line, child", () => {
  for (const [name, data] of [...[2, 9, 60, 500].map((n) => [n, syntheticFamily(n).props.data]), ["ancestors", syntheticAncestors().props.data]]) {
    const drawn = drawFamily(data);
    const plan = planFamily(drawn, data.kin?.path);
    assert.equal(plan.born.size, data.nodes.length, `${name}: everyone appears`);
    assert.ok(Math.max(...plan.born.values()) + 12 < plan.frames);
    for (const u of drawn.lines.units) {
      const parents = Math.max(...u.parents.map((p) => plan.born.get(p)));
      assert.ok(plan.trunk.get(u.key) >= parents + 12, `${name}: a line before its parents`);
      for (const c of u.children) assert.ok(plan.child.get(`${u.key}|${c.id}`) >= plan.trunk.get(u.key), `${name}: a child's line before the parents' line`);
    }
  }
  // told one by one, a child never appears before a parent
  for (const data of [syntheticFamily(60).props.data, syntheticAncestors().props.data]) {
    const plan = planFamily(drawFamily(data));
    for (const e of data.edges) assert.ok(plan.born.get(e.source) < plan.born.get(e.target), `${e.target} before ${e.source}`);
  }
});

test("the oldest of the starting person's own line comes first, and the starting child last", () => {
  const data = syntheticAncestors().props.data;
  const { born } = planFamily(drawFamily(data));
  const order = [...born].sort((a, b) => a[1] - b[1]).map(([id]) => id);
  assert.equal(order[0], "f5");
  assert.equal(order.at(-1), "me");
  assert.ok(order.indexOf("fmf") > order.indexOf("ff"), "her parents are told when their daughter is about to marry");
});

test("the film ends on the relationship, whole and readable, along the lines that are drawn", () => {
  const data = syntheticAncestors().props.data;
  const drawn = drawFamily(data);
  const plan = planFamily(drawn, data.kin.path);
  const v = viewAt(plan, plan.frames);
  assert.ok((W / v.w) * 16 >= 12);
  for (const id of data.kin.path) {
    const c = drawn.layout.nodes.get(id);
    assert.ok(within(v, c), id);
    assert.ok(c.y + NODE_H < v.y + ((v.w * CHART_H) / W) * (0.5 - 0.15), `${id} is under the caption`);
  }
  assert.ok(plan.frames - plan.kin.arrive >= 30 * 4, "time to read it");
  const way = kinRoute(drawn, data.kin.path);
  for (let i = 1; i < way.length; i++) assert.ok(Math.abs(way[i].x - way[i - 1].x) < 0.1 || Math.abs(way[i].y - way[i - 1].y) < 0.1, "every step follows a line");
  assert.equal(planFamily(drawn, ["me", "someone else"]).kin, null, "no ending about someone who is not here");
});

test("a contradictory record still gives a film", () => {
  const loop = family([by("f", "k1"), by("k1", "k2"), by("k2", "f")], []);
  const plan = planFamily(drawFamily(loop));
  assert.equal(plan.born.size, 4);
  assert.ok([...plan.born.values(), ...plan.trunk.values(), ...plan.child.values()].every(Number.isFinite));
});

test("a drawing without growth is the drawing the app shows", () => {
  const d = drawFamily(syntheticFamily(30).props.data);
  const finished = { trunk: () => 1, child: () => 1, couple: () => 1 };
  assert.equal(markup(d, finished), markup(d));
  assert.ok(!/<path/.test(markup(d, { trunk: () => 0, child: () => 0, couple: () => 0 })), "nothing has grown yet");
});

test("a family too large for five minutes keeps the closest and counts everyone else", () => {
  const { data, plan } = film(500);
  assert.ok(plan.frames <= 300 * 30);
  assert.ok(plan.named.has(data.rootId));
  assert.ok(plan.named.size > 100);
  assert.equal(plan.named.size + plan.summarised, 500);
});

test("the camera never jumps", () => {
  for (const n of [8, 60]) {
    const { plan } = film(n);
    let a = viewAt(plan, 0);
    for (let f = 1; f < plan.frames; f++) {
      const b = viewAt(plan, f);
      assert.ok(Number.isFinite(b.x + b.y + b.w));
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) / Math.min(a.w, b.w) < 0.2, `${n}: jump at ${f}`);
      assert.ok(Math.abs(Math.log(b.w / a.w)) < 0.2, `${n}: zoom jump at ${f}`);
      a = b;
    }
  }
});

test("the same family always gives the same film", () => {
  assert.deepEqual(film(60).plan, film(60).plan);
});

const person = (id, sex, generation, order) => ({ id, generation, hidden: false, partner: false, sex, order, person: { id, name: id, status: "deceased" } });
const family = (edges, unions, extra = []) => ({ kind: "family_tree", rootId: "f", direction: "descendants", nodes: [person("f", "male", 0), person("m", "female", 0), person("k1", "male", 1, 0), person("k2", "female", 1, 1), ...extra], edges, unions });
const by = (source, target, type = "biological_parent", lineage = "biological") => ({ source, target, type, lineage });

test("birth, adoption, marriage and its end are drawn as different lines, and explained", () => {
  const both = (k, ...rest) => [by("f", k, ...rest), by("m", k, ...rest)];
  const plain = family([...both("k1"), ...both("k2")], [{ a: "f", b: "m", type: "spouse", startYear: 1950 }]);
  const adopted = family([...both("k1"), ...both("k2", "adoptive_parent", "legal")], [{ a: "f", b: "m", type: "spouse", startYear: 1950 }]);
  const ended = family([...both("k1"), ...both("k2")], [{ a: "f", b: "m", type: "divorced_spouse", startYear: null }]);
  const none = family([...both("k1"), ...both("k2")], []);
  const draw = (d) => markup(drawFamily(d));
  assert.ok(!/stroke-dasharray/.test(draw(plain)), "birth is a plain line");
  assert.ok(/m\. 1950/.test(draw(plain)));
  assert.ok(/stroke-dasharray/.test(draw(adopted)), "adoption is a broken line");
  assert.notEqual(draw(ended), draw(plain).replace("m. 1950", ""));
  assert.equal(drawFamily(none).layout.couples.length, 0, "no marriage is invented");
  const key = (d) => keyOf(d.edges, d.unions, (drawFamily(d).layout.ties ?? []).length > 0);
  assert.deepEqual(key(plain), ["marriage", "birth"]);
  assert.deepEqual(key(adopted), ["marriage", "birth", "adopted"]);
  assert.deepEqual(key(ended), ["ended", "birth"]);
  assert.deepEqual(key(none), ["couple", "birth"]);
  assert.deepEqual(key(family([by("f", "k1")], [])), [], "nothing to explain");
});

test("brothers and sisters stand in order of birth without any year in the payload", () => {
  const { layout } = drawFamily(family([by("f", "k1"), by("f", "k2"), by("f", "k3")], [], [person("k3", "male", 1, -1)]));
  const x = (id) => layout.nodes.get(id).x;
  assert.ok(x("k3") < x("k1") && x("k1") < x("k2"));
});
