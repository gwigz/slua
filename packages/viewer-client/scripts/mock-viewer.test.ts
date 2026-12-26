import { expect, it, spyOn } from "bun:test"

it("rejects a handshake result when no challenge is pending", async () => {
  const serve = spyOn(Bun, "serve").mockReturnValue({ port: 0 } as ReturnType<typeof Bun.serve>)

  try {
    await import("./mock-viewer")

    const options = serve.mock.calls[0][0]
    const replies: string[] = []
    const ws = { send: (data: string) => replies.push(data), close: () => {} }

    await options.websocket.message(ws, JSON.stringify({ id: 1, result: {} }))
    expect(JSON.parse(replies[0]).method).toBe("session.disconnect")
  } finally {
    serve.mockRestore()
  }
})
