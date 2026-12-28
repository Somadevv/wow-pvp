// Vendored from PushToPlay packages/sdk/test/harness.mjs (hub commit 253ed30); the only change is where sdk.js is read from (this game's public/sdk.js).
// A fake hub, a fake game page and a fake room socket, so the SDK can be tested with plain node (no browser, no server).
import { readFileSync } from "node:fs"
import { createContext, runInContext } from "node:vm"

// Here the SDK is read from this game's own copy of the SDK, so what is tested is what the game ships.
const source = readFileSync(new URL("../../../public/sdk.js", import.meta.url), "utf8")
export const HUB = "http://hub.test"

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export async function until(check, what = "condition", ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (check()) return
    await wait(5)
  }
  throw new Error("Timed out waiting for " + what)
}

/** One lobby on a fake hub: REST under /api/sdk/ and the room socket, with the same shapes as the real one. */
export function fakeHub({ hostId = "u1", users = ["u1", "u2", "u3"], settings = { map: "dunes" }, v2 = true, noLobby = false } = {}) {
  const people = Object.fromEntries(
    users.map((id) => [id, { id, name: id.toUpperCase(), handle: id, avatar: { emoji: "x", color: "#fff", photo: null } }]),
  )
  const lobby = {
    id: "lob1",
    state: "open",
    hostId,
    mode: "race",
    settings: { ...settings },
    members: users.map((id) => ({ ...people[id], online: false, ready: false, choices: {} })),
    ...(v2 ? { phase: "open", countdownEndsAt: null, minPlayers: 1, maxPlayers: 8 } : {}),
  }
  const sockets = new Map() // user id -> socket
  const log = { relayed: [], rest: [], rejected: [], closed: [] }
  const hub = { lobby, sockets, log, people }
  // The relay's own limits (apps/server/src/rooms.ts): a frame over 16384 bytes closes the socket, and a player may relay 1000 messages in 10 s.
  const budgets = new Map()
  /** Pairs "from>to" whose messages the relay loses (a slow or half-dead link), for tests of what a player missed. */
  const blocked = new Set()
  const down = new Set()
  /** A player's line is out for `ms`: their socket breaks and every attempt to come back fails until then. */
  hub.outage = (user, ms) => {
    down.add(user)
    hub.drop(user)
    setTimeout(() => down.delete(user), ms)
  }
  hub.block = (from, to) => blocked.add(from + ">" + to)
  hub.unblock = (from, to) => blocked.delete(from + ">" + to)
  const view = () => {
    const copy = JSON.parse(JSON.stringify(lobby))
    copy.members.forEach((m) => (m.online = sockets.has(m.id)))
    return copy
  }
  const pushLobby = () => sockets.forEach((s) => s.deliver({ type: "lobby", lobby: view() }))
  hub.pushLobby = pushLobby
  hub.setCountdown = (endsAt) => {
    lobby.countdownEndsAt = endsAt
    lobby.phase = endsAt ? "countdown" : "open"
    pushLobby()
  }

  /** The hub's go signal: the lobby starts and every connected game hears the match. */
  hub.start = (matchId = "m1") => {
    lobby.state = "started"
    if (v2) lobby.phase = "started"
    const members = lobby.members.filter((m) => !m.bot).map((m) => ({ ...people[m.id], choices: { ...m.choices } }))
    sockets.forEach((s) => s.deliver({ type: "match", matchId, settings: { ...lobby.settings }, members }))
    pushLobby()
  }
  hub.addBot = (bot = {}) => {
    const id = bot.id || "bot" + (lobby.members.filter((m) => m.bot).length + 1)
    lobby.members.push({ id, name: bot.name || "Bot " + id, handle: id, avatar: { emoji: "b", color: "#000", photo: null }, online: false, ready: true, choices: {}, bot: true, skill: bot.skill ?? 3, personality: bot.personality ?? "friendly" })
    pushLobby()
    return id
  }
  hub.removeBots = () => {
    lobby.members = lobby.members.filter((m) => !m.bot)
    pushLobby()
  }
  hub.setSettings = (patch) => {
    Object.assign(lobby.settings, patch)
    pushLobby()
  }
  /** The connection of one player breaks (a phone losing signal): their socket goes without a goodbye and the others see them leave. */
  hub.drop = (user, code = 1006) => {
    const socket = sockets.get(user)
    if (!socket) return
    sockets.delete(user)
    sockets.forEach((s) => s.deliver({ type: "leave", userId: user }))
    pushLobby()
    setTimeout(() => socket.onclose && socket.onclose({ code }), 0)
  }
  /** Delivers a raw relay message to one player as if `from` had sent it (the real relay stamps `from` itself). */
  hub.inject = (to, from, data) => sockets.get(to)?.deliver({ type: "message", from, data })

  hub.fetch = (user) => async (url, init = {}) => {
    const path = String(url).replace(HUB + "/api/sdk/", "")
    const method = init.method || "GET"
    const body = init.body ? JSON.parse(init.body) : {}
    log.rest.push([user, method, path])
    const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => JSON.parse(JSON.stringify(data)) })
    const me = lobby.members.find((m) => m.id === user)
    if (path === "session")
      return json({ player: people[user], game: { id: "g", name: "Game" }, mode: { id: "race", name: "Race", kind: "versus", players: { min: 1, max: 8 }, leaderboards: [] }, lobby: noLobby ? null : view(), expiresAt: "2099-01-01T00:00:00Z" })
    if (path === "lobby/ready" && method === "PUT") {
      me.ready = !!body.ready
      pushLobby()
      return json(view())
    }
    if (path === "lobby/choice" && method === "PUT") {
      me.choices[body.id] = body.option
      pushLobby()
      return json(view())
    }
    if (path === "lobby/settings" && method === "PUT") {
      if (user !== lobby.hostId) return json({ error: "host only" }, 403)
      Object.assign(lobby.settings, body.settings)
      pushLobby()
      return json(view())
    }
    if (path === "lobby/start" && method === "POST") {
      if (user !== lobby.hostId) return json({ error: "host only" }, 403)
      hub.start()
      return json(view())
    }
    if (path === "lobby/leave" && method === "POST") return { ok: true, status: 204 }
    return json({ error: "unknown " + path }, 404)
  }

  hub.socket = (user) =>
    class FakeSocket {
      constructor() {
        this.user = user
        if (down.has(user)) return void setTimeout(() => this.onclose && this.onclose({ code: 1006 }), 0)
        setTimeout(() => this.onopen && this.onopen(), 0)
      }
      deliver(event) {
        const text = JSON.stringify(event)
        setTimeout(() => this.onmessage && this.onmessage({ data: text }), 0)
      }
      send(text) {
        const message = JSON.parse(text)
        if (message.type === "hello") {
          const others = [...sockets.keys()]
          sockets.set(user, this)
          this.deliver({ type: "welcome", you: user, members: lobby.members.filter((m) => people[m.id]).map((m) => people[m.id]), online: others, lobby: view() })
          sockets.forEach((s, id) => id !== user && s.deliver({ type: "join", player: people[user] }))
          pushLobby()
        } else if (message.type === "send") {
          if (new TextEncoder().encode(text).length > 16384) {
            log.rejected.push({ from: user, why: "frame" })
            log.closed.push({ user, code: 1009 })
            return hub.drop(user, 1009)
          }
          const now = Date.now()
          let budget = budgets.get(user)
          if (!budget || now - budget.since >= 10000) budgets.set(user, (budget = { since: now, sent: 0 }))
          if (++budget.sent > 1000) return void log.rejected.push({ from: user, why: "budget" })
          log.relayed.push({ from: user, data: message.data })
          sockets.forEach((s, id) => id !== user && !blocked.has(user + ">" + id) && s.deliver({ type: "message", from: user, data: message.data }))
        }
      }
      close() {
        if (sockets.get(user) !== this) return
        sockets.delete(user)
        sockets.forEach((s) => s.deliver({ type: "leave", userId: user }))
        pushLobby()
      }
    }
  return hub
}

