import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { build, stop } from "esbuild";

const read = (f) => readFileSync(f, "utf8").replaceAll("\r\n", "\n");
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );

/**
 * 架构红线 1：M0 写 API 白名单（当前为空集合）。
 * 未来任何里程碑若要开放写回，必须经用户按 T3 批准后显式在此处登记文件。
 */
const WRITE_API_ALLOWLIST = new Set();

const UNCONDITIONAL_WRITE_PROPS = new Set([
  "modify",
  "modifyBinary",
  "process",
  "create",
  "createBinary",
  "createFolder",
  "trash",
  "renameFile",
  "processFrontMatter",
  "write",
  "writeBinary",
  "mkdir",
  "rmdir",
  "saveData",
  "replaceRange",
  "replaceSelection",
  "setLine",
  "transaction",
]);
const HOST_TARGETED_WRITE_PROPS = new Set([
  "append",
  "delete",
  "remove",
  "rename",
  "copy",
]);
const FORBIDDEN_SECURITY_PROPS = new Set([
  "innerHTML",
  "outerHTML",
  "insertAdjacentHTML",
  "srcdoc",
  "requestUrl",
]);
const FORBIDDEN_SECURITY_GLOBALS = new Set([
  "eval",
  "Function",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "Worker",
  "importScripts",
  "requestUrl",
  "request",
]);
const FORBIDDEN_CORE_IDENTIFIERS = new Set([
  "document",
  "window",
  "globalThis",
  "self",
  "navigator",
  "location",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "HTMLElement",
  "Element",
  "Document",
  "Window",
]);

function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (
    ts.isElementAccessExpression(node) &&
    node.argumentExpression &&
    (ts.isStringLiteral(node.argumentExpression) ||
      ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
  ) {
    return node.argumentExpression.text;
  }
  return null;
}

