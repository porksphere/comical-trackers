/**
 * The notices of the code a bundle inlines. A bundle carries other people's packages, and their
 * licences ask for their copyright line and licence text to travel with every copy, so the build
 * writes them into each bundle's opening comment and into THIRD_PARTY_NOTICES.md.
 *
 * What a bundle holds is read from the bundle itself: the bundler leaves a `// <path>` comment
 * above each module, and a package's directory is in that path. A package with no licence text to
 * be found stops the build.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface Notice {
  name: string;
  version: string;
  license: string;
  text: string;
}

/** Licences that ask for no more than their notice. Anything else is a decision, not a build. */
const PERMISSIVE = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "0BSD", "Apache-2.0"]);

/** The standard text, for a package that names its licence and author but ships no licence file. */
const STANDARD: Record<string, (holder: string) => string> = {
  ISC: (holder) =>
    `Copyright (c) ${holder}\n\n` +
    "Permission to use, copy, modify, and/or distribute this software for any purpose with or without " +
    "fee is hereby granted, provided that the above copyright notice and this permission notice appear " +
    "in all copies.\n\n" +
    'THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS ' +
    "SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE " +
    "AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES " +
    "WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, " +
    "NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE " +
    "OF THIS SOFTWARE.",
};

const MODULE_PATH = /^\/\/ (\S*\/node_modules\/(?:@[^/\s]+\/)?[^/\s]+)\//gm;

/** The directory of every installed package a built bundle holds, relative paths resolved from `root`. */
export function packageDirs(bundle: string, root: string): string[] {
  const dirs = new Set<string>();
  for (const match of bundle.matchAll(MODULE_PATH)) dirs.add(resolve(root, match[1]!));
  return [...dirs].sort();
}

function holderOf(author: unknown): string | undefined {
  const name = typeof author === "string" ? author : (author as { name?: string } | undefined)?.name;
  return name?.replace(/\s*[<(].*$/, "").trim() || undefined;
}

export function noticeOf(dir: string): Notice {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    name: string;
    version: string;
    license?: string;
    author?: unknown;
  };
  const id = `${pkg.name}@${pkg.version}`;
  const license = pkg.license;
  if (!license || !PERMISSIVE.has(license)) {
    throw new Error(`${id} is under "${license ?? "no licence"}", which the bundles don't ship under`);
  }
  const file = readdirSync(dir).find((f) => /^(licen[sc]e|copying)(\.(md|txt))?$/i.test(f));
  if (file) return { name: pkg.name, version: pkg.version, license, text: readFileSync(join(dir, file), "utf8").trim() };
  const holder = holderOf(pkg.author);
  const standard = STANDARD[license];
  if (!holder || !standard) throw new Error(`${id} ships no licence text, and none can be written for it`);
  return { name: pkg.name, version: pkg.version, license, text: standard(holder) };
}

/** The notices for a built bundle, by package name. */
export function noticesOf(bundle: string, root: string): Notice[] {
  return packageDirs(bundle, root)
    .map(noticeOf)
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

/** This repository's own licence, which covers what a bundle holds that isn't listed below it. */
export function ownLicense(root: string): string {
  const path = join(root, "LICENSE");
  if (!existsSync(path)) throw new Error(`no LICENSE in ${dirname(path)}`);
  return readFileSync(path, "utf8").trim();
}

/** A bundle's opening comment: its own licence, then each package's. */
export function banner(what: string, own: string, notices: Notice[]): string {
  const lines = [
    what,
    "",
    own,
    ...(notices.length > 0 ? ["", "This file includes the following packages, each under its own licence."] : []),
    ...notices.flatMap((n) => ["", `--- ${n.name} ${n.version} (${n.license})`, "", n.text]),
  ];
  // A licence text can't be allowed to close the comment it sits in.
  const body = lines.join("\n").replaceAll("*/", "* /");
  return `/*!\n${body.split("\n").map((line) => (line ? ` * ${line}` : " *")).join("\n")}\n */`;
}

export function markdown(intro: string, notices: Notice[]): string {
  const sections = notices.map((n) => `## ${n.name} ${n.version}\n\n${n.license}\n\n\`\`\`\n${n.text}\n\`\`\`\n`);
  return `# Third-party notices\n\n${intro}\n\n${sections.join("\n")}`;
}
