import { test } from "node:test";
import { strict as assert } from "node:assert";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";
const bundle = await build({
  entryPoints: ["src/main.ts"],
  write: false,
  bundle: true,
  format: "cjs",
  external: ["obsidian"],
});
function setup() {
  class TFile {
    path = "note.md";
    extension = "md";
  }
  const file = new TFile(),
    notices = [],
    hits = [];
  const mod = { exports: {} };
  const listeners = {};
  const event = (k, cb) => {
    listeners[k] = cb;
  };
  const host = {
    Plugin: class {},
    TFile,
    ItemView: class {},
    getLanguage: () => "en",
    parseLinktext: (path) => ({ path }),
    Notice: class {
      constructor(s) {
        notices.push(s);
      }
    },
  };
  const timers = [];
  runInNewContext(bundle.outputFiles[0].text, {
    module: mod,
    require: (path) => {
      assert.equal(path, "obsidian");
      return host;
    },
    window: { setTimeout: (f) => timers.push(f), clearTimeout: () => {} },
  });
  const plugin = new mod.exports.default();
  Object.assign(plugin, {
    addCommand() {},
    addRibbonIcon() {},
    registerView() {},
    registerEvent() {},
  });
  const workspace = {
    on: event,
    getActiveFile: () => file,
    onLayoutReady: (f) => f(),
    getLeaf: (k) => ({
      openFile: (f, s) => hits.push([f.path, k, s.eState.line]),
    }),
  };
  const vault = {
    on: event,
    getMarkdownFiles: () => [file],
    getFileByPath: () => file,
    cachedRead: async () => "- [ ] task",
    read: async () => "- [ ] task",
  };
  const metadataCache = {
    on: event,
    getFileCache: () => ({
      listItems: [{ task: " ", position: { start: { line: 0 } } }],
    }),
  };
  plugin.app = { workspace, vault, metadataCache };
  return { plugin, vault, notices, hits, timers, listeners, metadataCache };
}
const tick = () => new Promise((r) => setImmediate(r));
test("无面板不读取，打开时索引并检查来源，Ctrl 分屏", async () => {
  const { plugin, timers, hits, notices, vault } = setup();
  await plugin.onload();
  assert.equal(timers.length, 0);
  plugin.attach({ render() {} });
  timers.shift()();
  await tick();
  const task = plugin.notes.get("note.md").tasks[0];
  await plugin.open(task, true);
  assert.deepEqual(hits, [["note.md", "split", 0]]);
  vault.read = async () => "- [ ] other";
  await plugin.open(task, false);
  assert.equal(hits.length, 1);
  assert.equal(notices.length, 1);
});
test("同一路径修改事件合并，旧读取不覆盖新版本", async () => {
  const { plugin, timers, listeners, vault } = setup();
  let finish;
  vault.cachedRead = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  await plugin.onload();
  plugin.attach({ render() {} });
  timers.shift()();
  listeners.changed({ path: "note.md" });
  listeners.resolve({ path: "note.md" });
  vault.cachedRead = async () => "- [ ] updated";
  finish("- [ ] old");
  await tick();
  assert.equal(plugin.notes.get("note.md").tasks[0].title, "updated");
  assert.equal(timers.length, 0);
});
test("在途文件被删除后不复活", async () => {
  const { plugin, timers, vault, listeners } = setup();
  let finish;
  vault.cachedRead = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  await plugin.onload();
  plugin.attach({ render() {} });
  timers.shift()();
  vault.getMarkdownFiles = () => [];
  vault.getFileByPath = () => null;
  listeners.delete({ path: "note.md" });
  finish("- [ ] obsolete");
  await tick();
  assert.equal(plugin.notes.size, 0);
});
test("宿主缓存尚未就绪，给出不完整计数", async () => {
  const { plugin, timers, metadataCache } = setup();
  metadataCache.getFileCache = () => null;
  await plugin.onload();
  plugin.attach({ render() {} });
  timers.shift()();
  await tick();
  assert.equal(plugin.skipped, 1);
  assert.equal(plugin.notes.size, 0);
});
test("关闭最后一个面板不再保留任务", async () => {
  const { plugin, timers } = setup(),
    panel = { render() {} };
  await plugin.onload();
  plugin.attach(panel);
  timers.shift()();
  await tick();
  assert.equal(plugin.notes.size, 1);
  plugin.detach(panel);
  assert.equal(plugin.notes.size, 0);
  plugin.onunload();
});
