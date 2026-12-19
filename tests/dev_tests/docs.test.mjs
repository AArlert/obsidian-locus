import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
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

function cloneWorkspace(t) {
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
  return dir;
}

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
  const dir = cloneWorkspace(t);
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
    (s) => s + "\n[不存在的小节](doc/spec/4-架构与工程.md#不存在的小节)\n",
    /broken anchor doc\/spec\/4-架构与工程\.md#不存在的小节/,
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

test("doc/log.md 超出 3 条时报错拦截，--rotate-log 自动滚入 doc/log/ 且幂等防覆盖", (t) => {
  const dir = cloneWorkspace(t);
  const logPath = join(dir, "doc", "log.md");
  const extraEntry = [
    "## 2026-12-17 · 旧基线检查",
    "",
    "**已做。** 核对 [章程](../AGENTS.md) 与 [BUG-001](bug/BUG-001.md) 和 [测试计划](testplan.md#常用检查命令)，保留外部链接 [示例](https://example.com) 与纯锚点 [同页](#小节)。",
    "",
    "### 小节",
    "",
    "```md",
    "[围栏内假链接](no-such-file.md)",
    "```",
    "",
    "**验证。** 仅作文档测试用。",
    "",
    "**未验证。** 未在宿主测试。",
    "",
    "**下一步。** 归档。",
  ].join("\n");

  const original = readFileSync(logPath, "utf8").trimEnd();
  writeFileSync(logPath, `${original}\n\n${extraEntry}\n`, "utf8");

  const blocked = runDocs(dir);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /doc\/log\.md exceeds 3 entries \(4\)/);

  const rotated = runDocs(dir, "--rotate-log");
  assert.equal(rotated.status, 0, rotated.stderr);

  const afterLog = readFileSync(logPath, "utf8");
  assert.equal((afterLog.match(/^## /gm) ?? []).length, 3);
  assert.equal(afterLog.includes("2026-12-17 · 旧基线检查"), false);

  const archivePath = join(dir, "doc", "log", "2026-12-17-旧基线检查.md");
  assert.equal(existsSync(archivePath), true);
  const archiveText = readFileSync(archivePath, "utf8");
  assert.match(archiveText, /^# 2026-12-17 · 旧基线检查/);
  assert.ok(archiveText.includes("[章程](../../AGENTS.md)"));
  assert.ok(archiveText.includes("[BUG-001](../bug/BUG-001.md)"));
  assert.ok(archiveText.includes("[测试计划](../testplan.md#常用检查命令)"));
  assert.ok(archiveText.includes("[示例](https://example.com)"));
  assert.ok(archiveText.includes("[同页](#小节)"));
  assert.ok(archiveText.includes("[围栏内假链接](no-such-file.md)"));

  // 滚完后常规校验通过，且重复执行 --rotate-log 幂等
  assert.equal(runDocs(dir).status, 0);
  const secondRotate = runDocs(dir, "--rotate-log");
  assert.equal(secondRotate.status, 0, secondRotate.stderr);
  assert.equal(readFileSync(logPath, "utf8"), afterLog);

  // 同名再滚一次时追加 -2 后缀，不覆盖已有归档
  writeFileSync(logPath, `${afterLog.trimEnd()}\n\n${extraEntry}\n`, "utf8");
  const thirdRotate = runDocs(dir, "--rotate-log");
  assert.equal(thirdRotate.status, 0, thirdRotate.stderr);
  const archivePath2 = join(dir, "doc", "log", "2026-12-17-旧基线检查-2.md");
  assert.equal(existsSync(archivePath2), true);
  assert.equal(readFileSync(archivePath, "utf8"), archiveText);
});
