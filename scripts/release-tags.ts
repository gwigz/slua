// Pushes the tags `changeset publish` just made and gives each a GitHub release with its
// changelog section. changesets/action@v1 doesn't see the tags @changesets/cli 3 prints, so
// without this they stay on the runner. Run after publishing, with GH_TOKEN set. A tag that
// already has a release is left alone, so a rerun is safe.
//
//   bun scripts/release-tags.ts [<commit>]   (default HEAD)
import { $ } from "bun"

const commit = process.argv[2] ?? "HEAD"
const tags = (await $`git tag --points-at ${commit}`.text()).split("\n").filter(Boolean)

if (tags.length === 0) {
  console.log(`no tags at ${commit}`)
  process.exit(0)
}

/** Each package's name and folder, from every tracked package.json. */
const manifests = (await $`git ls-files package.json '**/package.json'`.text())
  .split("\n")
  .filter(Boolean)
const names = await Promise.all(manifests.map(async (file) => (await Bun.file(file).json()).name))
const folders: Record<string, string> = {}

manifests.forEach((file, i) => {
  if (typeof names[i] === "string") {
    folders[names[i]] = file.replace(/\/?package\.json$/, "") || "."
  }
})

/** A tag's package folder and version: `@scope/name@1.2.3`, or `v1.2.3` for a single package. */
function parse(tag: string): { folder: string; version: string } | undefined {
  const scoped = /^(.+)@(\d+\.\d+\.\d+.*)$/.exec(tag)
  const folder = scoped ? folders[scoped[1]!] : undefined

  if (scoped) {
    return folder === undefined ? undefined : { folder, version: scoped[2]! }
  }

  const single = /^v(\d+\.\d+\.\d+.*)$/.exec(tag)

  return single ? { folder: ".", version: single[1]! } : undefined
}

/** The `## <version>` section of a folder's CHANGELOG.md, without its heading. */
async function notes(folder: string, version: string): Promise<string> {
  const file = Bun.file(`${folder}/CHANGELOG.md`)

  if (!(await file.exists())) {
    return ""
  }

  const lines = (await file.text()).split("\n")
  const start = lines.findIndex((line) => line.trim() === `## ${version}`)

  if (start < 0) {
    return ""
  }

  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line.startsWith("## "))

  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim()
}

await $`git push origin ${tags.map((tag) => `refs/tags/${tag}`)}`

// One at a time, so GitHub lists the releases in tag order.
for (const tag of tags) {
  // oxlint-disable-next-line no-await-in-loop
  const exists = (await $`gh release view ${tag}`.nothrow().quiet()).exitCode === 0

  if (exists) {
    console.log(`${tag}: release exists`)

    continue
  }

  const found = parse(tag)
  // oxlint-disable-next-line no-await-in-loop
  const body = found ? await notes(found.folder, found.version) : ""

  // oxlint-disable-next-line no-await-in-loop
  await $`gh release create ${tag} --title ${tag} --verify-tag --notes ${body || tag}`
  console.log(`${tag}: released`)
}
