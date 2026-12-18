import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build, stop } from "esbuild";
import { parseHTML } from "linkedom";

const code = await build({
  stdin: {
    contents:
      "export * from './src/core/model';export * from './src/panel';export * from './src/i18n';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
});
await stop();
const { collect, Panel, words } = await import(
  "data:text/javascript;base64," +
    Buffer.from(code.outputFiles[0].contents).toString("base64")
);

const readSample = (path) =>
  readFileSync("tests/user_tests/" + path, "utf8").replaceAll("\r\n", "\n");

const FOCUS = "Work/收包顺序.md";
const MEETING = "Work/周会.md";
const DAILY = "Daily/2026-12-18.md";
const RESEARCH = "Research/研究主题.md";

function buildFixtureNotes() {
  function parse(path, links = []) {
    const text = readSample(path);
    const lines = text.split("\n");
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
  const items = [
    parse(MEETING, [
      [2, FOCUS],
      [5, FOCUS],
    ]),
    parse(FOCUS, [
      [2, MEETING],
      [2, RESEARCH],
    ]),
    parse(DAILY, [
      [3, FOCUS],
      [3, FOCUS],
    ]),
    parse(RESEARCH, [[2, FOCUS]]),
  ];
  return new Map(items.map((n) => [n.path, n]));
}

function createHarness(lang = "zh-CN", overrides = {}) {
  const { document } = parseHTML(
    "<!doctype html><html><body><div id='left'></div><div id='right'></div></body></html>",
  );
  const opened = [];
  let refreshes = 0;
  const source = {
    notes: buildFixtureNotes(),
    active: FOCUS,
    busy: false,
    skipped: 0,
    refresh() {
      refreshes++;
    },
    open(task, split) {
      opened.push({ path: task.path, line: task.line, split });
    },
    ...overrides,
  };
  const copy = words(lang);
  const leftRoot = document.getElementById("left");
  const rightRoot = document.getElementById("right");
  const left = new Panel(leftRoot, source, copy);
  return {
    document,
    source,
    copy,
    left,
    leftRoot,
    rightRoot,
    opened,
    get refreshes() {
      return refreshes;
    },
  };
}

function groupInfo(root) {
  return Array.from(root.querySelectorAll(".lc-group-label")).map((btn) => {
    const spans = btn.querySelectorAll("span");
    return {
      key: btn.dataset.key,
      label: spans[1]?.textContent,
      count: Number(spans[2]?.textContent),
      expanded: btn.getAttribute("aria-expanded") === "true",
    };
  });
}

function typeSearch(root, value) {
  const input = root.querySelector(".lc-search input");
  input.value = value;
  input.oninput();
}

test("面板基线：三层分组计数、周边默认折叠、切换显示已完成不改变完成率分母", () => {
  const { leftRoot } = createHarness("zh-CN");

  assert.equal(
    leftRoot.querySelector(".lc-summary .lc-caption").textContent,
    "9 待办  ·  3 / 12 已完成",
  );
  assert.deepEqual(groupInfo(leftRoot), [
    { key: "local", label: "本页任务", count: 1, expanded: true },
    { key: "direct", label: "直接提及", count: 2, expanded: true },
    {
      key: "related",
      label: "相关笔记中的其他任务",
      count: 6,
      expanded: false,
    },
  ]);

  // 切换显示已完成：组头可见数增加，但 9 待办与 3 / 12 分母保持恒定
  const toggleBtn = leftRoot.querySelector(".lc-search button");
  assert.equal(toggleBtn.getAttribute("aria-pressed"), "false");
  toggleBtn.click();
  assert.equal(toggleBtn.getAttribute("aria-pressed"), "true");
  assert.equal(
    leftRoot.querySelector(".lc-summary .lc-caption").textContent,
    "9 待办  ·  3 / 12 已完成",
  );
  assert.deepEqual(
    groupInfo(leftRoot).map((g) => g.count),
    [2, 2, 8],
  );
});

test("双窗格隔离：锁定、展开与范围切换互不污染，全部任务下禁用锁定按钮", () => {
  const { source, copy, left, leftRoot, rightRoot } = createHarness("zh-CN");
  const right = new Panel(rightRoot, source, copy);

  // 左窗锁定《收包顺序》并展开周边；右窗保持跟随与默认折叠
  const [, , leftPin] = leftRoot.querySelectorAll(".lc-controls button");
  leftPin.click();
  assert.equal(leftPin.getAttribute("aria-pressed"), "true");
  leftRoot.querySelector('[data-key="related"]').click();
  assert.equal(
    leftRoot
      .querySelector('[data-key="related"]')
      .getAttribute("aria-expanded"),
    "true",
  );
  assert.equal(
    rightRoot
      .querySelector('[data-key="related"]')
      .getAttribute("aria-expanded"),
    "false",
  );

  // 外部活动文档切到《研究主题》：左窗不动，右窗跟随切换
  source.active = RESEARCH;
  left.render();
  right.render();
  assert.equal(
    leftRoot.querySelector(".lc-summary strong").textContent,
    "收包顺序",
  );
  assert.equal(
    rightRoot.querySelector(".lc-summary strong").textContent,
    "研究主题",
  );

  // 切换到全部任务时禁用锁定按钮，切回当前笔记恢复原锁定目标
  const [contextBtn, allBtn] = leftRoot.querySelectorAll(".lc-controls button");
  allBtn.click();
  assert.equal(leftPin.disabled, true);
  assert.equal(
    leftRoot.querySelector(".lc-summary strong").textContent,
    "全部任务",
  );
  contextBtn.click();
  assert.equal(leftPin.disabled, false);
  assert.equal(
    leftRoot.querySelector(".lc-summary strong").textContent,
    "收包顺序",
  );
});

test("空态与恢复入口：区分无活动目标、索引中、目标失联、结果全被完成开关隐藏", () => {
  const { source, left, leftRoot } = createHarness("zh-CN", { active: null });
  assert.equal(
    leftRoot.querySelector(".lc-empty").textContent,
    "打开一篇笔记，查看相关任务。",
  );

  // 目标尚未进索引：busy 时报正在索引，空闲时报来源已变
  source.active = "Work/未索引.md";
  source.busy = true;
  source.skipped = 2;
  left.render();
  assert.equal(leftRoot.querySelector(".lc-empty").textContent, "正在索引…");
  assert.ok(
    leftRoot.querySelector(".lc-foot").textContent.includes("暂不可用的笔记 2"),
  );

  source.busy = false;
  left.render();
  assert.equal(
    leftRoot.querySelector(".lc-empty").textContent,
    "来源已变，请刷新后重试。",
  );

  // 回到《收包顺序》，搜索仅命中已完成项「阅读基础规则」：不得谎报无匹配，须提供恢复按钮
  source.active = FOCUS;
  left.render();
  typeSearch(leftRoot, "阅读基础规则");
  assert.equal(leftRoot.querySelector(".lc-empty"), null);
  assert.equal(
    leftRoot.querySelector(".lc-summary .lc-caption").textContent,
    "0 待办  ·  1 / 1 已完成",
  );
  const revealBtn = Array.from(
    leftRoot.querySelectorAll(".lc-body > button"),
  ).find((b) => b.textContent === "显示已完成");
  assert.ok(revealBtn, "隐藏已完成导致结果全空时应提供就地显示已完成按钮");
  revealBtn.click();
  assert.equal(leftRoot.querySelectorAll(".lc-row").length, 1);
});

test("回源导航、分屏修饰键、英文回退与销毁释放", () => {
  const { left, leftRoot, opened } = createHarness("en");
  assert.equal(
    leftRoot.querySelector(".lc-foot").textContent,
    "Read-only preview",
  );
  const firstRow = leftRoot.querySelector(".lc-row");
  assert.ok(firstRow);
  firstRow.onclick({ ctrlKey: false, metaKey: false });
  firstRow.onclick({ ctrlKey: true, metaKey: false });
  assert.equal(opened.length, 2);
  assert.equal(opened[0].split, false);
  assert.equal(opened[1].split, true);

  left.destroy();
  assert.equal(leftRoot.classList.contains("locus"), false);
  assert.equal(leftRoot.children.length, 0);
});

test(
  "BUG-001：搜索前手工展开周边组，搜索后再清空仍应恢复手工展开状态",
  { todo: "待修：见 doc/bugs/BUG-001.md" },
  () => {
    const { leftRoot } = createHarness("zh-CN");
    leftRoot.querySelector('[data-key="related"]').click();
    assert.equal(
      leftRoot
        .querySelector('[data-key="related"]')
        .getAttribute("aria-expanded"),
      "true",
    );

    typeSearch(leftRoot, "定义控制变量");
    typeSearch(leftRoot, "");
    assert.equal(
      leftRoot
        .querySelector('[data-key="related"]')
        .getAttribute("aria-expanded"),
      "true",
    );
  },
);

test(
  "BUG-002：完整索引下搜索无匹配词（total === 0）时不应渲染空进度环 SVG",
  { todo: "待修：见 doc/bugs/BUG-002.md" },
  () => {
    const { leftRoot } = createHarness("zh-CN");
    typeSearch(leftRoot, "绝不会命中的关键词");
    assert.equal(
      leftRoot.querySelector(".lc-empty")?.textContent,
      "没有匹配的任务",
    );
    // 断言布尔值而非直接传入 linkedom DOM 节点，避免 node:test 跨进程序列化循环节点卡死
    assert.equal(Boolean(leftRoot.querySelector(".lc-summary svg")), false);
  },
);
