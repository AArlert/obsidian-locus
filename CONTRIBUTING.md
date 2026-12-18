# Working on Locus

Start at the [development guide / 开发工作台](doc/development.md). It maps each user action to a spec, the owning interface and a regression case. For setup and the isolated vault, see the [fixture guide](README.md#try-the-fixture-vault).

Run `npm run docs -- --handover` and focus on one change, for example `npm run docs -- --focus B5 I05`. Before submitting, run `npm run check`. Report what you tested in Obsidian separately from unit tests, host doubles and component previews.

Use fictional notes only. Exclude private paths, credentials and personal screenshots. Follow the [project boundaries](AGENTS.md).
