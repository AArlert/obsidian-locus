import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

const read = (f) => readFileSync(f, "utf8").replaceAll("\r\n", "\n");
const fail = (m) => {
  throw new Error(m);
};
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );
const stripFences = (txt) =>
  txt
    .split("\n")
    .reduce(
      (acc, line) => {
        if (/^`{3,}/.test(line.trimStart())) acc.fence = !acc.fence;
        else if (!acc.fence) acc.lines.push(line);
        return acc;
      },
      { fence: false, lines: [] },
    )
    .lines.join("\n");
const slug = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-");

const headingsCache = new Map();
function headingsOf(absPath) {
  if (!headingsCache.has(absPath)) {
    const set = new Set();
    for (const m of stripFences(read(absPath)).matchAll(/^#{1,6}\s+(.+)$/gm))
      set.add(slug(m[1]));
    headingsCache.set(absPath, set);
  }
  return headingsCache.get(absPath);
}

const archiveDir = join("doc", "archive");
const archiveIndex = join(archiveDir, "README.md");
const files = [
  "README.md",
  "README.zh-CN.md",
  "CONTRIBUTING.md",
  "AGENTS.md",
  ".github/pull_request_template.md",
  ...walk("doc").filter(
    (f) =>
      f.endsWith(".md") && (!f.startsWith(archiveDir) || f === archiveIndex),
  ),
];

let links = 0;
for (const f of files) {
  const txt = stripFences(read(f));
  const base = f.startsWith(".github") ? "." : dirname(f);
  for (const m of txt.matchAll(/\]\(([^)\n]+)\)/g)) {
    const raw = m[1].trim();
    if (/^(https?:|mailto:)/.test(raw)) continue;
    const [p, anchor] = raw.split("#", 2);
    const target = p ? resolve(base, p) : resolve(f);
    if (!existsSync(target)) fail(`${f} broken link ${p}`);
    if (anchor && target.endsWith(".md")) {
      const key = slug(decodeURIComponent(anchor));
      if (!headingsOf(target).has(key))
        fail(`${f} broken anchor ${raw} (slug: ${key})`);
    }
    links++;
  }
}

const agentsLines = read("AGENTS.md").trimEnd().split("\n").length;
if (agentsLines > 150)
  fail(`AGENTS.md exceeds 150-line attention budget (${agentsLines})`);

const logSections = read("doc/log.md").split(/\n(?=## )/);
const latestHandover = logSections.find((s) => s.startsWith("## "))?.trim();
if (!latestHandover) fail("doc/log.md missing ## handover entry");
for (const part of ["已做", "验证", "未验证", "下一步"]) {
  if (!new RegExp(`(\\*\\*${part}|###\\s+${part})`).test(latestHandover))
    fail(`doc/log.md latest entry missing required section: ${part}`);
}

const args = process.argv.slice(2);
for (const arg of args) if (arg !== "--handover") fail(`unknown option ${arg}`);

if (args.includes("--handover")) {
  console.log(latestHandover);
} else {
  console.log({ documents: files.length, links, agentsLines });
}
