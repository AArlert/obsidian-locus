import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const focus = (...args) =>
  spawnSync(process.execPath, ["scripts/docs.mjs", "--focus", ...args], {
    encoding: "utf8",
  });

test("开发入口按节、接口、实验、场景混合定位，节选不溢出到下一节", () => {
  const r = focus("2.4#交互总则", "I08", "P07", "B5");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /## 交互总则/);
  assert.doesNotMatch(r.stdout, /## 先保护正在进行的动作/);
  for (const id of ["I08", "P07", "R07", "B5", "B6", "B7"])
    assert.ok(r.stdout.includes("| " + id + " |"));
  assert.equal(focus("B5").stdout, focus("R07").stdout);
  assert.match(focus("3.10").stdout, /# 3\.10 旧格式/);
});

test("缺失参数、未知接口和错误标题不能退回整章", () => {
  assert.match(focus().stderr, /missing focus query/);
  assert.match(focus("I9999").stderr, /unknown id I9999/);
  assert.match(focus("2.4#不存在").stderr, /unknown section/);
});

test("引用不存在的实验或遗漏验收场景时检查失败，原仓库保持不变", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "locus-docs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of [
    "AGENTS.md",
    "CONTRIBUTING.md",
    "README.md",
    "README.zh-CN.md",
    "doc",
    "scripts",
    "src",
    "tests",
    "styles.css",
    "package.json",
    "manifest.json",
    "versions.json",
    "package-lock.json",
  ])
    cpSync(path, join(dir, path), { recursive: true });
  const run = () =>
    spawnSync(process.execPath, ["scripts/docs.mjs"], {
      cwd: dir,
      encoding: "utf8",
    });
  const clean = run();
  assert.equal(clean.status, 0, clean.stderr);
  function reject(file, from, to, pattern) {
    const path = join(dir, "doc/spec", file);
    const original = readFileSync(path, "utf8");
    writeFileSync(path, original.replace(from, to));
    const result = run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, pattern);
    writeFileSync(path, original);
  }
  reject(
    "4.1-接口登记.md",
    "A10 B10 H9 P07",
    "A10 B10 H9 P999",
    /I08 unknown check P999/,
  );
  reject(
    "3.9-视觉与可达性.md",
    "[H11](../testplan/H-横向质量.md)",
    "",
    /R39 acceptance mismatch/,
  );
});
