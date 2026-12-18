import {
  categories,
  project,
  type Task,
  type Note,
  type Group,
} from "./core/model";
import type { Copy } from "./i18n";
/** 面板消费的窄只读数据源接口；面板不得直接修改 `notes` 集合。 */
export interface Source {
  notes: Map<string, Note>;
  active: string | null;
  busy: boolean;
  skipped: number;
  refresh(): void;
  open(task: Task, split: boolean): void;
}
function el<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  cls = "",
  text = "",
) {
  const elem = parent.ownerDocument.createElement(tag);
  elem.className = cls;
  elem.textContent = text;
  parent.append(elem);
  return elem;
}
function button(
  parent: HTMLElement,
  title: string,
  label: string,
  fn: (e: MouseEvent) => void,
) {
  const b = el(parent, "button", "", label);
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.onclick = fn;
  return b;
}
function ring(parent: HTMLElement, done: number, total: number) {
  const doc = parent.ownerDocument;
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 40 40");
  svg.setAttribute("aria-hidden", "true");
  for (const completed of [false, true]) {
    const c = doc.createElementNS(ns, "circle");
    c.setAttribute("cx", "20");
    c.setAttribute("cy", "20");
    c.setAttribute("r", "16");
    c.setAttribute("pathLength", "100");
    if (completed)
      c.setAttribute(
        "stroke-dasharray",
        String(total ? (done * 100) / total : 0) + " 100",
      );
    svg.append(c);
  }
  parent.append(svg);
}
const basename = (path: string) =>
  path.split("/").at(-1)!.replace(/\.md$/i, "");
/** 单窗格视图：独立持有锁定路径、范围、搜索词、完成筛选、折叠组与分页上限，重绘时恢复焦点与滚动位置。 */
export class Panel {
  private pinned: string | null = null;
  private all = false;
  private completed = false;
  private closed = new Set<Group>(["related"]);
  private limit = 60;
  private readonly body: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly context: HTMLButtonElement;
  private readonly everything: HTMLButtonElement;
  private readonly pin: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  constructor(
    private root: HTMLElement,
    private data: Source,
    private t: Copy,
  ) {
    root.replaceChildren();
    root.classList.add("locus");
    const toolbar = el(root, "div", "lc-controls");
    this.context = button(toolbar, t.context, t.context, () => {
      this.all = false;
      this.limit = 60;
      this.render();
    });
    this.everything = button(toolbar, t.all, t.all, () => {
      this.all = true;
      this.limit = 60;
      this.render();
    });
    this.pin = button(toolbar, t.pin, "◎", () => {
      this.pinned = this.pinned ? null : data.active;
      this.render();
    });
    button(toolbar, t.refresh, "↻", () => data.refresh());
    const field = el(root, "div", "lc-search");
    this.search = el(field, "input");
    this.search.type = "search";
    this.search.placeholder = t.search;
    this.search.setAttribute("aria-label", t.search);
    this.search.oninput = () => {
      this.search.value.trim()
        ? this.closed.delete("related")
        : this.closed.add("related");
      this.limit = 60;
      this.render();
    };
    this.toggle = button(field, t.show, "✓", () => {
      this.completed = !this.completed;
      this.render();
    });
    this.body = el(root, "div", "lc-body");
    this.status = el(root, "div", "lc-foot");
    this.status.setAttribute("role", "status");
    this.render();
  }
  destroy() {
    this.root.replaceChildren();
    this.root.classList.remove("locus");
  }
  render() {
    const { t, data, body } = this;
    const focus = this.all ? null : (this.pinned ?? data.active);
    const scroll = body.scrollTop;
    const selected = body.contains(body.ownerDocument.activeElement)
      ? body.ownerDocument.activeElement?.getAttribute("data-key")
      : null;
    body.replaceChildren();
    this.context.setAttribute("aria-pressed", String(!this.all));
    this.everything.setAttribute("aria-pressed", String(this.all));
    this.pin.setAttribute("aria-pressed", String(!!this.pinned));
    this.pin.disabled = this.all || (!data.active && !this.pinned);
    this.pin.title = this.pinned ? t.unpin : t.pin;
    this.pin.setAttribute("aria-label", this.pin.title);
    this.toggle.title = this.completed ? t.hide : t.show;
    this.toggle.setAttribute("aria-label", this.toggle.title);
    this.toggle.setAttribute("aria-pressed", String(this.completed));
    this.status.textContent = [
      t.read,
      data.busy ? t.loading : "",
      data.skipped ? t.unavailable + " " + data.skipped : "",
    ]
      .filter(Boolean)
      .join(" · ");
    if (!this.all && !focus) {
      el(body, "p", "lc-empty", t.none);
      return;
    }
    if (focus && !data.notes.has(focus)) {
      el(body, "p", "lc-empty", data.busy ? t.loading : t.missing);
      return;
    }
    const { groups, total, done } = project(
      data.notes,
      focus,
      this.search.value,
    );
    const header = el(body, "div", "lc-summary");
    ring(header, done, total);
    const desc = el(header, "div");
    el(desc, "strong", "", focus ? basename(focus) : t.all).title =
      focus ?? t.all;
    el(
      desc,
      "div",
      "lc-caption",
      total -
        done +
        " " +
        t.remaining +
        "  ·  " +
        done +
        " / " +
        total +
        " " +
        t.done,
    );
    if (!total) el(body, "p", "lc-empty", data.busy ? t.loading : t.empty);
    else if (total === done && !this.completed)
      button(body, t.show, t.show, () => this.toggle.click());
    for (const g of categories) {
      const entries = groups[g].filter((a) => this.completed || !a.done);
      if (!entries.length) continue;
      const folded = this.closed.has(g);
      const group = el(body, "div", "lc-group");
      const bar = button(group, t[g] + " " + entries.length, "", () => {
        if (folded) this.closed.delete(g);
        else this.closed.add(g);
        this.render();
      });
      bar.dataset.key = g;
      bar.className = "lc-group-label";
      bar.setAttribute("aria-expanded", String(!folded));
      el(bar, "span", "", folded ? "›" : "⌄");
      el(bar, "span", "", t[g]);
      el(bar, "span", "", String(entries.length));
      if (folded) continue;
      for (const task of entries.slice(0, this.limit)) {
        const title = task.title || t.noTitle;
        const where = task.path + " · " + (task.line + 1);
        const row = button(
          group,
          title + "\n" + t.source + " · " + where + "\n" + t.split,
          "",
          (e) => data.open(task, e.ctrlKey || e.metaKey),
        );
        row.dataset.key = task.path + ":" + task.line;
        row.className = "lc-row" + (task.done ? " lc-done" : "");
        row.setAttribute(
          "aria-label",
          [title, task.done ? t.done : t.remaining, where, t.source].join(", "),
        );
        el(row, "span", "lc-dot", task.done ? "✓" : "").setAttribute(
          "aria-hidden",
          "true",
        );
        const text = el(row, "span", "lc-content");
        el(text, "span", "lc-title", title);
        el(
          text,
          "span",
          "lc-caption",
          [basename(task.path), task.heading].filter(Boolean).join("  ›  "),
        );
        el(row, "span", "lc-jump", "↗").setAttribute("aria-hidden", "true");
      }
      if (entries.length > this.limit)
        button(group, t.more, t.more, () => {
          this.limit += 60;
          this.render();
        }).dataset.key = g + "more";
    }
    if (selected)
      Array.from(body.querySelectorAll("button"))
        .find((b) => b.dataset.key === selected)
        ?.focus({ preventScroll: true });
    body.scrollTop = scroll;
  }
}
