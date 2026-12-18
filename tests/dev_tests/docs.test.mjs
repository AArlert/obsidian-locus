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

const runDocs = (cwd, ...args) =>
  spawnSync(process.execPath, ["scripts/docs.mjs", ...args], {
    cwd,
    encoding: "utf8",
  });

test("docs --handover 只输出最新一条交接且包含四段必填结构，未知参数报错", () => {
  const ok = runDocs(process.cwd(), "--handover");
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^## /);
  for (const part of ["已做", "验证", "未验证", "下一步"])
    assert.ok(ok.stdout.includes(part), `missing ${part}`);
  assert.equal(
    (ok.stdout.match(/^## /gm) ?? []).length,
    1,
    "handover 应只打印最新一节，避免历史膨胀淹没注意力",
  );

  const bad = runDocs(process.cwd(), "--focus");
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /unknown option --focus/);
});

test("断链、错误标题锚点、AGENTS.md 超 150 行、交接漏写未验证均被拦截", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "locus-docs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of [
    ".github",
    "AGENTS.md",
    "CONTRIBUTING.md",
    "README.md",
    "README.zh-CN.md",
    "doc",
    "scripts",
    "src",
    "tests",
    "styles.css",
  ])
    cpSync(path, join(dir, path), { recursive: true });

  assert.equal(runDocs(dir).status, 0);

  function expectFail(relPath, mutate, pattern) {
    const file = join(dir, relPath);
    const original = readFileSync(file, "utf8");
    try {
      writeFileSync(file, mutate(original), "utf8");
      const res = runDocs(dir);
      assert.notEqual(res.status, 0);
      assert.match(res.stderr, pattern);
    } finally {
      writeFileSync(file, original, "utf8");
    }
  }

  expectFail(
    "AGENTS.md",
    (s) => s + "\n[不存在的文件](doc/no-such-file.md)\n",
    /broken link doc\/no-such-file\.md/,
  );
  expectFail(
    "AGENTS.md",
    (s) => s + "\n[不存在的小节](doc/engineering.md#不存在的小节)\n",
    /broken anchor doc\/engineering\.md#不存在的小节/,
  );
  expectFail(
    "AGENTS.md",
    (s) => s + "\n".repeat(160) + "尾行",
    /AGENTS\.md exceeds 150-line attention budget/,
  );
  expectFail(
    "doc/log.md",
    (s) => s.replace("**未验证。**", "已略过："),
    /missing required section: 未验证/,
  );
});
