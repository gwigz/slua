import { afterEach, beforeEach, expect, test } from "bun:test"
import { chatMessages, emit, notecard, setup, teardown, tick } from "@gwigz/slua-modules/testing"
import { sign } from "./src/shared"
import { config } from "./src/listener/constants"

const avatar = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
const speaker = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
const listener = "cccccccc-cccc-cccc-cccc-cccccccccccc"
const data = new Map<string, string>()
const globals = {
  tostring: String,
  math: Math,
  AGENT_LIST_REGION: 1,
  OBJECT_POS: 3,
  LINK_THIS: -4,
  $range: () => [1],
  $setPrimParams: () => ({ text() {}, position() {} }),
  $rezObjectWithParams: () => ({
    pos() {
      return this
    },
    rot() {
      return this
    },
    paramString() {},
  }),
}
const original = Object.getOwnPropertyDescriptors(globalThis)

beforeEach(() => {
  setup()
  Object.assign(globalThis, globals)
  data.clear()
  notecard("settings.yml", ["POOL_BUFFER: 1"])
  Object.assign(ll, {
    GetEnv: () => "20",
    GetOwnerKey: () => ll.GetOwner(),
    GetAgentList: () => [new UUID(avatar)],
    GetObjectDetails: () => [Vector.zero],
    GetTime: () => 1,
    GetUnixTime: () => 100,
    MD5String: (text: string) => new Bun.CryptoHasher("md5").update(text).digest("hex"),
    LinksetDataRead: (key: string) => data.get(key) ?? "",
    LinksetDataWrite: (key: string, value: string) => data.set(key, value),
    VecDist: () => 40,
  })
})

afterEach(() => {
  teardown()

  for (const key of Object.keys(globals)) {
    if (original[key]) {
      Object.defineProperty(globalThis, key, original[key])
    } else {
      Reflect.deleteProperty(globalThis, key)
    }
  }
})

function signed(payload: string) {
  return sign(payload, config.SIGN_NONCE, config.SIGN_WINDOW)
}

function receive(payload: string, id: UUID) {
  emit("listen", config.PRIVATE_CHANNEL, "", id, signed(payload))
}

test("the coordinator retries until the rezzed listener is listening", async () => {
  await import("./src/coordinator/index")

  const id = new UUID(listener)

  emit("object_rez", id)
  receive("READY", new UUID(speaker))
  tick()
  expect(chatMessages().filter((entry) => entry.text === signed("PING"))).toHaveLength(2)
  expect(data.has(`a:${avatar}`)).toBe(false)

  receive("READY", id)
  tick()
  expect(data.get(`a:${avatar}`)).toBe(listener)
  expect(chatMessages()).toContainEqual({
    func: "RegionSayTo",
    channel: config.PRIVATE_CHANNEL,
    target: listener,
    text: signed(`ASSIGN|${avatar}`),
  })
})

test("a buffered relay cannot follow a listener to its next avatar", async () => {
  await import("./src/listener/index")

  const coordinator = new UUID(listener)

  receive("PING", coordinator)
  expect(chatMessages()).toContainEqual({
    func: "RegionSayTo",
    channel: config.PRIVATE_CHANNEL,
    target: listener,
    text: signed("READY"),
  })

  receive(`ASSIGN|${avatar}`, coordinator)
  receive(`RELAY|${speaker}|old`, coordinator)
  receive("UNASSIGN", coordinator)
  receive(`ASSIGN|${listener}`, coordinator)
  receive(`RELAY|${speaker}|new`, coordinator)
  tick()

  const messages = chatMessages().filter((entry) => entry.func === "RegionSay")

  expect(messages.map((entry) => entry.text)).toEqual([signed(`SAY|${listener}|${speaker}|new`)])
})

test("block commands and persisted lists match UUIDs regardless of case", async () => {
  await import("./src/sender/index")

  const id = new UUID(listener)

  data.set(`a:${avatar}`, listener)
  emit("link_message", 1, 0, `block secondlife:///app/agent/${speaker.toUpperCase()}/about`, avatar)
  expect(data.get(`b:${avatar}`)).toBe(speaker)

  data.set(`b:${avatar}`, speaker.toUpperCase())
  receive(`CHAT|${speaker}|blocked`, id)
  receive(`CMD|${avatar}|unblock ${speaker}`, id)
  expect(data.get(`b:${avatar}`)).toBe("")
  receive(`CHAT|${speaker}|allowed`, id)

  const relays = chatMessages().filter((entry) => entry.target === listener)

  expect(relays.map((entry) => entry.text)).toEqual([signed(`RELAY|${speaker}|allowed`)])
})
