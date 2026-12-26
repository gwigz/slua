import { expect, it, spyOn } from "bun:test"
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { ViewerClient } from "../../client"
import { parseCliArgs } from "../args"
import { createReporter } from "../output"
import { logsCommand } from "./logs"

it("replays saved logs offline without opening a viewer connection", async () => {
  const root = await mkdtemp(join(tmpdir(), "slua-replay-"))
  const cwd = spyOn(process, "cwd").mockReturnValue(root)
  const connect = spyOn(ViewerClient, "connect").mockRejectedValue(new Error("offline"))

  try {
    await mkdir(join(root, ".slua"))
    await writeFile(
      join(root, ".slua", "logs.jsonl"),
      '{"kind":"runtime","seq":2,"message":"saved"}\n',
    )

    const { global, command } = parseCliArgs(["logs", "--since", "1", "--json"])
    const lines: string[] = []

    if (command.name !== "logs") {
      throw new Error("expected logs command")
    }

    await logsCommand(global, command, {
      ...createReporter(true),
      raw: (line) => lines.push(line),
      note: () => {},
    })
    expect(connect).not.toHaveBeenCalled()
    expect(lines.map((line) => JSON.parse(line).message)).toEqual(["saved"])
  } finally {
    connect.mockRestore()
    cwd.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})