export function auditTypeScript(relPath, content) {
  const norm = relPath.replaceAll("\\", "/");
  const isCore = norm.startsWith("src/core/");
  const isI18n = norm === "src/i18n.ts";
  const allowWrite = WRITE_API_ALLOWLIST.has(norm);
  const sf = ts.createSourceFile(
    norm,
    content,
    ts.ScriptTarget.ES2022,
    true,
    ts.ScriptKind.TS,
  );
  const errors = [];
  const report = (node, rule, detail) => {
    const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    errors.push(`${norm}:${pos.line + 1} [${rule}] ${detail}`);
  };

  function visit(node) {
    // 1. 模块导入检查
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const spec = node.moduleSpecifier.text;
      if (isCore && (spec === "obsidian" || spec.startsWith("../"))) {
        report(
          node,
          "core-purity",
          `src/core 禁止依赖宿主或外层模块 "${spec}"`,
        );
      }
      if (
        spec === "obsidian" &&
        ts.isImportDeclaration(node) &&
        node.importClause?.namedBindings &&
        ts.isNamedImports(node.importClause.namedBindings)
      ) {
        for (const el of node.importClause.namedBindings.elements) {
          const imported = (el.propertyName ?? el.name).text;
          if (imported === "requestUrl" || imported === "request") {
            report(el, "security-surface", `禁止导入联网 API "${imported}"`);
          }
        }
      }
    }

    if (ts.isCallExpression(node)) {
      if (
        isCore &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require"))
      ) {
        report(node, "core-purity", "src/core 禁止动态加载外部模块");
      }
    }

    // 2. 属性与下标访问检查（写 API、安全面、纯函数随机/时钟）
    const prop = memberName(node);
    if (prop) {
      const recv = node.expression.getText(sf);
      if (FORBIDDEN_SECURITY_PROPS.has(prop)) {
        report(node, "security-surface", `禁止使用危险属性/方法 "${prop}"`);
      }
      if (
        (prop === "write" || prop === "writeln") &&
        /\bdocument\b/.test(recv)
      ) {
        report(node, "security-surface", `禁止调用 document.${prop}`);
      }
      if (!allowWrite) {
        if (UNCONDITIONAL_WRITE_PROPS.has(prop)) {
          report(
            node,
            "write-api-allowlist",
            `未授权写操作 API "${prop}"（当前处于只读门禁）`,
          );
        } else if (
          HOST_TARGETED_WRITE_PROPS.has(prop) &&
          /(?:^|\.)(vault|adapter|fileManager|editor)$/i.test(recv)
        ) {
          report(
            node,
            "write-api-allowlist",
            `未授权宿主写操作 "${recv}.${prop}"`,
          );
        }
      }
      if (isCore) {
        if (
          (recv === "Date" && prop === "now") ||
          (recv === "performance" && prop === "now") ||
          (recv === "Math" && prop === "random")
        ) {
          report(
            node,
            "core-purity",
            `src/core 纯函数禁止隐式读取非确定性 "${recv}.${prop}"`,
          );
        }
      }
    }

    if (
      isCore &&
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "Date" &&
      (!node.arguments || node.arguments.length === 0)
    ) {
      report(node, "core-purity", "src/core 禁止无参 new Date() 读取系统时钟");
    }

    // 3. 全局标识符检查
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const isPropName =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        ((ts.isPropertyAssignment(parent) ||
          ts.isPropertySignature(parent) ||
          ts.isMethodDeclaration(parent) ||
          ts.isParameter(parent) ||
          ts.isImportSpecifier(parent)) &&
          parent.name === node);
      if (!isPropName) {
        if (FORBIDDEN_SECURITY_GLOBALS.has(node.text)) {
          report(
            node,
            "security-surface",
            `禁止使用联网或动态执行全局对象 "${node.text}"`,
          );
        }
        if (isCore && FORBIDDEN_CORE_IDENTIFIERS.has(node.text)) {
          report(
            node,
            "core-purity",
            `src/core 禁止访问宿主/浏览器全局标识 "${node.text}"`,
          );
        }
      }
    }

    // 4. 界面文案集中检查（除 i18n.ts 外禁止在代码字符串字面量硬编码中文）
    if (!isI18n) {
      const text =
        ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
          ? node.text
          : ts.isTemplateHead(node) ||
              ts.isTemplateMiddle(node) ||
              ts.isTemplateTail(node)
            ? node.text
            : null;
      if (text && /[\p{Script=Han}]/u.test(text)) {
        report(
          node,
          "i18n-integrity",
          `界面文案必须集中于 src/i18n.ts，禁止硬编码中文 "${text}"`,
        );
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);
  return errors;
}

