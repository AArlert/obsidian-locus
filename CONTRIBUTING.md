# Working on Locus

Use Node.js 22.14+ and npm. Run `npm ci`, then `npm run check`. Use `npm run vault` for an isolated set of example notes. The watcher `npm run dev` builds into `dist/locus` only. It never deploys to a vault.

| Change | Inspect first | Evidence |
|---|---|---|
| Task identity or parsing | [Model](src/core/model.ts) and [snapshot rules](doc/spec/2.5-稳健性.md) | Minimal input, a counterexample and a regression test |
| Host or lifecycle | [Adapter](src/main.ts) | Cache changes, rename, deletion and teardown in a fixture vault |
| Interactions | [Panel](src/panel.ts), [copy](src/i18n.ts) and [design](doc/design/README.md) | Keyboard, narrow layout, both languages and a before/after example |
| Note changes | [Write contract](doc/spec/2.7-动作与写入.md) | Exact diff, conflict, failure, undo and recovery |

Include the relevant requirement or scenario ID. Keep proofs about pure functions separate from observations in Obsidian. Avoid personal vaults, credentials and unredacted screenshots. No CI job publishes builds or modifies a vault outside the checkout.

[中文开发流程](doc/development.md) · [Handover](doc/log.md)
