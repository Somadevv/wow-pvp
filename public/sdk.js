/*
 * PushToPlay SDK. Copy this file into your game and load it with <script src="sdk.js"></script>
 * before your own code. Outside the hub every call does nothing, so the game still runs alone.
 */
;(function () {
  "use strict"

  // The hub passes a launch token in the address fragment. Take it out at once, so the game's own
  // use of the fragment and anything the player copies are unaffected.
  // No page (a test run in node, a worker): there is no hub, and every call below does nothing.
  if (typeof location === "undefined") globalThis.location = { pathname: "/", search: "", hash: "" }
  var key = "pushtoplay:" + location.pathname
  var launch = null
  var rest = []
  var found = {}
  location.hash.slice(1).split("&").forEach(function (part) {
    var match = /^(ptp|ptphub)=(.*)$/.exec(part)
    if (!match) return part && rest.push(part)
    try {
      found[match[1]] = decodeURIComponent(match[2])
    } catch (e) {}
  })
  if (found.ptp && /^https?:\/\//.test(found.ptphub || "")) {
    try {
      launch = { token: found.ptp, hub: new URL(found.ptphub).origin }
    } catch (e) {}
  }
  if (launch) {
    history.replaceState(history.state, "", location.pathname + location.search + (rest.length ? "#" + rest.join("&") : ""))
    try {
      sessionStorage.setItem(key, JSON.stringify(launch))
    } catch (e) {}
  } else {
    try {
      launch = JSON.parse(sessionStorage.getItem(key))
    } catch (e) {}
  }
  // A game that names its hub (window.PUSHTOPLAY_HUB, set before this script) ignores any other, so a
  // crafted link cannot point it at someone else's server.
  if (launch && globalThis.PUSHTOPLAY_HUB) {
    try {
      if (launch.hub !== new URL(globalThis.PUSHTOPLAY_HUB).origin) launch = null
    } catch (e) {
      launch = null
    }
  }

  // #region The hub around the game: chat overlay keys
  // Shared with the script the hub adds to games it runs (apps/server/src/publish/overlay.js). Needs `hubOrigin` (validated) in scope.
  function overlayKeys(hubOrigin) {
    if (!hubOrigin || !window.parent || window.parent === window || !window.addEventListener) return
    var open = false
    var held = {}
    var synthetic = false
    var post = function (action) {
      try {
        window.parent.postMessage({ ptp: "overlay", action: action }, hubOrigin)
      } catch (e) {}
    }
    var release = function () {
      var target = document.activeElement || document.body || document.documentElement
      synthetic = true
      Object.keys(held).forEach(function (code) {
        var k = held[code]
        try {
          target.dispatchEvent(new KeyboardEvent("keyup", { key: k.key, code: code, keyCode: k.keyCode, which: k.keyCode, bubbles: true, cancelable: true }))
        } catch (e) {}
      })
      synthetic = false
      held = {}
    }
    var focusGame = function () {
      try {
        window.focus()
        var canvas = document.querySelector("canvas")
        if (canvas && canvas.tabIndex >= 0) canvas.focus()
        else if (document.body) document.body.focus()
      } catch (e) {}
    }
    window.addEventListener("keydown", function (e) {
      if (synthetic) return
      var combo = e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "Tab" || e.key === "Enter")
      var leave = e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === "Escape"
      if (combo || leave || (open && e.key === "Escape")) {
        e.preventDefault()
        e.stopImmediatePropagation()
        try {
          if (document.pointerLockElement) document.exitPointerLock()
        } catch (x) {}
        post(leave ? "leave" : combo ? (e.key === "Tab" ? "toggle" : "quick") : "escape")
        return
      }
      if (open) {
        e.stopImmediatePropagation()
        return
      }
      held[e.code || e.key] = { key: e.key, keyCode: e.keyCode }
    }, true)
    window.addEventListener("keyup", function (e) {
      if (synthetic) return
      delete held[e.code || e.key]
      if (open) e.stopImmediatePropagation()
    }, true)
    window.addEventListener("message", function (e) {
      if (e.source !== window.parent || e.origin !== hubOrigin) return
      var d = e.data
      if (!d || d.ptp !== "overlay") return
      if (d.action === "open") {
        open = true
        release()
      } else if (d.action === "closed" || d.action === "focus") {
        if (d.action === "closed") open = false
        focusGame()
      }
    })
  }
  // #endregion

  // In the hub's frame, Shift+Tab and Shift+Enter open its chat without the game seeing them.
  overlayKeys(launch && launch.hub)

  // #region Lobby v2 window protocol (game <-> the hub page that frames it)
  // Game to hub: {ptp:"lobby", op:"ready"} (the game has loaded and can take over from the hub's lobby screen).
  // Hub to game: {ptp:"lobby-event", event:"lobby"|"countdown"|"match"|"kicked"|"hello", ...}. Only the parent window
  // at the hub's own origin is believed. REST and the room socket stay the default transport; these events are an
  // extra path that the hub page may use, and every one of them is deduplicated against the socket's.
  var inFrame = !!(launch && window.parent && window.parent !== window && window.addEventListener)
  var handedOff = false
  function toHub(message) {
    if (!inFrame) return
    try {
      window.parent.postMessage(message, launch.hub)
    } catch (e) {}
  }
  // #endregion

  var session = null
  var readying = null

  function request(method, path, body) {
    var options = { method: method, headers: { authorization: "Bearer " + launch.token }, credentials: "omit" }
    if (body !== undefined) {
      options.headers["content-type"] = "application/json"
      options.body = JSON.stringify(body)
    }
    return fetch(launch.hub + "/api/sdk/" + path, options)
  }

  function load() {
    if (!readying) {
      readying = !launch
        ? Promise.resolve({ inHub: false })
        : request("GET", "session")
            .then(function (res) {
              return res.ok ? res.json() : null
            })
            .then(function (found) {
              session = found
              if (session && session.lobby) lastLobby = JSON.stringify(session.lobby)
              return { inHub: !!session }
            })
            .catch(function () {
              return { inHub: false }
            })
    }
    return readying
  }

  /** Resolves true when the hub took it. Never rejects. */
  function write(method, path, body) {
    return load()
      .then(function () {
        if (!session) return false
        return request(method, path, body).then(function (res) {
          return res.ok
        })
      })
      .catch(function () {
        return false
      })
  }

  var handlers = { message: new Set(), join: new Set(), leave: new Set(), change: new Set(), match: new Set(), countdown: new Set(), kicked: new Set() }
  var players = new Map() // everyone in the lobby, by id
  var online = new Set()
  var queue = []
  var socket = null
  var welcomed = false
  var closed = false
  var retry = null // the pending reconnection, if any
  var delay = 1000

  function fire(type) {
    var args = Array.prototype.slice.call(arguments, 1)
    handlers[type].forEach(function (handler) {
      try {
        handler.apply(null, args)
      } catch (e) {
        setTimeout(function () {
          throw e
        })
      }
    })
  }

  var lastLobby = null

  /** Keeps the cached session in step with the hub, and tells listeners only when something changed. */
  function setLobby(lobby) {
    if (!session || !lobby) return
    var text = JSON.stringify(lobby)
    session.lobby = lobby
    if (text === lastLobby) return
    lastLobby = text
    lobby.members.forEach(function (p) {
      players.set(p.id, p)
    })
    fire("change", lobby)
    // Lobby v2 carries the countdown on the lobby itself.
    if ((lobby.countdownEndsAt || null) !== lastCountdown) countdown(lobby.countdownEndsAt || null)
  }

  var lastCountdown = null
  /** `endsAt` is an ISO time, or null when a countdown was cancelled. */
  function countdown(endsAt) {
    if ((endsAt || null) === lastCountdown) return
    lastCountdown = endsAt || null
    fire("countdown", countdownInfo())
  }
  function countdownInfo() {
    var ms = lastCountdown ? Date.parse(lastCountdown) - Date.now() : 0
    return { endsAt: lastCountdown, msLeft: lastCountdown && isFinite(ms) ? Math.max(0, ms) : 0 }
  }

  var seenMatches = {}
  function startMatch(match) {
    if (!match || typeof match.matchId !== "string" || seenMatches[match.matchId]) return
    seenMatches[match.matchId] = true
    fire("match", { matchId: match.matchId, settings: match.settings, members: match.members })
  }

  function connect() {
    load().then(function () {
      if (socket || retry || closed || !session || !session.lobby) return
      socket = new WebSocket(launch.hub.replace(/^http/, "ws") + "/api/sdk/room")
      socket.onopen = function () {
        socket.send(JSON.stringify({ type: "hello", token: launch.token }))
      }
      socket.onmessage = function (event) {
        var message = JSON.parse(event.data)
        if (message.type === "lobby") {
          setLobby(message.lobby)
        } else if (message.type === "match") {
          startMatch(message)
        } else if (message.type === "lobby-countdown") {
          countdown(message.endsAt)
        } else if (message.type === "lobby-kicked") {
          fire("kicked", { lobbyId: message.lobbyId })
        } else if (message.type === "welcome") {
          if (message.lobby) setLobby(message.lobby)
          welcomed = true
          delay = 1000
          message.members.forEach(function (p) {
            players.set(p.id, p)
          })
          online.forEach(function (id) {
            if (message.online.indexOf(id) < 0 && online.delete(id)) fire("leave", players.get(id))
          })
          message.online.forEach(function (id) {
            if (online.has(id)) return
            online.add(id)
            fire("join", players.get(id))
          })
          queue.splice(0).forEach(function (data) {
            socket.send(data)
          })
        } else if (message.type === "join") {
          players.set(message.player.id, message.player)
          online.add(message.player.id)
          fire("join", message.player)
        } else if (message.type === "leave") {
          if (online.delete(message.userId)) fire("leave", players.get(message.userId))
        } else if (message.type === "message") {
          fire("message", message.data, players.get(message.from))
        }
      }
      socket.onerror = function () {}
      socket.onclose = function (event) {
        socket = null
        welcomed = false
        // 1008: the hub does not want this connection (expired, or opened elsewhere).
        if (event.code === 1008) {
          closed = true
          queue.length = 0
        }
        if (closed) return
        retry = setTimeout(function () {
          retry = null
          connect()
        }, delay)
        delay = Math.min(delay * 2, 10000)
      }
    })
  }

  function subscribe(type, handler) {
    handlers[type].add(handler)
    connect()
    return function () {
      handlers[type].delete(handler)
    }
  }

  function handoff() {
    handedOff = true
    toHub({ ptp: "lobby", op: "ready" })
  }

  var sessionPromise = null

  /** Sends a lobby change; resolves true when the hub accepted it. Folds the answer into the cache. */
  function lobbyCall(method, path, body) {
    return load()
      .then(function () {
        if (!session || !session.lobby) return false
        return request(method, "lobby/" + path, body).then(function (res) {
          if (!res.ok) return false
          if (res.status === 204) return true
          return res.json().then(function (lobby) {
            setLobby(lobby)
            return true
          })
        })
      })
      .catch(function () {
        return false
      })
  }

  // The hub accepts one progress card per player and game every 5 seconds. Calls in between are folded
  // into one write of the latest card, so a game can call setProgress whenever something changes.
  var CARD_MS = 5200
  var card = { last: -CARD_MS, timer: null, latest: null, waiters: [] }

  function sendCard() {
    var latest = card.latest
    var waiters = card.waiters
    card.latest = null
    card.waiters = []
    card.timer = null
    card.last = Date.now()
    write("POST", "card", { card: latest }).then(function (ok) {
      waiters.forEach(function (resolve) {
        resolve(ok)
      })
    })
  }

  if (inFrame) {
    window.addEventListener("message", function (e) {
      if (e.source !== window.parent || e.origin !== launch.hub) return
      var d = e.data
      if (!d || d.ptp !== "lobby-event" || typeof d.event !== "string") return
      if (d.event === "lobby") {
        load().then(function () {
          if (d.lobby && Array.isArray(d.lobby.members)) setLobby(d.lobby)
        })
      } else if (d.event === "countdown") {
        countdown(typeof d.endsAt === "string" ? d.endsAt : null)
      } else if (d.event === "match") {
        startMatch(d)
      } else if (d.event === "kicked") {
        fire("kicked", { lobbyId: d.lobbyId })
      } else if (d.event === "hello" && handedOff) {
        // The hub page started listening after the game said it was ready.
        toHub({ ptp: "lobby", op: "ready" })
      }
    })
  }

  globalThis.PushToPlay = {
    /**
     * The hub's session: {player, game, mode, lobby, expiresAt}, or null outside the hub. A promise (cached);
     * once it has loaded the same fields are also on the returned object.
     */
    session: function () {
      if (!sessionPromise) {
        sessionPromise = load().then(function () {
          return session
        })
      }
      if (session) {
        Object.keys(session).forEach(function (k) {
          sessionPromise[k] = session[k]
        })
      }
      return sessionPromise
    },
    /** True when this player hosts the lobby (after the session has loaded). */
    isHost: function () {
      return !!(session && session.lobby && session.lobby.hostId === session.player.id)
    },
    lobby: {
      /** Called with the lobby now and whenever anything about it changes. Returns an unsubscribe. */
      onChange: function (handler) {
        var off = subscribe("change", handler)
        load().then(function () {
          if (session && session.lobby && handlers.change.has(handler)) handler(session.lobby)
        })
        return off
      },
      /** Host only. `patch` holds setting ids and values from the manifest. Resolves true when accepted. */
      setSettings: function (patch) {
        return lobbyCall("PUT", "settings", { settings: patch })
      },
      setReady: function (isReady) {
        return lobbyCall("PUT", "ready", { ready: !!isReady })
      },
      /** Host only. `{requireReady: true}` waits for everyone else. Everyone's onMatchStart fires. */
      startMatch: function (options) {
        return lobbyCall("POST", "start", options && options.requireReady ? { requireReady: true } : {})
      },
      /** Picks your own option for one of the mode's choices (class, loadout...). Everyone's onChange hears it. */
      setChoice: function (choiceId, optionId) {
        return lobbyCall("PUT", "choice", { id: choiceId, option: optionId })
      },
      /** Host only: the same as startMatch. Needs everyone to have made the mode's required choices. */
      start: function (options) {
        return globalThis.PushToPlay.lobby.startMatch(options)
      },
      /** Called with {matchId, settings, members} on every player's page when the host starts the match. Each member carries `choices`. */
      onMatchStart: function (handler) {
        return subscribe("match", handler)
      },
      /** Leaves the lobby (the host role passes to someone else). */
      leave: function () {
        return lobbyCall("POST", "leave", {})
      },
      /** Everyone in the lobby now (after the session has loaded); [] outside the hub. Each has `choices`. */
      members: function () {
        return session && session.lobby ? session.lobby.members.slice() : []
      },
      /** Your own entry in members() (ready, choices, role...), or null. */
      me: function () {
        if (!session || !session.lobby) return null
        for (var i = 0; i < session.lobby.members.length; i++) if (session.lobby.members[i].id === session.player.id) return session.lobby.members[i]
        return null
      },
      /**
       * Called with {endsAt, msLeft} when the host starts the countdown, and with endsAt null when it is cancelled.
       * `endsAt` is an ISO time from the hub's clock; `msLeft` is measured against this page's clock. The match
       * itself begins with onMatchStart, not when your own timer hits zero.
       */
      onCountdown: function (handler) {
        var off = subscribe("countdown", handler)
        load().then(function () {
          if (lastCountdown && handlers.countdown.has(handler)) handler(countdownInfo())
        })
        return off
      },
      /** Called when the host removes you from the lobby. */
      onKicked: function (handler) {
        return subscribe("kicked", handler)
      },
    },
    /**
     * Resolves {inHub} once the hub's session has loaded (never rejects). With `{handoff: true}` it also tells the hub
     * this game has loaded and can take over from the hub's lobby screen: call that when the game can start a match
     * at once, not at page load. See also ptp.handoff().
     */
    ready: function (options) {
      if (options && options.handoff) handoff()
      return load()
    },
    /** Tells the hub the game can take over from its lobby screen. Safe to call more than once; a no-op outside the hub. */
    handoff: function () {
      handoff()
      return load()
    },
    getPlayer: function () {
      return session && session.player
    },
    getMode: function () {
      return session && session.mode
    },
    getLobby: function () {
      return session && session.lobby
    },
    room: {
      /** Sends JSON to everyone else in the lobby. */
      send: function (data) {
        if (!launch || closed) return
        var text = JSON.stringify({ type: "send", data: data })
        if (welcomed) return socket.send(text)
        if (queue.length < 100) queue.push(text)
        connect()
      },
      onMessage: function (handler) {
        return subscribe("message", handler)
      },
      onJoin: function (handler) {
        // Someone who got there first is still news to a new listener.
        var off = subscribe("join", handler)
        online.forEach(function (id) {
          handler(players.get(id))
        })
        return off
      },
      onLeave: function (handler) {
        return subscribe("leave", handler)
      },
      close: function () {
        closed = true
        if (socket) socket.close()
      },
    },
    submitScore: function (board, value) {
      return write("POST", "scores", { board: board, value: value })
    },
    addStats: function (stats) {
      return write("POST", "stats", { stats: stats })
    },
    saveProgress: function (data) {
      return write("PUT", "progress", { data: data })
    },
    /**
     * Publishes what the hub shows about this player: {headline: {label, sub?}, bars?, stats?, record?, groups?}.
     * Text only. Resolves true once the hub has stored it; calls within 5 seconds of each other are folded into one.
     */
    setProgress: function (data) {
      return new Promise(function (resolve) {
        if (!launch) return resolve(false)
        card.latest = data
        card.waiters.push(resolve)
        if (card.timer) return
        card.timer = setTimeout(sendCard, Math.max(0, CARD_MS - (Date.now() - card.last)))
      })
    },
    loadProgress: function () {
      return load()
        .then(function () {
          if (!session) return null
          return request("GET", "progress").then(function (res) {
            return res.ok
              ? res.json().then(function (body) {
                  return body.data
                })
              : null
          })
        })
        .catch(function () {
          return null
        })
    },
    /** Call once when a match or run ends; it counts towards matches played. */
    finish: function () {
      return write("POST", "finish")
    },
  }
  // #region ptp.net: events and shared state over the hub's room relay
  // For games with no multiplayer of their own. Everything rides in ptp.room messages marked `__ptpnet`, so a game's
  // own room messages are untouched (the game's room.onMessage will also see these envelopes: ignore objects with `__ptpnet`).
  // The hub relays at most 16 KB a message and about 100 messages a second per player, shared with the game's own sends.
  function makeNet(room) {
    var MAX_MESSAGE = 14000 // below the relay's 16 KB, leaving room for the envelope
    var MAX_VALUE = 8000
    var MAX_KEYS = 64
    var MAX_DEPTH = 24 // the relay cuts a player off at 64
    var BURST = 40
    var PER_SECOND = 50 // events; keeps half of the relay's average for the game's other traffic
    var STATE_MS = 50 // state goes out in batches, at most 20 a second
    var NAME = /^[A-Za-z0-9_.:-]{1,64}$/

    var started = false
    var loaded = false // the session has loaded
    var active = false // in a hub lobby, with the room requested
    var me = null
    var clock = 0
    var store = new Map() // key -> {v, c, w}: value, counter, writer
    var events = new Map() // type -> Set of handlers
    var watchers = new Map() // key -> Set of handlers
    var peers = new Map() // the others in the room, id -> player
    var peerHandlers = new Set()
    var pendingEvents = []
    var dirty = new Set()
    var timer = null
    var lastFlush = 0
    var tokens = BURST
    var tokenAt = Date.now()
    var gotSnapshot = false
    var asked = 0
    var askTimer = null

    function depthOk(value, depth) {
      if (depth > MAX_DEPTH) return false
      if (value && typeof value === "object") {
        for (var k in value) if (!depthOk(value[k], depth + 1)) return false
      }
      return true
    }

    /** True when the value is JSON of at most `limit` characters and not nested too deeply. */
    function fitsIn(value, limit) {
      try {
        if (!depthOk(value, 0)) return false
        var text = JSON.stringify(value)
        return typeof text === "string" && text.length <= limit
      } catch (e) {
        return false
      }
    }

    function take() {
      var now = Date.now()
      tokens = Math.min(BURST, tokens + ((now - tokenAt) / 1000) * PER_SECOND)
      tokenAt = now
      if (tokens < 1) return false
      tokens -= 1
      return true
    }

    function send(envelope, unthrottled) {
      if (!active) return false
      if (!unthrottled && !take()) return false
      if (!fitsIn(envelope, MAX_MESSAGE)) return false
      envelope.__ptpnet = 1
      room.send(envelope)
      return true
    }

    function fireTo(set, value, meta) {
      if (!set) return
      set.forEach(function (handler) {
        try {
          handler(value, meta)
        } catch (e) {
          setTimeout(function () {
            throw e
          })
        }
      })
    }

    function present() {
      var list = [me]
      peers.forEach(function (p, id) {
        list.push(id)
      })
      return list.sort()
    }

    /** The lobby's host while they are in the room, otherwise the lowest id present. */
    function hostId(except) {
      var lobby = session && session.lobby
      var here = present().filter(function (id) {
        return id !== except
      })
      if (lobby && here.indexOf(lobby.hostId) >= 0) return lobby.hostId
      return here[0] || null
    }

    function start() {
      if (started) return
      started = true
      load().then(function () {
        loaded = true
        if (!session || !session.lobby) {
          pendingEvents.length = 0
          return
        }
        active = true
        me = session.player.id
        // Writes made before the session loaded now have an author, and go out.
        store.forEach(function (entry, key) {
          if (entry.w === "") entry.w = me
          dirty.add(key)
        })
        room.onMessage(onMessage)
        room.onJoin(function (player) {
          if (!player || player.id === me) return
          var fresh = !peers.has(player.id)
          peers.set(player.id, player)
          if (fresh) changed()
          ask()
        })
        room.onLeave(function (player) {
          if (player && peers.delete(player.id)) changed()
        })
        pendingEvents.splice(0).forEach(function (e) {
          send(e)
        })
        schedule()
      })
    }

    function changed() {
      var list = Array.from(peers.values())
      peerHandlers.forEach(function (handler) {
        try {
          handler(list.slice())
        } catch (e) {
          setTimeout(function () {
            throw e
          })
        }
      })
    }

    // A late joiner asks for the shared state; the host (or the lowest id, when the host is the one asking) answers.
    function ask() {
      if (gotSnapshot || askTimer || asked >= 4 || !active || !peers.size) return
      asked++
      send({ k: "snap?" }, true)
      askTimer = setTimeout(function () {
        askTimer = null
        ask()
      }, 1500)
    }

    function answer(requester) {
      if (hostId(requester) !== me) return
      var fits = function (list) {
        return fitsIn({ k: "snap", to: requester, e: list, last: false }, MAX_MESSAGE)
      }
      var chunks = []
      var chunk = []
      store.forEach(function (entry, key) {
        var item = [key, entry.v, entry.c, entry.w]
        if (!fits([item])) return // one value alone is too big for the relay: left out
        if (!fits(chunk.concat([item]))) {
          chunks.push(chunk)
          chunk = []
        }
        chunk.push(item)
      })
      chunks.push(chunk)
      chunks.forEach(function (list, i) {
        send({ k: "snap", to: requester, e: list, last: i === chunks.length - 1 }, true)
      })
    }

    /** Last writer wins: the higher counter, and for equal counters the higher writer id. */
    function apply(key, value, c, w, from) {
      if (typeof key !== "string" || !NAME.test(key) || typeof c !== "number" || !isFinite(c) || c < 0 || c > 9007199254740991) return
      if (typeof w !== "string" || w.length > 64) return
      var old = store.get(key)
      if (!old && store.size >= MAX_KEYS) return
      if (old && (c < old.c || (c === old.c && w <= old.w))) return
      clock = Math.max(clock, c)
      store.set(key, { v: value, c: c, w: w })
      if (w !== me) fireTo(watchers.get(key), value, { from: from || peers.get(w) || null, counter: c })
    }

    function onMessage(data, from) {
      if (!data || typeof data !== "object" || data.__ptpnet !== 1 || typeof data.k !== "string") return
      if (data.k === "ev") {
        if (typeof data.t === "string" && data.t.length <= 48) fireTo(events.get(data.t), data.d, from)
      } else if (data.k === "st") {
        if (Array.isArray(data.e) && from) {
          data.e.slice(0, MAX_KEYS).forEach(function (e) {
            if (Array.isArray(e)) apply(e[0], e[1], e[2], from.id, from)
          })
        }
      } else if (data.k === "snap?") {
        if (from) answer(from.id)
      } else if (data.k === "snap") {
        if (data.to !== me || !Array.isArray(data.e)) return
        data.e.slice(0, MAX_KEYS).forEach(function (e) {
          if (Array.isArray(e)) apply(e[0], e[1], e[2], e[3], null)
        })
        if (data.last) {
          gotSnapshot = true
          if (askTimer) clearTimeout(askTimer)
          askTimer = null
        }
      }
    }

    function schedule() {
      if (timer || !active || !dirty.size) return
      timer = setTimeout(flush, Math.max(0, STATE_MS - (Date.now() - lastFlush)))
    }

    function flush() {
      timer = null
      lastFlush = Date.now()
      var keys = Array.from(dirty)
      dirty.clear()
      var chunk = []
      var sendChunk = function () {
        if (chunk.length) send({ k: "st", e: chunk }, true)
        chunk = []
      }
      keys.forEach(function (key) {
        var entry = store.get(key)
        if (!entry || entry.w !== me) return
        var item = [key, entry.v, entry.c]
        if (!fitsIn({ k: "st", e: chunk.concat([item]) }, MAX_MESSAGE)) sendChunk()
        chunk.push(item)
      })
      sendChunk()
    }

    function listen(map, key, handler) {
      var set = map.get(key)
      if (!set) map.set(key, (set = new Set()))
      set.add(handler)
      return function () {
        set.delete(handler)
      }
    }

    return {
      /**
       * Sends an event to everyone else in the lobby. Returns false when it was not sent: outside the hub, over 14 KB,
       * nested too deeply, or faster than this helper allows (a burst of 40, then 50 a second). For a value that changes
       * every frame use state(), which batches.
       */
      broadcast: function (type, data) {
        if (typeof type !== "string" || !type || type.length > 48) return false
        start()
        var envelope = { k: "ev", t: type, d: data === undefined ? null : data }
        if (!active) {
          // Until the session has loaded we cannot tell whether this is a hub lobby: hold a few events.
          if (loaded || !launch || pendingEvents.length >= 50 || !fitsIn(envelope, MAX_MESSAGE)) return false
          pendingEvents.push(envelope)
          return true
        }
        return send(envelope)
      },
      /** Called with (data, fromPlayer) for each event of this type from someone else. Returns an unsubscribe. */
      on: function (type, handler) {
        start()
        return listen(events, type, handler)
      },
      /**
       * state(key) reads a shared value; state(key, value) writes it for everyone: last writer wins, ordered by a counter
       * so a late message cannot overwrite a newer write. Writes are batched (20 a second at most), a value is 8 KB at
       * most, there are 64 keys at most, and a key is 1-64 of A-Z a-z 0-9 _ . : - . Resolves true/false for a write.
       * Alone, outside the hub, it is just a local store.
       */
      state: function (key, value) {
        if (typeof key !== "string" || !NAME.test(key)) return arguments.length < 2 ? undefined : false
        if (arguments.length < 2) return store.has(key) ? store.get(key).v : undefined
        start()
        if (value === undefined) value = null
        if (!fitsIn({ v: value }, MAX_VALUE)) return false
        if (!store.has(key) && store.size >= MAX_KEYS) return false
        store.set(key, { v: value, c: ++clock, w: me || "" })
        dirty.add(key)
        schedule()
        return true
      },
      /** Called with (value, {from, counter}) at once if the key has a value, and whenever someone else changes it. */
      onState: function (key, handler) {
        start()
        var off = listen(watchers, key, handler)
        if (store.has(key)) {
          var entry = store.get(key)
          setTimeout(function () {
            var set = watchers.get(key)
            if (set && set.has(handler)) handler(entry.v, { from: peers.get(entry.w) || null, counter: entry.c })
          }, 0)
        }
        return off
      },
      /** The other players in the room right now. */
      peers: function () {
        start()
        return Array.from(peers.values())
      },
      /** Called with the list of other players whenever someone arrives or leaves. */
      onPeers: function (handler) {
        start()
        peerHandlers.add(handler)
        return function () {
          peerHandlers.delete(handler)
        }
      },
      /** This player, or null outside the hub (once the session has loaded). */
      me: function () {
        return session ? session.player : null
      },
      /** The id of the player who owns shared decisions: the lobby host while they are in the room, else the lowest id there. */
      host: function () {
        return active ? hostId() : null
      },
      isHost: function () {
        return active && hostId() === me
      },
    }
  }
  // #endregion

  globalThis.PushToPlay.net = makeNet(globalThis.PushToPlay.room)
  // The short name used in the docs.
  if (!globalThis.ptp) globalThis.ptp = globalThis.PushToPlay
})()
