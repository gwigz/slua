import {
  displayName,
  type PublishOptions,
  resolveItem,
  withoutWait,
  withStaleRetry,
} from "../../addressing.js"
import type { ViewerClient } from "../../client.js"
import type { Command } from "../args.js"
import type { Reporter } from "../output.js"

export async function scriptCommand(
  client: ViewerClient,
  command: Extract<Command, { name: "reset" | "set-running" }>,
  reporter: Reporter,
  publish: PublishOptions = {},
): Promise<number> {
  // Only the first lookup waits on the publish button. A stale-listing retry
  // is for an inventory that settles in milliseconds, not an absent object.
  const { target, response } = await withStaleRetry(async (attempt) => {
    const found = await resolveItem(
      client,
      command.ref,
      attempt === 0 ? publish : withoutWait(publish),
    )

    const item = { primId: found.primId, itemId: found.itemId }
    const result =
      command.name === "reset"
        ? await client.resetScript(item)
        : await client.setScriptRunning({ ...item, running: command.running })

    return { target: found, response: result }
  })

  reporter.data({
    ok: response?.success === true,
    objectId: target.object.objectId,
    primId: target.primId,
    itemId: target.itemId,
    item: target.item.name,
    ...(command.name === "set-running" ? { running: command.running } : {}),
    message: response?.message,
  })

  if (!response?.success) {
    reporter.error(`${command.name} failed: ${response?.message ?? "unknown error"}`)

    return 1
  }

  const verb = command.name === "reset" ? "reset" : command.running ? "started" : "stopped"

  reporter.note(`${verb} ${displayName(target.item)}`)

  return 0
}
