/**
 * 单次内存快照中的任务投影。
 * `path` 与零基 `line` 仅在本次快照内有效，严禁当作跨版本或跨设备的永久身份；
 * `raw` 保留首行原文供回源比对，`title` 仅用于展示，`targets` 仅收录任务首行自身解析成功的内链。
 */
export interface Task {
  path: string;
  line: number;
  raw: string;
  title: string;
  heading: string;
  done: boolean;
  targets: string[];
}
export interface Note {
  path: string;
  targets: Set<string>;
  tasks: Task[];
}
/** 宿主缓存提取出的单文件零基行坐标候选（`markers`、`headings`、`links` 共用同一套原文行号）。 */
export interface Snapshot {
  markers: { line: number; state: string }[];
  headings: { line: number; title: string }[];
  links: { line: number; target: string }[];
}
export const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/**
 * 单文件纯归集：对照宿主候选与真实首行核对普通二态复选框（`[ ]` / `[x]` / `[X]`）。
 * 越界、重复行或状态符不符均跳过；无候选时不自行扫描正文（避免误收代码块伪任务）。
 */
export function collect(path: string, text: string, meta: Snapshot): Note {
  const lines = text.split(/\r?\n/);
  const targets = new Set<string>();
  const lineTargets = new Map<number, Set<string>>();
  for (const { line, target } of meta.links) {
    targets.add(target);
    const refs = lineTargets.get(line) ?? new Set<string>();
    refs.add(target);
    lineTargets.set(line, refs);
  }
  const tasks: Task[] = [];
  const seen = new Set<number>();
  const heads = [...meta.headings].sort((a, b) => a.line - b.line);
  let heading = "",
    i = 0;
  for (const { line, state } of [...meta.markers].sort(
    (a, b) => a.line - b.line,
  )) {
    const raw = lines[line];
    if (raw === undefined || seen.has(line)) continue;
    // 宿主识别列表项后，再核对真实首行。拒绝推测自定义状态。
    const m = /^\uFEFF?[ \t]*[-+*][ \t]+\[([ xX])\](?:[ \t]+(.*)|$)/u.exec(raw);
    if (!m || m[1] !== state) continue;
    while (i < heads.length && heads[i]!.line < line)
      heading = heads[i++]!.title;
    seen.add(line);
    const title = (m[2] ?? "")
      .trim()
      .replace(
        /\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]/gu,
        (_, name: string, alias?: string) => alias || name,
      );
    tasks.push({
      path,
      line,
      raw,
      title,
      heading,
      done: state !== " ",
      targets: [...(lineTargets.get(line) ?? [])],
    });
  }
  return { path, targets, tasks };
}
export const categories = ["local", "direct", "related", "all"] as const;
export type Group = (typeof categories)[number];
/**
 * 纯内存查询与分层统计：`focus === null` 时归入 `all`；指定目标时取目标及其双向一跳邻居，
 * 按 `local > direct > related` 互斥归入最强证据组。`total` 与 `done` 在隐藏完成项和分页前统计。
 */
export function project(
  notes: ReadonlyMap<string, Note>,
  focus: string | null,
  query: string,
) {
  const groups: Record<Group, Task[]> = {
    local: [],
    direct: [],
    related: [],
    all: [],
  };
  const out = focus ? notes.get(focus)?.targets : undefined;
  const q = query.trim().toLowerCase();
  let total = 0,
    done = 0;
  for (const path of [...notes.keys()].sort(byPath)) {
    const note = notes.get(path)!;
    const neighbor = !!focus && (out?.has(path) || note.targets.has(focus));
    if (focus && path !== focus && !neighbor) continue;
    for (const task of note.tasks) {
      if (
        q &&
        ![task.title, task.raw, task.heading, path, ...task.targets].some((s) =>
          s.toLowerCase().includes(q),
        )
      )
        continue;
      const group = !focus
        ? "all"
        : path === focus
          ? "local"
          : task.targets.includes(focus)
            ? "direct"
            : "related";
      groups[group].push(task);
      total++;
      if (task.done) done++;
    }
  }
  return { groups, total, done };
}