function splitTopLevelCommas(selectorList) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selectorList.length; i++) {
    const ch = selectorList[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      parts.push(selectorList.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(selectorList.slice(start).trim());
  return parts.filter(Boolean);
}

export function auditCssScope(cssText) {
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
  const errors = [];
  if (/@import\b/i.test(clean)) {
    errors.push("styles.css 禁止 @import 外部或未隔离样式");
  }

  function checkBlock(blockText) {
    let i = 0;
    while (i < blockText.length) {
      while (i < blockText.length && /\s/.test(blockText[i])) i++;
      if (i >= blockText.length) break;
      const open = blockText.indexOf("{", i);
      if (open < 0) break;
      const header = blockText.slice(i, open).trim();
      let depth = 1;
      let close = open + 1;
      while (close < blockText.length && depth > 0) {
        if (blockText[close] === "{") depth++;
        else if (blockText[close] === "}") depth--;
        close++;
      }
      const inner = blockText.slice(open + 1, close - 1);
      if (header.startsWith("@")) {
        if (/^@(container|media|supports)\b/.test(header)) {
          checkBlock(inner);
        } else {
          errors.push(`未授权的 CSS at-rule: "${header}"`);
        }
      } else {
        for (const sel of splitTopLevelCommas(header)) {
          if (!/^\.locus(?![a-zA-Z0-9_-])/.test(sel)) {
            errors.push(`CSS 选择器必须限定在 .locus 作用域内: "${sel}"`);
          }
        }
      }
      i = close;
    }
  }

  checkBlock(clean);
  return errors;
}

test("架构红线：src 全量通过只读白名单、core 纯度、零联网/innerHTML 与文案集中检查", () => {
  const tsFiles = walk("src").filter((f) => f.endsWith(".ts"));
  assert.ok(tsFiles.length >= 5);
  const violations = tsFiles.flatMap((f) => auditTypeScript(f, read(f)));
  assert.deepEqual(violations, []);
});

test("门禁自检：故意注入越界代码时，每类架构门禁均能准确拦截", () => {
  assert.match(
    auditTypeScript("src/main.ts", `await this.app.vault.modify(f, "x");`).join(
      "\n",
    ),
    /write-api-allowlist/,
  );
  assert.match(
    auditTypeScript("src/main.ts", `await vault["process"](f, (s) => s);`).join(
      "\n",
    ),
    /write-api-allowlist/,
  );
  assert.match(
    auditTypeScript("src/main.ts", `await vault.delete(f);`).join("\n"),
    /write-api-allowlist/,
  );
  assert.match(
    auditTypeScript("src/main.ts", `await this.saveData({});`).join("\n"),
    /write-api-allowlist/,
  );
  assert.match(
    auditTypeScript(
      "src/core/model.ts",
      `import { TFile } from "obsidian"; export const t = Date.now() + window.innerWidth;`,
    ).join("\n"),
    /core-purity/,
  );
  assert.match(
    auditTypeScript(
      "src/panel.ts",
      `el.innerHTML = "<b>x</b>"; fetch("https://example.com");`,
    ).join("\n"),
    /security-surface/,
  );
  assert.match(
    auditTypeScript("src/panel.ts", `const label = "硬编码中文";`).join("\n"),
    /i18n-integrity/,
  );
});

test("样式作用域：styles.css 全部规则（含 @container 内部）均限定在 .locus 下", () => {
  assert.deepEqual(auditCssScope(read("styles.css")), []);
  assert.match(
    auditCssScope(`.locus .ok, button { color: red; }`).join("\n"),
    /button/,
  );
  assert.match(
    auditCssScope(`@container (max-width: 300px) { body { margin: 0; } }`).join(
      "\n",
    ),
    /body/,
  );
});

test("双语字典与版本元数据：i18n 中英键值完整非空，package / manifest / versions 三处一致", async () => {
  const bundle = await build({
    entryPoints: ["src/i18n.ts"],
    bundle: true,
    write: false,
    format: "esm",
  });
  await stop();
  const { words } = await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
  const en = words("en");
  const zh = words("zh-CN");
  assert.deepEqual(Object.keys(zh), Object.keys(en));
  for (const key of Object.keys(en)) {
    assert.ok(en[key].trim().length > 0, `en.${key} empty`);
    assert.ok(zh[key].trim().length > 0, `zh.${key} empty`);
  }

  const pkg = JSON.parse(read("package.json"));
  const manifest = JSON.parse(read("manifest.json"));
  const versions = JSON.parse(read("versions.json"));
  assert.equal(pkg.version, manifest.version);
  assert.equal(versions[manifest.version], manifest.minAppVersion);
});

test("虚构样本库基线：已知答案与重名歧义反例未漂移", () => {
  const workTasks = walk("tests/user_tests/Work")
    .flatMap((f) => read(f).split("\n"))
    .filter((l) => /^\s*- \[[ xX]\]/.test(l));
  assert.equal(workTasks.length, 8);
  assert.equal(workTasks.filter((l) => /\[[xX]\]/.test(l)).length, 3);
  assert.equal(workTasks.filter((l) => l.includes("#DV")).length, 3);

  const dup = read("tests/user_tests/Other/重复.md")
    .split("\n")
    .filter((l) => l.trim() === "- [ ] 买牛奶");
  assert.equal(dup.length, 2);
});
