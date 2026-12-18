import {
  ItemView,
  Plugin,
  Notice,
  TFile,
  getLanguage,
  parseLinktext,
  type WorkspaceLeaf,
} from "obsidian";
import { collect, type Note, type Task } from "./core/model";
import { Panel, type Source } from "./panel";
import { words } from "./i18n";

const VIEW = "locus-context";
class LocusView extends ItemView {
  panel?: Panel;
  constructor(
    leaf: WorkspaceLeaf,
    private owner: Locus,
  ) {
    super(leaf);
    this.icon = "scan-search";
  }
  getViewType() {
    return VIEW;
  }
  getDisplayText() {
    return "Locus";
  }
  async onOpen() {
    this.panel = new Panel(this.contentEl, this.owner, this.owner.copy);
    this.owner.attach(this.panel);
  }
  async onClose() {
    if (this.panel) {
      this.owner.detach(this.panel);
      this.panel.destroy();
    }
  }
}

/**
 * 唯一宿主适配层：管理命令与视图生存期，仅在有打开面板时维护内存索引；
 * `open` 导航前重读磁盘原文核对目标行，失配则提示并触发重索引。
 */
export default class Locus extends Plugin implements Source {
  readonly copy = words(getLanguage());
  readonly notes = new Map<string, Note>();
  private panels = new Set<Panel>();
  private pending = new Set<string>();
  private unavailable = new Set<string>();
  private running = false;
  private disposed = false;
  private timer: number | undefined;
  active: string | null = null;
  get busy() {
    return this.running || this.pending.size > 0;
  }
  get skipped() {
    return this.unavailable.size;
  }
  private paint() {
    for (const panel of this.panels) panel.render();
  }
  attach(panel: Panel) {
    this.panels.add(panel);
    if (this.panels.size === 1) this.refresh();
  }
  detach(panel: Panel) {
    this.panels.delete(panel);
    if (!this.panels.size) {
      this.pending.clear();
      this.notes.clear();
      this.unavailable.clear();
    }
  }
  async onload() {
    const { workspace: w, vault, metadataCache: cache } = this.app;
    this.registerView(VIEW, (leaf) => new LocusView(leaf, this));
    const show = async (side: boolean) => {
      const leaf = side
        ? (w.getLeavesOfType(VIEW).find((l) => l.getRoot() === w.rightSplit) ??
          w.getRightLeaf(true))
        : w.getLeaf("tab");
      if (leaf) {
        if (leaf.view.getViewType() !== VIEW)
          await leaf.setViewState({ type: VIEW, active: true });
        await w.revealLeaf(leaf);
      }
    };
    this.addRibbonIcon("scan-search", "Locus", () => void show(true));
    this.addCommand({
      id: "open",
      name: this.copy.open,
      callback: () => void show(true),
    });
    this.addCommand({
      id: "open-tab",
      name: this.copy.tab,
      callback: () => void show(false),
    });
    this.registerEvent(
      w.on("file-open", (f) => {
        if (f?.extension === "md") {
          this.active = f.path;
          this.paint();
        }
      }),
    );
    this.registerEvent(cache.on("changed", (f) => this.enqueue(f.path)));
    this.registerEvent(cache.on("resolve", (f) => this.enqueue(f.path)));
    this.registerEvent(
      vault.on("rename", (f, old) => {
        if (this.active === old) this.active = f.path;
        this.refresh();
      }),
    );
    this.registerEvent(
      vault.on("delete", (f) => {
        if (this.active === f.path) this.active = null;
        this.refresh();
      }),
    );
    w.onLayoutReady(() => {
      if (this.disposed) return;
      const f = w.getActiveFile();
      if (f?.extension === "md") this.active = f.path;
      this.refresh();
    });
  }
  onunload() {
    this.disposed = true;
    window.clearTimeout(this.timer);
    this.pending.clear();
    this.panels.clear();
    this.notes.clear();
  }
  refresh() {
    if (!this.panels.size || this.disposed) return;
    this.pending.clear();
    this.notes.clear();
    this.unavailable.clear();
    for (const f of this.app.vault.getMarkdownFiles()) this.pending.add(f.path);
    this.schedule();
    this.paint();
  }
  private enqueue(path: string) {
    if (!this.panels.size || this.disposed || !path.endsWith(".md")) return;
    this.pending.add(path);
    this.schedule();
  }
  private schedule() {
    if (this.running || this.timer !== undefined) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      void this.drain();
    }, 70);
  }
  private async drain() {
    this.running = true;
    try {
      while (this.panels.size && this.pending.size && !this.disposed) {
        const batch: string[] = [];
        for (const path of this.pending) {
          this.pending.delete(path);
          batch.push(path);
          if (batch.length === 8) break;
        }
        await Promise.all(batch.map((path) => this.index(path)));
        if (this.pending.size && this.notes.size % 120 === 0) this.paint();
      }
    } finally {
      this.running = false;
      this.paint();
    }
  }
  private async index(path: string) {
    const { vault, metadataCache: cache } = this.app;
    const f = vault.getFileByPath(path);
    if (!f) return;
    try {
      const meta = cache.getFileCache(f);
      if (!meta) {
        this.notes.delete(path);
        this.unavailable.add(path);
        return;
      }
      const links = (meta.links ?? []).flatMap((item) => {
        const link = parseLinktext(item.link).path;
        const dst = link ? cache.getFirstLinkpathDest(link, path) : f;
        return dst?.extension === "md"
          ? [{ line: item.position.start.line, target: dst.path }]
          : [];
      });
      const markers = (meta.listItems ?? []).flatMap((item) =>
        item.task !== undefined
          ? [{ line: item.position.start.line, state: item.task }]
          : [],
      );
      const headings = (meta.headings ?? []).map((h) => ({
        line: h.position.start.line,
        title: h.heading,
      }));
      const raw = markers.length ? await vault.cachedRead(f) : "";
      if (
        !this.panels.size ||
        this.disposed ||
        this.pending.has(path) ||
        vault.getFileByPath(path) !== f
      )
        return;
      this.notes.set(path, collect(path, raw, { markers, links, headings }));
      this.unavailable.delete(path);
    } catch {
      if (this.panels.size && !this.disposed && !this.pending.has(path)) {
        this.notes.delete(path);
        this.unavailable.add(path);
      }
    }
  }
  async open(task: Task, split: boolean) {
    const { vault, workspace } = this.app;
    try {
      const file = vault.getFileByPath(task.path);
      if (
        !(file instanceof TFile) ||
        (await vault.read(file)).split(/\r?\n/)[task.line] !== task.raw
      ) {
        new Notice(this.copy.missing);
        this.enqueue(task.path);
        return;
      }
      if (this.disposed) return;
      const leaf = split
        ? workspace.getLeaf("split")
        : workspace.getLeaf("tab");
      await leaf.openFile(file, { eState: { line: task.line } });
    } catch {
      new Notice(this.copy.error);
    }
  }
}
