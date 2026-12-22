/**
 * Build all trackers to self-contained CJS bundles Comical can load. Output uses the transient
 * `.build/<id>/dist/tracker.js` layout (gitignored) so `comical registry publish --trackers-dir
 * ./.build` discovers them; the published index.json + served bundles land at the repo root.
 * @comical/* is resolved via tsconfig paths (local link to ../comical for now).
 *
 * Each bundle opens with the notices of the packages it holds, and THIRD_PARTY_NOTICES.md lists
 * them for the repo (notices.ts). Which packages those are is only known from a built bundle, so
 * each tracker is built twice: once to read them, once with the comment in place.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Notice, banner, markdown, noticesOf, ownLicense } from "./notices.ts";

const ROOT = import.meta.dir;

const trackers: Array<{ id: string; src: string }> = [
  { id: "anilist", src: "tracker.ts" },
  { id: "mal", src: "mal.ts" },
];

async function build(id: string, src: string, opening?: string): Promise<string> {
  const outdir = join(ROOT, ".build", id, "dist");
  const result = await Bun.build({
    entrypoints: [join(ROOT, "src", src)],
    outdir,
    target: "browser",
    format: "cjs",
    naming: "tracker.js",
    minify: false,
    sourcemap: "external",
    ...(opening ? { banner: opening } : {}),
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new AggregateError(result.logs, `${id} tracker build failed`);
  }
  return Bun.file(join(outdir, "tracker.js")).text();
}

const own = ownLicense(ROOT);
const all = new Map<string, Notice>();

for (const { id, src } of trackers) {
  const notices = noticesOf(await build(id, src), ROOT);
  for (const n of notices) all.set(`${n.name}@${n.version}`, n);
  await build(id, src, banner(`Comical tracker: ${id}. https://github.com/porksphere/comical-trackers`, own, notices));
  console.log(`✓ built → .build/${id}/dist/tracker.js (${notices.length} packages' notices)`);
}

writeFileSync(
  join(ROOT, "THIRD_PARTY_NOTICES.md"),
  markdown(
    "The tracker bundles this registry serves (`trackers/**/tracker.js`) include the packages below.\n" +
      "Their licences ask for their notices to travel with every copy: each bundle built since this\n" +
      "file was added also carries them in its opening comment.\n\n" +
      "This file is written by `bun run build`. Don't edit it by hand.",
    [...all.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version)),
  ),
);
