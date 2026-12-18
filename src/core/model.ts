/** 每个键只在同一次索引中有效，禁止用作设备间的任务身份。 */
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
export interface Snapshot {
  markers: { line: number; state: string }[];
  headings: { line: number; title: string }[];
  links: { line: number; target: string }[];
}
export const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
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
/** 先按来源和行内引用分层，再做显示过滤。每个源项最多进入一组。 */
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
