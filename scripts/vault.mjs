import { cp, mkdir, readdir } from "node:fs/promises";
import { resolve } from "node:path";
const target = resolve("test-vault");
try {
  await mkdir(target);
} catch (e) {
  if (e.code !== "EEXIST") throw e;
  throw Error(
    "test-vault already exists. Rename it before creating another copy.",
  );
}
for (const name of await readdir("tests/user_tests"))
  await cp("tests/user_tests/" + name, target + "/" + name, {
    recursive: true,
    errorOnExist: true,
    force: false,
  });
await cp("dist/locus", target + "/.obsidian/plugins/locus", {
  recursive: true,
  errorOnExist: true,
  force: false,
});
console.log("Open test-vault in Obsidian and enable Locus manually.");
