import {
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
} from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

const MAX_LOG_ENTRIES = 3;
const LOG_FILE = "doc/log.md";
const LOG_ARCHIVE_DIR = join("doc", "log");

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

function parseLog(raw) {
  const parts = raw.split(/\n(?=## )/);
  if (parts[0]?.startsWith("## ")) {
    return { header: "", entries: parts.filter((s) => s.startsWith("## ")) };
  }
  return {
    header: parts[0] ?? "",
    entries: parts.slice(1).filter((s) => s.startsWith("## ")),
  };
}

function slugifyLogTitle(firstLine) {
  const title = firstLine.replace(/^##\s+/, "").trim();
  const clean = title
    .replace(/[·\s]+/g, "-")
    .replace(/[<>:"/\\|?*]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return clean || "entry";
}

function rewriteArchiveLinks(md) {
  let fence = false;
  return md
    .split("\n")
    .map((line) => {
      if (/^`{3,}/.test(line.trimStart())) {
        fence = !fence;
        return line;
      }
      if (fence) return line;
      return line.replace(/\]\(([^)\n]+)\)/g, (full, rawTarget) => {
        const raw = rawTarget.trim();
        if (/^(https?:|mailto:|#)/.test(raw)) return full;
        const hashIdx = raw.indexOf("#");
        const p = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
        const anchor = hashIdx >= 0 ? raw.slice(hashIdx) : "";
        if (!p) return full;
        const absTarget = resolve("doc", p);
        let rel = relative(resolve(LOG_ARCHIVE_DIR), absTarget).replaceAll(
          "\\",
          "/",
        );
        if (!rel) rel = ".";
        if (p.endsWith("/") && !rel.endsWith("/")) rel += "/";
        return `](${rel}${anchor})`;
      });
    })
    .join("\n");
}

function rotateLog() {
  const { header, entries } = parseLog(read(LOG_FILE));
  if (entries.length <= MAX_LOG_ENTRIES) return [];

  const kept = entries.slice(0, MAX_LOG_ENTRIES);
  const overflow = entries.slice(MAX_LOG_ENTRIES);
  mkdirSync(LOG_ARCHIVE_DIR, { recursive: true });

  const rotated = [];
  for (const entry of overflow) {
    const firstLine = entry.split("\n", 1)[0];
    const base = slugifyLogTitle(firstLine);
    let candidate = `${base}.md`;
    let seq = 2;
    while (existsSync(join(LOG_ARCHIVE_DIR, candidate))) {
      candidate = `${base}-${seq++}.md`;
    }
    const promoted = entry.trimEnd().replace(/^##\s+/, "# ");
    const archivePath = join(LOG_ARCHIVE_DIR, candidate);
    writeFileSync(archivePath, rewriteArchiveLinks(promoted) + "\n", "utf8");
    rotated.push(archivePath.replaceAll("\\", "/"));
  }

  const nextLog =
    (header.trimEnd() ? header.trimEnd() + "\n\n" : "") +
    kept.map((e) => e.trimEnd()).join("\n\n") +
    "\n";
  writeFileSync(LOG_FILE, nextLog, "utf8");
  return rotated;
}

const args = process.argv.slice(2);
for (const arg of args) {
  if (arg !== "--handover" && arg !== "--rotate-log") {
    fail(`unknown option ${arg}`);
  }
}

const rotated = args.includes("--rotate-log") ? rotateLog() : [];

const files = [
  "README.md",
  "README.zh-CN.md",
  "CONTRIBUTING.md",
  "AGENTS.md",
  ".github/pull_request_template.md",
  ...walk("doc").filter((f) => f.endsWith(".md")),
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

const { entries: logEntries } = parseLog(read(LOG_FILE));
const latestHandover = logEntries[0]?.trim();
if (!latestHandover) fail("doc/log.md missing ## handover entry");
if (logEntries.length > MAX_LOG_ENTRIES) {
  fail(
    `doc/log.md exceeds ${MAX_LOG_ENTRIES} entries (${logEntries.length}), run "npm run docs -- --rotate-log"`,
  );
}
for (const part of ["已做", "验证", "未验证", "下一步"]) {
  if (!new RegExp(`(\\*\\*${part}|###\\s+${part})`).test(latestHandover))
    fail(`doc/log.md latest entry missing required section: ${part}`);
}

if (args.includes("--handover")) {
  console.log(latestHandover);
} else if (args.includes("--rotate-log")) {
  console.log({
    documents: files.length,
    links,
    agentsLines,
    kept: logEntries.length,
    rotated,
  });
} else {
  console.log({ documents: files.length, links, agentsLines });
}
