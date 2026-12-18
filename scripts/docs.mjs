import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const read = (f) => readFileSync(f, "utf8"),
  fail = (m) => {
    throw Error(m);
  };
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );
const files = [
  "README.md",
  "README.zh-CN.md",
  "CONTRIBUTING.md",
  "AGENTS.md",
  ...walk("doc").filter((f) => f.endsWith(".md")),
];
const req = new Map(),
  cases = new Map(),
  count = {};
let links = 0;
for (const f of files) {
  const txt = read(f);
  for (const m of txt.matchAll(/\]\(([^)\n]+)\)/g)) {
    const p = m[1].split("#")[0];
    if (!p || /^https?:/.test(p)) continue;
    if (!existsSync(resolve(dirname(f), p))) fail(f + " broken " + p);
    links++;
  }
  if (
    f !== join("doc", "spec", "2.1-核心需求.md") &&
    dirname(f) !== join("doc", "testplan")
  )
    continue;
  for (const line of txt.split("\n")) {
    if (!/^\| (R\d+|[A-HU]\d+) \|/.test(line)) continue;
    const cells = line
        .slice(1, -1)
        .split("|")
        .map((x) => x.trim()),
      id = cells[0];
    if (req.has(id) || cases.has(id)) fail("duplicate " + id);
    if (id.startsWith("R")) {
      if (
        cells.length !== 6 ||
        !/^P[012]$|^X$/.test(cells[2]) ||
        !/^(M[0-6]|Hold)$/.test(cells[3])
      )
        fail(id + " fields");
      const ids = [...cells[5].matchAll(/\[([A-HU]\d+)\]\(([^)]+)\)/g)].map(
        (m) => [m[1], resolve(dirname(f), m[2])],
      );
      if (!ids.length) fail("no cases " + id);
      req.set(id, { line, ids });
    } else {
      const [, r, a, b, type, state, evidence] = cells;
      const rid = r?.match(/\[(R\d+)\]/)?.[1];
      if (
        cells.length !== 7 ||
        !rid ||
        !a ||
        !b ||
        !["dev", "user", "both"].includes(type) ||
        !["未测", "部分", "通过", "失败", "受阻", "取舍"].includes(state)
      )
        fail("invalid " + id);
      if (state !== "未测" && !/\]\([^)]+\.md\)/.test(evidence))
        fail("missing evidence " + id);
      if (state === "失败" && !evidence.includes("BUG-"))
        fail("missing defect " + id);
      count[state] = (count[state] || 0) + 1;
      cases.set(id, { r: rid, line, path: resolve(f) });
    }
  }
}
for (const [r, item] of req)
  for (const [id, p] of item.ids) {
    if (cases.get(id)?.r !== r || cases.get(id).path !== p)
      fail(r + " missing/wrong " + id);
  }
for (const [id, item] of cases)
  if (!req.get(item.r)?.ids.some(([k]) => k === id)) fail("orphan " + id);
if (req.size < 42 || cases.size < 116) fail("shrank baseline");
const rows = walk("tests/user_tests/Work")
  .flatMap((f) => read(f).split("\n"))
  .filter((l) => /^\s*- \[[ xX]\]/.test(l));
if (
  rows.length !== 8 ||
  rows.filter((l) => /\[[xX]\]/.test(l)).length !== 3 ||
  rows.filter((l) => l.includes("#DV")).length !== 3
)
  fail("sample drift");
if (read("tests/user_tests/Other/重复.md").split("- [ ] 买牛奶").length !== 3)
  fail("ambiguous case missing");
console.log({
  documents: files.length,
  links,
  requirements: req.size,
  scenarios: cases.size,
  states: count,
});
const args = process.argv.slice(2);
if (args.includes("--handover")) console.log(read("doc/log.md"));
if (args.includes("--focus")) {
  for (const q of args.slice(args.indexOf("--focus") + 1)) {
    const x = req.get(q) || req.get(cases.get(q)?.r);
    if (!x) fail("unknown id " + q);
    console.log(x.line);
    for (const [id] of x.ids) console.log(cases.get(id).line);
  }
}
