// The camera's journey and the lines of a family film, without a browser (ADR-0051 §2-§4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { syntheticFamily } from "./families.mjs";
import { load } from "./source.mjs";

const { drawFamily, planFamily, viewAt, keyOf, markup, W, CHART_H, NODE_W, NODE_H } = await load(`
  import { renderToStaticMarkup } from "react-dom/server";
  import { ConnectorLines } from "@app/components/tree/ConnectorLines";
  export { NODE_W, NODE_H } from "@app/lib/treeLayout";
  export * from "./family"; export * from "./camera"; export { keyOf } from "./LineKey";
  export const markup = (d) => renderToStaticMarkup(<svg><ConnectorLines layout={d.layout} lines={d.lines} routes={d.routes} unitRoutes={d.unitRoutes} detailed onScreen={() => true} married={(y) => "m. " + y} /></svg>);
`);
const film = (n) => {
  const data = syntheticFamily(n).props.data;
  const drawn = drawFamily(data);
  return { data, drawn, plan: planFamily(drawn) };
};

test("every name is read at 24 pixels or more, inside the picture, for long enough", () => {
  for (const n of [2, 8, 15, 60, 150]) {
    const { data, drawn, plan } = film(n);
    assert.equal(plan.named.size, data.nodes.length, `${n}: everybody is named`);
    assert.equal(plan.summarised, 0);
    for (const s of plan.stops) {
      const v = viewAt(plan, s.leave - 1);
      assert.ok((W / v.w) * 16 >= 23.5, `${n}: letters of ${(W / v.w) * 16}px`);
      const h = (v.w * CHART_H) / W;
      for (const id of s.names) {
        const c = drawn.layout.nodes.get(id);
        assert.ok(c.x >= v.x - v.w / 2 && c.x + NODE_W <= v.x + v.w / 2 && c.y >= v.y - h / 2 && c.y + NODE_H <= v.y + h / 2, `${n}: ${id} is cut off`);
      }
      assert.ok(s.leave - s.arrive >= 30 * (1.2 + 0.45 * s.names.length) - 1, `${n}: too short for ${s.names.length} names`);
    }
  }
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
