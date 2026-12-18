/**
 * 仅供离线验证。调用方还需证明候选属于当前文档快照。
 * 此函数不访问宿主、不做跨版本重定位，也不负责并发控制。
 */
export function proposeCheck(
  expected: string,
  current: string,
  line: number,
  checked: boolean,
) {
  if (expected !== current) return { kind: "stale" } as const;
  if (!Number.isSafeInteger(line) || line < 0)
    return { kind: "invalid" } as const;
  const lines = current.split("\n");
  const original = lines[line];
  if (original === undefined) return { kind: "invalid" } as const;
  const read = (s: string) =>
    /^(\uFEFF?[ \t]*-[ \t]+\[)([ xX])(\][ \t]+.+)$/u.exec(s.replace(/\r$/, ""));
  const m = read(original);
  if (!m) return { kind: "invalid" } as const;
  // 同文有重复标题时，待关联请求不根据行号猜测。
  if (lines.filter((s) => read(s)?.[3]?.trim() === m[3]!.trim()).length > 1)
    return { kind: "ambiguous" } as const;
  if ((m[2] !== " ") === checked) return { kind: "unchanged" } as const;
  const offset =
    lines.slice(0, line).reduce((sum, s) => sum + s.length + 1, 0) +
    m[1]!.length;
  return {
    kind: "change",
    offset,
    before: m[2]!,
    after: checked ? "x" : " ",
  } as const;
}