/** Loads sdk.js as a game page. `hub` null: a page opened directly, outside the hub. */
export function gamePage(hub, user, given = {}) {
  const overrides = { ...given }
  const posted = []
  const listeners = []
  const parent = { postMessage: (data, target) => posted.push({ data, target }) }
  parent.parent = parent // the hub's page is the top page
  const hubUrl = overrides.hubUrl || HUB
  delete overrides.hubUrl
  const token = overrides.token || `tok-${user}`
  delete overrides.token
  const location = new URL(hub ? `https://game.test/index.html#ptp=${token}&ptphub=${encodeURIComponent(hubUrl)}` : "https://game.test/index.html")
  const store = new Map()
  const window = {
    location,
    history: { state: null, replaceState: (_s, _t, url) => (location.hash = new URL(url, location).hash) },
    sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    fetch: hub ? hub.fetch(user) : async () => { throw new Error("offline") },
    WebSocket: hub ? hub.socket(user) : class { constructor() { throw new Error("offline") } },
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    console,
    parent,
    document: { addEventListener() {}, querySelector: () => null, body: null },
    addEventListener: (type, fn) => listeners.push([type, fn]),
  }
  Object.assign(window, overrides) // last, so a test can replace any global (document too)
  window.window = window
  runInContext(source, createContext(window))
  return {
    ptp: window.ptp,
    posted,
    /** Delivers a window message as the browser would. */
    message: (data, { origin = HUB, source = parent } = {}) => listeners.forEach(([type, fn]) => type === "message" && fn({ data, origin, source })),
    parent,
  }
}
