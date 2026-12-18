import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
const code = await build({
  stdin: {
    contents:
      "export * from './src/core/model';export * from './src/core/patch';export * from './src/i18n'",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
});
const { collect, project, proposeCheck, words } = await import(
  "data:text/javascript;base64," +
    Buffer.from(code.outputFiles[0].contents).toString("base64")
);
const read = (path) => readFileSync("tests/user_tests/" + path, "utf8");
const meeting = "Work/周会.md",
  focus = "Work/收包顺序.md";
function fixture(path, links = []) {
  const text = read(path),
    lines = text.split("\n");
  // 手工构造缓存替身；不测试 Obsidian 的 Markdown 解析器。
  const markers = lines.flatMap((s, line) => {
    const m = /^\s*- \[(.)\]/u.exec(s);
    return m ? [{ line, state: m[1] }] : [];
  });
  const headings = lines.flatMap((s, line) =>
    s.startsWith("#") ? [{ line, title: s.replace(/^#+ /, "") }] : [],
  );
  return collect(path, text, {
    markers,
    headings,
    links: links.map(([line, target]) => ({ line, target })),
  });
}
const note = fixture(meeting, [
  [2, focus],
  [5, focus],
]);
const main = fixture(focus, [
  [2, meeting],
  [2, "Research/研究主题.md"],
]);
const daily = fixture("Daily/2026-12-18.md", [
  [3, focus],
  [3, focus],
]);
const research = fixture("Research/研究主题.md", [[2, focus]]);
const map = (...notes) => new Map(notes.map((n) => [n.path, n]));
const notes = map(note, main, daily, research, fixture("Other/重复.md"));
test("A1 · Work 8 项中完成 3 项", () => {
  const r = project(map(note, main), null, "");
  assert.equal(r.total, 8);
  assert.equal(r.done, 3);
});
test("B5 · 任务与笔记级引用独立", () => {
  const { groups, total } = project(notes, focus, "");
  assert.deepEqual(groups.local, main.tasks);
  assert.deepEqual(
    groups.direct.map((t) => t.path).sort(),
    [meeting, daily.path].sort(),
  );
  assert.equal(groups.related.length, 8);
  assert.equal(total, 12);
  assert.ok(groups.related.some((t) => t.title === "预约会议室"));
  assert.equal(new Set(Object.values(groups).flat()).size, total);
});
test("B6 · 单行多次引用去重，保留原文别名", () => {
  assert.deepEqual(daily.tasks[1].targets, [focus]);
  assert.equal(note.tasks[0].title, "核对 顺序规则 的两个反例 #DV #重点");
  assert.ok(note.tasks[0].raw.includes("[[收包顺序|顺序规则]]"));
});
test("B11 · 工作目录标签文本筛选", () => {
  const result = project(map(note, main), null, "#dv");
  assert.equal(result.total, 3);
  assert.equal(result.done, 0);
});
test("未知状态与缓存错位不成为普通项", () => {
  const x = collect("file", "- [/] abc\n- [x] foo\n- [ ] bar", {
    headings: [],
    links: [],
    markers: [
      { line: 0, state: "/" },
      { line: 1, state: " " },
      { line: 2, state: " " },
      { line: 2, state: " " },
    ],
  });
  assert.deepEqual(
    x.tasks.map((t) => t.title),
    ["bar"],
  );
});
test("无候选不扫描围栏", () => {
  assert.equal(
    collect("example", "- [ ] code", { headings: [], links: [], markers: [] })
      .tasks.length,
    0,
  );
});
test("只把任务行上的链接视为直接提及", () => {
  const { groups } = project(notes, focus, "定义控制变量");
  assert.equal(groups.direct.length, 0);
  assert.equal(groups.related.length, 1);
});
test("同一笔记自引不会重复", () => {
  const x = fixture(focus, [[5, focus]]);
  assert.equal(project(map(x), focus, "").groups.local.length, 2);
  assert.equal(project(map(x), focus, "").groups.direct.length, 0);
});
test("i18n · 中英键与默认语言", () => {
  assert.equal(words("zh-TW").read, "只读预览");
  assert.equal(words("de").read, "Read-only preview");
  assert.deepEqual(
    Object.keys(words("zh")).sort(),
    Object.keys(words("en")).sort(),
  );
});
const s = "\ufeff前言🛰️\r\n  - [ ] **标题**  \r\n结尾";
test("单字符补丁保持 BOM、CRLF、缩进、尾随空格与 emoji", () => {
  const p = proposeCheck(s, s, 1, true);
  assert.equal(p.kind, "change");
  assert.equal(p.before, " ");
  assert.equal(
    s.slice(0, p.offset) + p.after + s.slice(p.offset + 1),
    s.replace("[ ]", "[x]"),
  );
});
test("旧版本不得定位写入", () =>
  assert.equal(proposeCheck(s, "x" + s, 1, true).kind, "stale"));
test("重复行不能自动绑定", () => {
  const dup = read("Other/重复.md");
  assert.equal(proposeCheck(dup, dup, 1, true).kind, "ambiguous");
});
test("不重复翻转，保留大写撤销依据", () => {
  const text = "- [X] item";
  assert.equal(proposeCheck(text, text, 0, true).kind, "unchanged");
  assert.equal(proposeCheck(text, text, 0, false).before, "X");
});
test("越界、非任务、未知状态均拒绝", () => {
  for (const n of [0, 2, 3, -1, NaN, 1.5])
    assert.equal(proposeCheck(s, s, n, true).kind, "invalid");
  assert.equal(proposeCheck("- [?] x", "- [?] x", 0, true).kind, "invalid");
});
test("1500 个确定性输入只允许一个字符变化", () => {
  let seed = 7701;
  for (let i = 0; i < 1500; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const line = seed % 12,
      eol = seed % 3 ? "\r\n" : "\n",
      status = [" ", "x", "X"][seed % 3];
    const str =
      ("🎯 文字" + eol).repeat(line) +
      " ".repeat(seed % 8) +
      "- [" +
      status +
      "] [[A|B]] " +
      (i % 2 ? "  " + eol : "");
    const p = proposeCheck(str, str, line, status === " ");
    assert.equal(p.kind, "change");
    assert.equal(
      str.slice(0, p.offset) + p.after + str.slice(p.offset + 1),
      str.replace("[" + status + "]", status === " " ? "[x]" : "[ ]"),
    );
  }
});
