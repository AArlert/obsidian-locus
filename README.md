# Locus

**Find the tasks behind the note you’re reading.**
打开一篇笔记，找回散落在别处、指向它的待办。

[中文说明](README.zh-CN.md) · [Collaboration charter](AGENTS.md) · [Spec](doc/spec.md) · [Engineering](doc/spec/4-架构与工程.md) · [UX](doc/spec/2.2-体验与视觉.md) · [Test plan](doc/testplan.md)

![Locus showing a sample field guide alongside tasks written in the current note and tasks mentioning it](doc/design/panel.png)

*Component preview with sample notes. The panel on the right runs the project’s UI. The editor on the left is illustrative.*

## A task can live in a meeting note and surface in a project

Write this in a meeting note, then open **Field guide**.

```markdown
- [ ] Verify the [[Field guide]] captions
- [ ] Arrange the next photoshoot
```

Locus shows the first task under **Mentions this note**. The second stays tucked away under **In linked notes**. Tasks written in *Field guide* have their own group. Repeated links on one line count once.

## Development preview · 0.1.0

The current desktop build is **read-only**. Open the panel from the ribbon or use the **Locus** commands for a sidebar or tab. Pin a note, search across titles and source paths, show completed items, or switch to **All tasks**. Click a row to open its source in a new tab. Hold Ctrl or Cmd to request a split.

Locus reads Obsidian’s Markdown metadata and task lines locally. It keeps an in-memory index while a panel is open. No query blocks, extra IDs, remote services or persistent task database are required. Only resolved internal links on a task’s first line count as direct mentions. A progress ring counts recognized checkboxes in the current scope, including collapsed groups.

**Limits.** This preview targets ordinary unordered tasks with `[ ]`, `[x]` or `[X]`. Custom states, rich rendering, note edits, My Day, drag-and-drop and interactive graphs are future work. Links and source navigation still need verification in the desktop app. There is no published release or community store listing for this build.

## Try the fixture vault

With Node.js 22.14+ and npm, run from the repository root.

```sh
npm ci
npm run check
npm run vault
```

Open `test-vault` as a separate vault in Obsidian Desktop (development target 1.12.3+), enable Locus manually, and open `Work/收包顺序.md`. The panel should show **two direct mentions** from different notes. The fixture command refuses to overwrite an existing vault. A normal build places `main.js`, `styles.css` and `manifest.json` in `dist/locus/`.

Please use fictional notes for bug reports. The [roadmap](doc/spec/1-背景与路线.md) describes design goals, while [the handover](doc/log.md) tracks what has actually been built.
