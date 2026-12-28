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
  // Inlined by the hub's script into games it runs: the launch it worked out (token and the hub's own origin) wins over the address.
  if (typeof __ptpLaunch === "function") {
    try {
      var given = __ptpLaunch()
      if (given) launch = given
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

  // #region The hub around the game: keys, in the capture phase, before the game's own handlers
  // The same text is in the SDK (packages/sdk/src/sdk.js) and in the script the hub adds to games it runs
  // (apps/server/src/publish/agent.js); a test keeps the two equal. Needs `hubOrigin` (validated) in scope.
  // Shift+Tab (panel), Shift+Enter (one-line chat), Shift+Escape (leave), the push-to-talk key and the chat feed's key (Backquote) go to the hub as
  // postMessage; none of them is touched while the player types in a text field of the game. Push to talk is passed on
  // and the game still sees it. `cfg`: {keys, quick, ptt, feed, lock} as set by the hub; `lock` names parts the game has opted out of.
  function hubKeys(hubOrigin, cfg) {
    // Only a game's own page, directly in the hub's frame, speaks to the hub; a frame inside the game's page has the game above it.
    if (!hubOrigin || !window.parent || window.parent === window || window.parent.parent !== window.parent || !window.addEventListener) return null
    if (globalThis.__ptpKeys) return globalThis.__ptpKeys
    cfg = cfg || {}
    var lock = cfg.lock || []
    var open = false
    var held = {}
    var synthetic = false
    var talking = false
    var lastField = null
    var keys = { toggle: cfg.keys !== false, quick: cfg.quick !== false, ptt: typeof cfg.ptt === "string" ? cfg.ptt : "", feed: typeof cfg.feed === "string" ? cfg.feed : cfg.keys === false || lock.indexOf("keys") >= 0 || lock.indexOf("feed") >= 0 ? "" : "Backquote" }
    var post = function (msg) {
      try {
        window.parent.postMessage(msg, hubOrigin)
      } catch (e) {}
    }
    var say = function (action) {
      post({ ptp: "overlay", action: action })
    }
    var typing = function (e) {
      var t = (e.composedPath && e.composedPath()[0]) || e.target
      if (!t || !t.tagName) return false
      if (t.tagName === "TEXTAREA") return true
      if (t.tagName === "INPUT") return !/^(button|checkbox|radio|range|submit|reset|image|file|color)$/i.test(t.type || "text")
      var editable = t.getAttribute && t.getAttribute("contenteditable")
      return t.isContentEditable === true || (editable !== null && editable !== undefined && editable !== "false") || (t.getAttribute && t.getAttribute("role") === "textbox")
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
      if (talking) {
        talking = false
        say("ptt-up")
      }
    }
    // A touch screen has an on-screen keyboard. A text field focused by script there (or taken out of the page while it has focus) raises iOS
    // Safari's grey form bar (chevrons and a tick), which then stays on screen. So on touch the hub never puts the cursor back in a field
    // for the player, and it lets go of the one that has it whenever the hub's overlay opens or closes.
    var coarse = function () {
      try {
        return !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
      } catch (e) {
        return false
      }
    }
    var blurField = function () {
      try {
        var a = document.activeElement
        if (a && a !== document.body && a !== document.documentElement && typing({ target: a })) a.blur()
      } catch (e) {}
    }
    var focusGame = function () {
      try {
        window.focus()
        var touch = coarse()
        var back = !touch && lastField && lastField.isConnected ? lastField : null
        var canvas = document.querySelector("canvas")
        if (touch) blurField()
        if (back) back.focus({ preventScroll: true })
        else if (canvas && canvas.tabIndex >= 0) canvas.focus({ preventScroll: true })
        else if (document.body) document.body.focus()
        // A moment later, in case the browser was still handing focus back to the frame.
        if (window.requestAnimationFrame) window.requestAnimationFrame(function () {
          try {
            window.focus()
          } catch (e) {}
        })
      } catch (e) {}
    }
    document.addEventListener("focusin", function (e) {
      var t = e.target
      if (t && t !== document.body && t !== document.documentElement && t.nodeType === 1) lastField = t
    }, true)
    window.addEventListener("keydown", function (e) {
      if (synthetic) return
      var bare = !e.ctrlKey && !e.metaKey && !e.altKey
      var shifted = e.shiftKey && bare
      var field = typing(e)
      if (!open && !field && keys.ptt && e.code === keys.ptt && bare && !e.shiftKey && !e.repeat && !talking) {
        talking = true
        say("ptt-down")
      }
      // The key of the chat feed's history: told to the hub, and the game still sees it (like push to talk).
      if (!open && !field && keys.feed && e.code === keys.feed && bare && !e.shiftKey && !e.repeat) say("feed")
      var action = null
      if (shifted && !field && keys.toggle && e.key === "Tab") action = "toggle"
      else if (shifted && !field && keys.toggle && e.key === "Escape") action = "leave"
      else if (shifted && !field && keys.quick && e.key === "Enter") action = "quick"
      else if (open && e.key === "Escape") action = "escape"
      if (action) {
        e.preventDefault()
        e.stopImmediatePropagation()
        try {
          if (document.pointerLockElement) document.exitPointerLock()
        } catch (x) {}
        say(action)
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
      if (talking && e.code === keys.ptt) {
        talking = false
        say("ptt-up")
      }
      delete held[e.code || e.key]
      if (open) e.stopImmediatePropagation()
    }, true)
    // A key held while the window loses focus would never be let go.
    window.addEventListener("blur", function () {
      if (talking) {
        talking = false
        say("ptt-up")
      }
    })
    window.addEventListener("message", function (e) {
      if (e.source !== window.parent || e.origin !== hubOrigin) return
      var d = e.data
      if (!d || d.ptp !== "overlay") return
      if (d.action === "open") {
        open = true
        release()
        if (coarse()) blurField()
      } else if (d.action === "blur") {
        blurField()
      } else if (d.action === "closed" || d.action === "focus") {
        if (d.action === "closed") open = false
        focusGame()
      } else if (d.action === "keys") {
        // The hub can turn a key on or off; what the game opted out of stays off.
        if (typeof d.toggle === "boolean" && lock.indexOf("keys") < 0) keys.toggle = d.toggle
        if (typeof d.quick === "boolean" && lock.indexOf("quick") < 0 && lock.indexOf("keys") < 0) keys.quick = d.quick
        if (typeof d.ptt === "string" && /^[A-Za-z0-9]{0,24}$/.test(d.ptt) && lock.indexOf("ptt") < 0 && lock.indexOf("keys") < 0) keys.ptt = d.ptt
        if (typeof d.feed === "string" && /^[A-Za-z0-9]{0,24}$/.test(d.feed) && lock.indexOf("feed") < 0 && lock.indexOf("keys") < 0) keys.feed = d.feed
      }
    })
    var control = { post: post }
    try {
      Object.defineProperty(globalThis, "__ptpKeys", { value: control })
    } catch (e) {}
    return control
  }
  // #endregion

  // In the hub's frame, Shift+Tab and Shift+Enter open its chat without the game seeing them.
  var injected = typeof __ptpCfg !== "undefined"
  var cfgIn = injected ? __ptpCfg : {}
  hubKeys(launch && launch.hub, cfgIn)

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

  var handlers = { message: new Set(), join: new Set(), leave: new Set(), change: new Set(), match: new Set(), countdown: new Set(), kicked: new Set(), conn: new Set() }
  var players = new Map() // everyone in the lobby, by id
  var online = new Set()
  var queue = []
  var socket = null
  var welcomed = false
  var closed = false
  var retry = null // the pending reconnection, if any
  var retryBase = 1000 // first wait before reconnecting, doubling to retryMax; room.tune() changes both (tests, games that want it quicker)
  var retryMax = 10000
  var delay = retryBase
  var everWelcomed = false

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
    if (lobby.state === "open") matchLatch(false)
    if (text === lastLobby) return
    lastLobby = text
    lobby.members.forEach(function (p) {
      players.set(p.id, p)
    })
    fire("change", lobby)
    // Lobby v2 carries the countdown on the lobby itself.
    if (lobby.countdownEndsAt !== undefined && (lobby.countdownEndsAt || null) !== lastCountdown) countdown(lobby.countdownEndsAt || null)
  }

  /** The host moved the lobby to another mode (the hub says so on the room and through the hub's page): games reload what they know of the mode. */
  var lastMode = null
  function modeChanged(mode) {
    if (typeof mode !== "string" || mode === lastMode) return
    lastMode = mode
    if (session && session.lobby) session.lobby.mode = mode
    fire("modechange", { mode: mode })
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
    gotMatch({ matchId: match.matchId, settings: match.settings, members: match.members })
  }

  /** A word to the hub's server on this game's own room connection (matchReady, heartbeat): how far along the game is. Dropped when the room is not up. */
  function roomSay(type) {
    try {
      if (socket && welcomed && socket.readyState === 1) socket.send(JSON.stringify({ type: type }))
    } catch (e) {
      /* the room is going away */
    }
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
        } else if (message.type === "lobby-mode") {
          modeChanged(message.mode)
        } else if (message.type === "lobby-countdown") {
          countdown(message.endsAt)
        } else if (message.type === "lobby-kicked") {
          fire("kicked", { lobbyId: message.lobbyId })
        } else if (message.type === "welcome") {
          if (message.lobby) setLobby(message.lobby)
          var resumed = everWelcomed
          welcomed = true
          everWelcomed = true
          delay = retryBase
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
          fire("conn", { up: true, resumed: resumed, final: false })
          // A game that was ready (or already running the match) before the room came up says so now.
          if (handedOff) roomSay("matchReady")
          if (fired) roomSay("heartbeat")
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
        var wasUp = welcomed
        socket = null
        welcomed = false
        // 1008: the hub does not want this connection (expired, or opened elsewhere).
        if (event.code === 1008) {
          closed = true
          queue.length = 0
        }
        if (wasUp || closed) fire("conn", { up: false, resumed: false, final: closed })
        if (closed) return
        // A little jitter, so a room full of players that lost the hub together do not all come back in the same instant.
        retry = setTimeout(function () {
          retry = null
          connect()
        }, Math.round(delay * (0.85 + Math.random() * 0.3)))
        delay = Math.min(delay * 2, retryMax)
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

  var sessionPromise = null

  /** Sends a lobby change; resolves true when the hub accepted it. Inside the hub's page it goes through the page, else straight to the hub. */
  function lobbyCall(method, path, body) {
    return viaHub(path, body).then(function (done) {
      return done === null ? lobbyHttp(method, path, body) : done
    })
  }

  function lobbyHttp(method, path, body) {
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

  // #region The window channel to the hub's page
  // In the hub's frame the game and the hub also talk by postMessage. To the hub: {ptp:"lobby", op, rid?, ...} with op one of
  // hello, ready, settings, choice, startMatch, leave, handoff. From the hub: {ptp:"lobby-event", event, ...} with event one of
  // hello, result, lobby, countdown, matchStart. Each side listens only to the other's window and origin.
  var hubOrigin = launch && launch.hub
  var framed = !!hubOrigin && !!window.parent && window.parent !== window && window.parent.parent === window.parent && !!window.addEventListener
  var live = false // the hub's page has answered us
  var asked = {} // request id -> resolve
  var counter = 0
  var sent = []

  /** Posts one op to the hub's page; false when it was not sent (not in the hub, or the game is flooding). */
  function toHub(op, body) {
    if (!framed) return false
    var now = Date.now()
    while (sent.length && now - sent[0] > 5000) sent.shift()
    if (sent.length >= 20) return false
    sent.push(now)
    var message = { ptp: "lobby", op: op }
    if (body) Object.keys(body).forEach(function (k) { message[k] = body[k] })
    try {
      window.parent.postMessage(message, hubOrigin)
      return true
    } catch (e) {
      return false
    }
  }

  /** Asks the hub's page to do a lobby op. Resolves true or false with its answer; null when the page cannot or does not answer in time (so the caller can go straight to the hub). */
  function viaHub(path, body) {
    var op = { ready: "ready", settings: "settings", choice: "choice", start: "startMatch", leave: "leave" }[path]
    if (!op || !live) return Promise.resolve(null)
    var data = {}
    if (path === "ready") data.ready = !!(body && body.ready)
    else if (path === "settings") data.patch = body && body.settings
    else if (path === "choice") data = { id: body && body.id, option: body && body.option }
    else if (path === "start" && body && body.requireReady) data.requireReady = true
    return new Promise(function (resolve) {
      var id = "r" + ++counter
      var timer = setTimeout(function () {
        delete asked[id]
        resolve(null)
      }, 2500)
      asked[id] = function (ok) {
        clearTimeout(timer)
        resolve(ok)
      }
      data.rid = id
      if (!toHub(op, data)) {
        clearTimeout(timer)
        delete asked[id]
        resolve(null)
      }
    })
  }

  var autoHanded = false
  var handedOff = false // the game has called matchReady()
  var handoffAcked = false // and the hub's page said it heard
  var held = null // a match start heard from the hub's server, waiting for the hub's page to say the lobby screen is gone
  var released = false
  var fired = false
  var holdTimer = null
  function matchLatch(on) {
    fired = on
    if (!on) {
      released = false
      held = null
      clearTimeout(holdTimer)
    }
  }
  function deliver(match) {
    if (fired) return
    fired = true
    clearTimeout(holdTimer)
    fire("match", match)
    roomSay("heartbeat")
  }
  /** The match start the hub's server sent. With the hub's page answering, it waits for the lobby screen to hand over. */
  function gotMatch(match) {
    if (fired) return
    if (!live || released) return deliver(match)
    held = match
    clearTimeout(holdTimer)
    holdTimer = setTimeout(function () {
      released = true
      if (held) {
        var m = held
        held = null
        deliver(m)
      }
    }, (cfgIn.ready || 8000) + 3000)
  }
  function releaseMatch() {
    released = true
    clearTimeout(holdTimer)
    if (held) {
      var m = held
      held = null
      return deliver(m)
    }
    // The room's own copy normally comes within a moment; if it does not, the lobby the hub's page gave us is enough.
    setTimeout(function () {
      if (fired || !session || !session.lobby) return
      deliver({ matchId: session.lobby.id, settings: session.lobby.settings || {}, members: session.lobby.members || [] })
    }, 1500)
  }

  function fromHubLobby(next) {
    if (!next || typeof next !== "object" || !Array.isArray(next.members)) return
    // The hub's page knows less than the hub's server: its words are laid over what we have.
    var merged = {}
    if (session && session.lobby) Object.keys(session.lobby).forEach(function (k) { merged[k] = session.lobby[k] })
    ;["id", "state", "hostId", "mode", "settings"].forEach(function (k) {
      if (next[k] !== undefined) merged[k] = next[k]
    })
    merged.members = next.members
    // Bots (members marked `bot`) are known to the hub's server, not to its page: keep the ones the page's list lacks.
    if (session && session.lobby && Array.isArray(session.lobby.members)) {
      var listed = {}
      next.members.forEach(function (m) { if (m) listed[m.id] = true })
      session.lobby.members.forEach(function (m) {
        if (m && m.bot === true && !listed[m.id]) merged.members = merged.members.concat([m])
      })
    }
    // The countdown comes by its own event from the hub's page; the copy the server gave us would be stale.
    delete merged.countdownEndsAt
    setLobby(merged)
  }

  if (framed)
    window.addEventListener("message", function (e) {
      if (e.source !== window.parent || e.origin !== hubOrigin) return
      var d = e.data
      if (!d || d.ptp !== "lobby-event" || typeof d.event !== "string") return
      if (d.event === "hello") {
        // Usually the answer to our own hello; said again only if the hub's page is greeting a game that has not yet been heard.
        var greet = !live && Date.now() - helloAt > 1500
        live = true
        if (greet) hello()
        // The hub's page started listening after the game said it could take a match.
        else if (handedOff && !handoffAcked) toHub("handoff")
      } else if (d.event === "result") {
        live = true
        var done = typeof d.rid === "string" && asked[d.rid]
        if (done) {
          delete asked[d.rid]
          done(d.ok === true)
        }
      } else if (d.event === "lobby") {
        live = true
        load().then(function () {
          fromHubLobby(d.lobby)
        })
      } else if (d.event === "countdown") {
        live = true
        countdown(typeof d.endsAt === "string" ? d.endsAt : null)
      } else if (d.event === "matchStart" || d.event === "match") {
        // "match" is the older name; a payload with the match's own id, settings and members is used as it is.
        live = true
        if (typeof d.matchId === "string" && !fired) held = { matchId: d.matchId, settings: d.settings, members: d.members }
        load().then(releaseMatch)
      } else if (d.event === "mode") {
        live = true
        modeChanged(d.mode)
      } else if (d.event === "kicked") {
        live = true
        fire("kicked", { lobbyId: typeof d.lobbyId === "string" ? d.lobbyId : session && session.lobby ? session.lobby.id : null })
      }
    })
  // The hub's page answers; until it does the game's calls go straight to the hub, as before.
  var helloAt = 0
  function hello() {
    helloAt = Date.now()
    toHub("hello", { v: 1, readyMs: cfgIn.ready })
  }
  if (framed) hello()
  // #endregion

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
      /**
       * Called with {matchId, settings, members} on every player's page when the host starts the match. Each member carries `choices`.
       * In the hub it fires once the hub's lobby screen has gone: registering a handler counts as matchReady() unless you pass {hold: true}
       * as the second argument and call matchReady() yourself when loaded; otherwise the hub's wait (8 seconds) ends it.
       */
      onMatchStart: function (handler, options) {
        var off = subscribe("match", handler)
        // Registering a handler says the game can take a match, so the hub's lobby screen may give way. A game that needs longer
        // (it is still loading) passes {hold: true} and calls ptp.matchReady() itself.
        if (!(options && options.hold) && !autoHanded) {
          autoHanded = true
          setTimeout(function () {
            globalThis.PushToPlay.matchReady()
          }, 0)
        }
        return off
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
      /** Called with {mode} when the host moves the lobby to another mode: the mode you were opened for is no longer the one being played. */
      onModeChange: function (handler) {
        return subscribe("modechange", handler)
      },
      /** Called when the host removes you from the lobby. */
      onKicked: function (handler) {
        return subscribe("kicked", handler)
      },
    },
    /**
     * Resolves {inHub} once the hub's session has loaded (never rejects). `{match: true}` (or F's older `{handoff: true}`) also
     * does matchReady(): the game can start a match at once, so call it when it can, not at page load.
     */
    ready: function (options) {
      if (options && (options.match || options.handoff)) globalThis.PushToPlay.matchReady()
      return load()
    },
    /** The same as matchReady(), resolving like ready(): {inHub}. */
    handoff: function () {
      globalThis.PushToPlay.matchReady()
      return load()
    },
    /**
     * Tells the hub this game has loaded and can take a match: the hub's lobby screen then gives way and onMatchStart fires.
     * Call it once the game is showing its menu or loading screen and has registered onMatchStart. Resolves true when the hub took it.
     * Without it the lobby screen leaves by itself after a few seconds.
     */
    matchReady: function () {
      handedOff = true
      roomSay("matchReady")
      if (!framed) return Promise.resolve(false)
      return new Promise(function (resolve) {
        var id = "r" + ++counter
        var timer = setTimeout(function () {
          delete asked[id]
          resolve(false)
        }, 2500)
        asked[id] = function (ok) {
          clearTimeout(timer)
          if (ok) handoffAcked = true
          resolve(ok)
        }
        if (!toHub("handoff", { rid: id })) {
          clearTimeout(timer)
          delete asked[id]
          resolve(false)
        }
      })
    },
    /** True for the copy the hub's script added to a game that never loaded the SDK. */
    injected: injected,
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
      /** True while the room socket has said hello and been welcomed. */
      connected: function () {
        return welcomed
      },
      /**
       * Called with {up, resumed, final} when the room connection comes up (resumed: true for every welcome after the first) and
       * when it goes down (final: true when the hub will not take it back). Used by ptp.mp; a game rarely needs it.
       */
      onConnection: function (handler) {
        var off = subscribe("conn", handler)
        if (welcomed) handler({ up: true, resumed: false, final: false })
        return off
      },
      /** Advanced: the wait before reconnecting (it doubles up to `maxMs`). The defaults are 1000 and 10000. */
      tune: function (options) {
        if (options && options.baseMs >= 10 && options.baseMs <= 60000) delay = retryBase = options.baseMs
        if (options && options.maxMs >= 10 && options.maxMs <= 120000) retryMax = options.maxMs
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

  // #region ptp.mp: the multiplayer engine, generated from src/mp.js by build.mjs (edit that file, not this region)
  /**
   * ptp.mp: the game-side multiplayer engine. One API for every game: a roster, a host, bots, settings, events, shared state with a
   * snapshot for late joiners, rpc to the host, host migration, reconnect with resume, ping and a shared clock.
   *
   * Source of truth for this text is packages/sdk/src/mp.js; `node packages/sdk/build.mjs` copies it into sdk.js between the
   * `#region ptp.mp` markers (a test fails when the two differ). It uses only the public `ptp` object, so it can be run against a fake.
   * Contract and wire format: docs/design-multiplayer-engine.md ("Contract as built"), game author guide: docs/porting-a-game.md.
   */
  function makeMp(ptp) {
    // What the hub's relay allows (apps/server/src/rooms.ts, LIMITS.frameBytes): 16 KB a frame, 1000 messages per player per 10 s,
    // shared with the game's own sends. ptp.mp keeps well inside both.
    var LIMITS = {
      maxMessageBytes: 14000, // a whole envelope, in UTF-8 bytes (the relay cuts a player off at 16384 for the frame)
      maxValueBytes: 8000, // one shared state value, as JSON
      maxKeys: 64,
      maxDepth: 24, // the relay refuses 64
      maxTypeLength: 48,
      burst: 40, // events: a burst of 40, then 50 a second
      perSecond: 50,
      stateMs: 50, // state goes out in batches, at most 20 a second
      windowMs: 10000,
      windowMax: 600, // everything this helper sends in 10 s; the relay's budget is 1000
      inBurst: 150, // from one other player: a burst of 150, then 120 a second; the rest is dropped
      inPerSecond: 120,
      maxQueued: 50, // reliable events held while the connection is down
      queueMs: 10000,
      maxPending: 16, // rpc calls waiting for an answer
    }
    var NAME = /^[A-Za-z0-9_.:-]{1,64}$/
    var TYPE = /^[A-Za-z0-9_.:-]{1,48}$/
    var TIMING = { graceMs: 5000, settleMs: 1500, snapshotMs: 800, snapshotWaitMs: 3000, migrateMs: 600, rpcMs: 5000, pingMs: 3000, syncMs: 20000 }

    var HANDLERS = ["join", "leave", "away", "back", "host", "bots", "settings", "end", "conn"]
    var listeners = {}
    HANDLERS.forEach(function (n) {
      listeners[n] = new Set()
    })
    var typeHandlers = new Map() // event type -> Set
    var watchers = new Map() // state key -> Set
    var rpcHandlers = new Map() // name -> function

    var joining = null // the promise join() returned
    var live = false // the session is running (after join() was called, until it ends)
    var open = false // join() has resolved: events fire from now on
    var net = false // messages go over the hub's room
    var solo = false // no hub lobby: alone, outside the hub or in a solo mode
    var timing = TIMING
    var me = null // my entry in players
    var iid = "" // this page's instance, so a reload is told from a reconnect
    var seq = 0
    var humans = new Map() // id -> {p, present, away, timer}
    var order = [] // lobby order of human ids
    var players = [] // present humans (and ones away for a moment), me included
    var bots = []
    var settings = {}
    var lobbyHost = null // the lobby's own host
    var standIn = null // the host elected while the lobby still named the one who left: the lobby's word replaces it
    var hostId = null
    var epoch = 0
    var demoted = {} // hosts that went missing: they do not get the role back by themselves
    var connected = false
    var everConnected = false
    var matchId = ""
    var matchKnown = false // matchId came from the hub's go signal (or the lobby itself), not from guessing
    var modeId = null
    var modeInfo = null
    var session = null
    var store = new Map() // key -> {v, c, w}
    var clock = 0
    var dirty = new Set()
    var flushTimer = null
    var lastFlush = 0
    var tokens = 0
    var tokenAt = 0
    var winStart = 0
    var winCount = 0
    var inbound = {} // sender id -> {tokens, at}
    var lastSeen = {} // sender id -> {i, s}
    var outbox = []
    var gotSnap = false
    var askTimer = null
    var lastAnswer = {}
    var pendingRpc = new Map()
    var rpcId = 0
    var pings = new Map()
    var pingId = 0
    var samples = []
    var offset = 0
    var syncTimer = null
    var migration = null
    var early = null // events that came before join() resolved, and until the game has had a turn to listen
    var stats = { sent: 0, received: 0, dropped: 0, refused: 0 }
    var offs = []

    function unref(t) {
      if (t && typeof t === "object" && t.unref) t.unref()
      return t
    }
    function later(fn, ms) {
      return unref(setTimeout(fn, ms))
    }
    function safe(fn, a, b) {
      try {
        return fn(a, b)
      } catch (e) {
        setTimeout(function () {
          throw e
        })
      }
    }
    function emit(name, a, b) {
      if (!open) return
      listeners[name].forEach(function (h) {
        safe(h, a, b)
      })
    }
    function fireSet(set, a, b) {
      if (set)
        set.forEach(function (h) {
          safe(h, a, b)
        })
    }
    function listen(set, handler) {
      set.add(handler)
      return function () {
        set.delete(handler)
      }
    }
    function mapListen(map, key, handler) {
      var set = map.get(key)
      if (!set) map.set(key, (set = new Set()))
      return listen(set, handler)
    }

    function byteLength(text) {
      var n = 0
      for (var i = 0; i < text.length; i++) {
        var c = text.charCodeAt(i)
        if (c < 0x80) n += 1
        else if (c < 0x800) n += 2
        else if (c >= 0xd800 && c < 0xdc00) {
          n += 4
          i++
        } else n += 3
      }
      return n
    }
    function depthOk(value, depth) {
      if (depth > LIMITS.maxDepth) return false
      if (value && typeof value === "object") for (var k in value) if (!depthOk(value[k], depth + 1)) return false
      return true
    }
    /** True when the value is JSON of at most `limit` UTF-8 bytes and not nested too deeply (a cycle is not). */
    function fits(value, limit) {
      try {
        if (!depthOk(value, 0)) return false
        var text = JSON.stringify(value)
        return typeof text === "string" && byteLength(text) <= limit
      } catch (e) {
        return false
      }
    }
    function randomId() {
      return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
    }
    function same(a, b) {
      return JSON.stringify(a) === JSON.stringify(b)
    }

    // ---- The roster ------------------------------------------------------------------------------------------------------------------

    function norm(member) {
      return {
        id: String(member.id),
        name: typeof member.name === "string" ? member.name : String(member.id),
        handle: typeof member.handle === "string" ? member.handle : "",
        avatar: member.avatar || null,
        choices: member.choices && typeof member.choices === "object" ? member.choices : {},
        ready: !!member.ready,
        bot: false,
        connected: true,
        isHost: false,
        isMe: false,
      }
    }
    function normBot(b) {
      var skill = Number(b.skill)
      return {
        id: String(b.id),
        name: typeof b.name === "string" ? b.name : String(b.id),
        handle: typeof b.handle === "string" ? b.handle : "",
        avatar: b.avatar || null,
        skill: isFinite(skill) ? Math.max(1, Math.min(5, Math.round(skill))) : 3,
        personality: typeof b.personality === "string" ? b.personality : "friendly",
        choices: b.choices && typeof b.choices === "object" ? b.choices : {},
        bot: true,
      }
    }
    function entryFor(member) {
      var e = humans.get(String(member.id))
      if (!e) {
        e = { p: norm(member), present: false, away: false, timer: null }
        humans.set(e.p.id, e)
      } else {
        var fresh = norm(member)
        ;["name", "handle", "avatar", "choices", "ready"].forEach(function (k) {
          e.p[k] = fresh[k]
        })
      }
      return e
    }
    function rebuild() {
      var next = []
      var ids = order.slice()
      humans.forEach(function (e, id) {
        if (ids.indexOf(id) < 0) ids.push(id)
      })
      ids.forEach(function (id) {
        var e = humans.get(id)
        if (!e || !(e.present || e.away)) return
        e.p.connected = !e.away
        e.p.isHost = id === hostId
        e.p.isMe = !!me && id === me.id
        next.push(e.p)
      })
      players = next
      if (session) {
        session.players = players
        session.host = hostPlayer()
        session.isHost = !!me && hostId === me.id
        session.epoch = epoch
      }
    }
    function hostPlayer() {
      var e = hostId && humans.get(hostId)
      return e ? e.p : null
    }
    function isHost() {
      return !!me && hostId === me.id
    }

    // ---- Host: election, migration ---------------------------------------------------------------------------------------------------

    /** Who could host: players who are here (not in the middle of dropping out). */
    function candidates(except) {
      var list = []
      humans.forEach(function (e, id) {
        if (e.present && !e.away && id !== except) list.push(id)
      })
      return list.sort()
    }
    /** The lobby's host if they are here, else the lowest id. A player who lost the role once does not get it back by themselves. */
    function pick(except) {
      var c = candidates(except)
      var fit = c.filter(function (id) {
        return !demoted[id]
      })
      if (fit.length) c = fit
      if (lobbyHost && c.indexOf(lobbyHost) >= 0) return lobbyHost
      return c[0] || (me && me.id) || null
    }
    function setHost(id, reason, ep) {
      if (!id || (id === hostId && ep === epoch)) return
      var previous = hostPlayer()
      hostId = id
      epoch = ep
      rebuild()
      var info = { host: hostPlayer(), previous: previous, reason: reason, epoch: epoch, isHost: isHost(), synced: null }
      var done
      info.synced = new Promise(function (resolve) {
        done = resolve
      })
      if (migration && migration.done) migration.done()
      migration = { done: done, timer: null, digests: {}, waiting: {}, asked: {}, outstanding: 0, finished: false }
      var mine = migration
      if (reason === "left" && net && live) reconcile(mine)
      else done()
      mine.timer = later(function () {
        finishMigration(mine, true)
      }, timing.migrateMs * 3)
      retargetRpc()
      if (net && live && !isHost()) {
        samples = []
        syncClock(0)
      }
      emit("host", info)
    }
    /** The host went missing: everyone picks the same successor, which asks the others for anything newer than it has, then tells all. */
    function onHostLost(oldId) {
      demoted[oldId] = true
      var next = pick(oldId)
      // A host who leaves tells the room before the hub has moved the lobby: until the lobby names its new host, this is a stand-in.
      standIn = lobbyHost === oldId ? next : null
      setHost(next, "left", epoch + 1)
    }
    function digest() {
      var list = []
      store.forEach(function (entry, key) {
        list.push([key, entry.c, entry.w])
      })
      return list.slice(0, LIMITS.maxKeys)
    }
    function newer(c, w, oc, ow) {
      return c > oc || (c === oc && String(w) > String(ow))
    }
    function reconcile(mig) {
      if (isHost()) {
        candidates(me.id).forEach(function (id) {
          mig.waiting[id] = true
        })
        if (!Object.keys(mig.waiting).length) return finishMigration(mig)
        mig.timer2 = later(function () {
          finishMigration(mig)
        }, timing.migrateMs)
        // Digests that got here before this player had noticed the host was gone.
        Object.keys(held).forEach(function (id) {
          if (held[id].ep === epoch) consume(id, held[id])
        })
      } else if (hostId) {
        transmit({ k: "dg", to: [hostId], ep: epoch, e: digest() }, true)
      }
    }
    function maybeFinish(mig) {
      if (mig === migration && !mig.finished && !Object.keys(mig.waiting).length && mig.outstanding <= 0) finishMigration(mig)
    }
    function finishMigration(mig, giveUp) {
      if (mig.finished) return
      mig.finished = true
      clearTimeout(mig.timer)
      clearTimeout(mig.timer2)
      if (mig === migration && !giveUp && isHost() && net) transmit({ k: "ho", id: hostId, ep: epoch, e: digest() }, true)
      mig.done()
    }

    // ---- Sending ---------------------------------------------------------------------------------------------------------------------

    function active() {
      return live && net
    }
    function take() {
      var now = Date.now()
      tokens = Math.min(LIMITS.burst, tokens + ((now - tokenAt) / 1000) * LIMITS.perSecond)
      tokenAt = now
      if (tokens < 1) return false
      tokens -= 1
      return true
    }
    function windowOk(essential) {
      var now = Date.now()
      if (now - winStart >= LIMITS.windowMs) {
        winStart = now
        winCount = 0
      }
      return winCount < LIMITS.windowMax + (essential ? 100 : 0)
    }
    /** Sends one envelope over the room. Returns false when it was not sent: not connected, over a budget, too big. */
    function transmit(env, essential) {
      if (!active() || !connected || !ptp.room.connected()) return false
      if (!essential && !take()) return (stats.refused++, false)
      if (!windowOk(essential)) return (stats.refused++, false)
      env.__ptpmp = 1
      env.i = iid
      env.s = seq + 1
      if (!fits(env, LIMITS.maxMessageBytes)) return (stats.refused++, false)
      seq++
      winCount++
      stats.sent++
      ptp.room.send(env)
      return true
    }

    function send(type, data, options) {
      if (!active() || typeof type !== "string" || !TYPE.test(type)) return false
      var env = { k: "ev", t: type, d: data === undefined ? null : data }
      if (options && options.to !== undefined) {
        var to = typeof options.to === "string" ? [options.to] : Array.isArray(options.to) ? options.to.filter(function (x) {
          return typeof x === "string" && me && x !== me.id
        }).slice(0, 32) : []
        if (!to.length) return false
        env.to = to
      }
      if (!connected || !ptp.room.connected()) {
        if (!(options && options.reliable) || outbox.length >= LIMITS.maxQueued || !fits(env, LIMITS.maxMessageBytes)) return false
        outbox.push({ env: env, at: Date.now() })
        return true
      }
      return transmit(env, false)
    }
    function flushOutbox() {
      var now = Date.now()
      outbox.splice(0).forEach(function (item) {
        if (now - item.at <= LIMITS.queueMs) transmit(item.env, false)
      })
    }

    // ---- Shared state ----------------------------------------------------------------------------------------------------------------

    function hostKey(key) {
      return key.slice(0, 5) === "host."
    }
    /** Last writer wins: the higher counter, and for equal counters the higher writer id. Returns true when the value changed. */
    function apply(key, value, c, w, from, trusted) {
      if (typeof key !== "string" || !NAME.test(key) || typeof c !== "number" || !isFinite(c) || c < 0 || c > 9007199254740991) return false
      if (typeof w !== "string" || w.length > 64) return false
      if (!trusted && hostKey(key) && w !== hostId) return false
      if (!fits({ v: value === undefined ? null : value }, LIMITS.maxValueBytes)) return false
      var old = store.get(key)
      if (!old && store.size >= LIMITS.maxKeys) return false
      if (old && !newer(c, w, old.c, old.w)) return false
      clock = Math.max(clock, c)
      store.set(key, { v: value, c: c, w: w })
      if (me && w !== me.id) {
        var e = humans.get(w)
        fireSet(watchers.get(key), value, { from: e ? e.p : from || null, counter: c })
      }
      return true
    }
    function state(key, value) {
      if (typeof key !== "string" || !NAME.test(key)) return arguments.length < 2 ? undefined : false
      if (arguments.length < 2) return store.has(key) ? store.get(key).v : undefined
      if (value === undefined) value = null
      if (!fits({ v: value }, LIMITS.maxValueBytes)) return false
      if (!store.has(key) && store.size >= LIMITS.maxKeys) return false
      if (hostKey(key) && me && joined() && !isHost()) return false
      store.set(key, { v: value, c: ++clock, w: me ? me.id : "" })
      dirty.add(key)
      schedule()
      return true
    }
    function joined() {
      return live && !!me
    }
    function schedule() {
      if (flushTimer || !active() || !dirty.size || !open) return
      flushTimer = later(flush, Math.max(0, LIMITS.stateMs - (Date.now() - lastFlush)))
    }
    function flush() {
      flushTimer = null
      if (!active() || !connected || !ptp.room.connected()) return
      if (!windowOk(false)) {
        flushTimer = later(flush, LIMITS.stateMs * 4)
        return
      }
      lastFlush = Date.now()
      var keys = Array.from(dirty)
      dirty.clear()
      var chunk = []
      var out = function () {
        if (chunk.length) transmit({ k: "st", e: chunk }, true)
        chunk = []
      }
      keys.forEach(function (key) {
        var entry = store.get(key)
        if (!entry || entry.w !== me.id) return
        var item = [key, entry.v, entry.c]
        if (!fits({ k: "st", e: chunk.concat([item]), i: iid, s: seq + 1, __ptpmp: 1 }, LIMITS.maxMessageBytes)) out()
        chunk.push(item)
      })
      out()
    }
    function markAllMine() {
      store.forEach(function (entry, key) {
        if (entry.w === "") entry.w = me.id
        if (entry.w === me.id) dirty.add(key)
      })
    }

    // ---- Snapshots: late join, resume, migration -------------------------------------------------------------------------------------

    /** The player who answers someone's request: the host, or when the host is the one asking, the lowest other id. */
    function answerer(requester) {
      if (hostId && hostId !== requester && (humans.get(hostId) || {}).present) return hostId
      return candidates(requester)[0] || null
    }
    function requestSnapshot(tries) {
      clearTimeout(askTimer)
      askTimer = null
      if (!active() || gotSnap) return
      var target = answerer(me.id)
      if (!target) return finishSnapshot()
      if (connected) transmit({ k: "sq", to: [target], have: digest() }, true)
      if (tries >= 5) return finishSnapshot()
      askTimer = later(function () {
        requestSnapshot(tries + 1)
      }, timing.snapshotMs * (tries + 1))
    }
    function finishSnapshot() {
      gotSnap = true
      clearTimeout(askTimer)
      askTimer = null
      snapWaiters.splice(0).forEach(function (f) {
        f()
      })
    }
    var snapWaiters = []
    function entriesMore(have) {
      var theirs = new Map()
      if (Array.isArray(have))
        have.slice(0, LIMITS.maxKeys).forEach(function (e) {
          if (Array.isArray(e) && typeof e[0] === "string") theirs.set(e[0], e)
        })
      var out = []
      store.forEach(function (entry, key) {
        var t = theirs.get(key)
        if (!t || newer(entry.c, entry.w, Number(t[1]), t[2])) out.push([key, entry.v, entry.c, entry.w])
      })
      return out
    }
    /** Sends `entries` to one player in as many messages as the relay's frame needs. */
    function chunked(kind, to, entries, extra) {
      var chunks = []
      var chunk = []
      var wrap = function (list, last) {
        var env = { k: kind, to: [to], e: list, last: last, __ptpmp: 1, i: iid, s: seq + 1 }
        for (var x in extra) env[x] = extra[x]
        return env
      }
      entries.forEach(function (item) {
        if (!fits(wrap([item], false), LIMITS.maxMessageBytes)) return // one value alone too big for the relay: left out
        if (!fits(wrap(chunk.concat([item]), false), LIMITS.maxMessageBytes)) {
          chunks.push(chunk)
          chunk = []
        }
        chunk.push(item)
      })
      chunks.push(chunk)
      chunks.forEach(function (list, n) {
        var env = wrap(list, n === chunks.length - 1)
        delete env.__ptpmp
        delete env.i
        delete env.s
        transmit(env, true)
      })
    }
    function answer(to, have) {
      var now = Date.now()
      if (lastAnswer[to] && now - lastAnswer[to] < 250) return
      lastAnswer[to] = now
      chunked("sn", to, entriesMore(have), { host: hostId, ep: epoch, mid: matchId })
    }

    // ---- Receiving -------------------------------------------------------------------------------------------------------------------

    function allowIn(id) {
      var now = Date.now()
      var b = inbound[id] || (inbound[id] = { tokens: LIMITS.inBurst, at: now })
      b.tokens = Math.min(LIMITS.inBurst, b.tokens + ((now - b.at) / 1000) * LIMITS.inPerSecond)
      b.at = now
      if (b.tokens < 1) return false
      b.tokens -= 1
      return true
    }
    function forMe(to) {
      if (to === undefined) return true
      if (typeof to === "string") return to === me.id
      return Array.isArray(to) && to.indexOf(me.id) >= 0
    }
    function present(id) {
      var e = humans.get(id)
      return !!e && e.present
    }

    function receive(data, from) {
      if (!live || !me || !data || typeof data !== "object" || data.__ptpmp !== 1 || typeof data.k !== "string") return
      if (!from || typeof from.id !== "string" || from.id === me.id) return
      if (!present(from.id)) return stats.dropped++
      if (!allowIn(from.id)) return stats.dropped++
      var seen = lastSeen[from.id]
      if (typeof data.i !== "string" || data.i.length > 24 || typeof data.s !== "number") return stats.dropped++
      if (!seen || seen.i !== data.i) lastSeen[from.id] = { i: data.i, s: data.s }
      else if (data.s <= seen.s) return stats.dropped++
      else seen.s = data.s
      if (!forMe(data.to)) return
      stats.received++
      var sender = humans.get(from.id).p
      switch (data.k) {
        case "ev":
          if (typeof data.t !== "string" || !TYPE.test(data.t)) break
          // Players resolve their join() a few milliseconds apart: what a quick one sends first is kept for a slow one.
          if (!open || early) {
            if (!early) early = []
            if (early.length < 200) early.push([data.t, data.d === undefined ? null : data.d, sender])
            break
          }
          fireSet(typeHandlers.get(data.t), data.d === undefined ? null : data.d, sender)
          break
        case "st":
          if (Array.isArray(data.e))
            data.e.slice(0, LIMITS.maxKeys).forEach(function (e) {
              if (Array.isArray(e)) apply(e[0], e[1], e[2], from.id, sender, false)
            })
          break
        case "sq":
          if (answerer(from.id) === me.id) answer(from.id, data.have)
          break
        case "sn":
          if (data.to !== undefined && !forMe(data.to)) break
          // Only the player who should be answering is believed, and a newer host or epoch it names is taken as it says.
          if (from.id !== answerer(me.id) && from.id !== hostId) break
          if (Array.isArray(data.e))
            data.e.slice(0, LIMITS.maxKeys).forEach(function (e) {
              if (Array.isArray(e)) apply(e[0], e[1], e[2], e[3], null, true)
            })
          if (typeof data.ep === "number" && typeof data.host === "string") adopt(data.host, data.ep, "sync")
          // A late joiner that only knows the lobby's id takes the match's own id from the host.
          if (!matchKnown && typeof data.mid === "string" && data.mid && data.mid.length <= 64) {
            matchId = data.mid
            if (session) session.matchId = matchId
          }
          if (data.last) finishSnapshot()
          break
        case "dg":
          gotDigest(from.id, data)
          break
        case "nd":
          if (Array.isArray(data.keys)) {
            var wanted = []
            data.keys.slice(0, LIMITS.maxKeys).forEach(function (key) {
              if (store.has(key)) wanted.push([key, store.get(key).v, store.get(key).c, store.get(key).w])
            })
            chunked("fl", from.id, wanted, {})
          }
          break
        case "fl":
          if (migration && migration.asked[from.id] && Array.isArray(data.e)) {
            data.e.slice(0, LIMITS.maxKeys).forEach(function (e) {
              if (Array.isArray(e)) apply(e[0], e[1], e[2], e[3], null, true)
            })
            if (data.last) {
              delete migration.asked[from.id]
              migration.outstanding--
              maybeFinish(migration)
            }
          }
          break
        case "ho":
          if (from.id === data.id && typeof data.ep === "number") {
            // Believed only from the player everyone would pick next, and only when the host it replaces is already missing here.
            var cur = hostId && humans.get(hostId)
            if (data.ep > epoch && (!cur || !cur.present || cur.away) && data.id === pick(hostId)) adopt(data.id, data.ep, "announce")
            if (data.id === hostId && data.ep === epoch && migration && !isHost()) finishMigration(migration)
            if (data.id === hostId && Array.isArray(data.e) && behind(data.e)) {
              gotSnap = false
              requestSnapshot(0)
            }
          }
          break
        case "pi":
          transmit({ k: "po", to: [from.id], n: data.n, t0: data.t0, tn: now() }, true)
          break
        case "po":
          gotPong(from.id, data)
          break
        case "rq":
          serve(from.id, data)
          break
        case "rs":
          answered(from.id, data)
          break
        case "by":
          if (humans.get(from.id).present) drop(from.id, "left")
          break
        case "en":
          if (from.id === hostId) finish({ reason: typeof data.r === "string" ? data.r.slice(0, 64) : "ended", by: sender })
          break
      }
    }
    /** True when the host's digest has something we lack. */
    function behind(list) {
      return list.slice(0, LIMITS.maxKeys).some(function (e) {
        if (!Array.isArray(e) || typeof e[0] !== "string") return false
        var mine = store.get(e[0])
        return !mine || newer(Number(e[1]), e[2], mine.c, mine.w)
      })
    }
    function adopt(id, ep, reason) {
      if (typeof id !== "string" || typeof ep !== "number" || ep <= epoch || !present(id)) return
      if (hostId && hostId !== id) demoted[hostId] = true
      setHost(id, reason, ep)
    }
    var held = {}
    function gotDigest(from, data) {
      if (typeof data.ep !== "number" || !Array.isArray(data.e)) return
      held[from] = { ep: data.ep, e: data.e }
      if (migration && isHost() && data.ep === epoch) consume(from, data)
    }
    function consume(from, data) {
      var mig = migration
      delete held[from]
      if (!mig || mig.finished) return
      delete mig.waiting[from]
      var want = []
      data.e.slice(0, LIMITS.maxKeys).forEach(function (e) {
        if (!Array.isArray(e) || typeof e[0] !== "string" || !NAME.test(e[0])) return
        var mine = store.get(e[0])
        if (!mine || newer(Number(e[1]), e[2], mine.c, mine.w)) want.push(e[0])
      })
      if (want.length) {
        mig.asked[from] = true
        mig.outstanding++
        transmit({ k: "nd", to: [from], keys: want }, true)
      }
      maybeFinish(mig)
    }

    // ---- Presence --------------------------------------------------------------------------------------------------------------------

    function came(player) {
      if (!live || !me || !player || typeof player.id !== "string" || player.id === me.id) return
      var e = humans.get(player.id)
      if (!e) {
        e = entryFor(player)
        order.push(player.id)
      }
      var wasPresent = e.present
      var wasAway = e.away
      clearTimeout(e.timer)
      e.away = false
      e.present = true
      rebuild()
      if (!wasPresent) {
        if (epoch === 0) electInitial()
        emit("join", e.p)
      } else if (wasAway) emit("back", e.p)
    }
    /** Before anyone has left, the role simply goes to the lobby's host (or the lowest id), whoever arrives first. */
    function electInitial() {
      var current = hostId && humans.get(hostId)
      if (current && current.away) return // a host whose line blinked is still the host until the grace period is over
      var want = pick()
      if (want && want !== hostId) setHost(want, "election", 0)
    }
    function went(player) {
      if (!live || !me || !player) return
      var e = humans.get(player.id)
      if (!e || !e.present || e.away || e === humans.get(me.id)) return
      e.away = true
      e.timer = later(function () {
        drop(player.id, "timeout")
      }, timing.graceMs)
      rebuild()
      emit("away", e.p)
    }
    function drop(id, reason) {
      var e = humans.get(id)
      if (!e || !(e.present || e.away) || (me && id === me.id)) return
      clearTimeout(e.timer)
      e.present = false
      e.away = false
      delete lastSeen[id]
      delete inbound[id]
      rebuild()
      emit("leave", e.p, reason)
      if (id === hostId) onHostLost(id)
      else if (epoch === 0) electInitial()
    }

    // ---- The lobby: roster, bots, settings -------------------------------------------------------------------------------------------

    function lobbyChanged(lobby) {
      if (!live || !lobby) return
      lobbyHost = typeof lobby.hostId === "string" ? lobby.hostId : null
      var list = Array.isArray(lobby.members) ? lobby.members : []
      var humansIn = list.filter(function (m) {
        return m && m.bot !== true && m.id
      })
      var botsIn = list.filter(function (m) {
        return m && m.bot === true && m.id
      })
      if (!botsIn.length && Array.isArray(lobby.bots)) botsIn = lobby.bots.filter(function (b) {
        return b && b.id
      })
      var ids = humansIn.map(function (m) {
        return String(m.id)
      })
      if (ids.length) {
        order = ids
        humansIn.forEach(entryFor)
        // Someone no longer in the lobby has no place in the match.
        humans.forEach(function (e, id) {
          if (ids.indexOf(id) < 0 && (!me || id !== me.id) && (e.present || e.away)) drop(id, "removed")
        })
      }
      // The hub has now named the lobby's host: a stand-in elected before it did gives the role to that host, if they are here.
      var named = lobbyHost && humans.get(lobbyHost)
      if (standIn !== null && named && named.present && !named.away && !demoted[lobbyHost]) {
        var successor = lobbyHost
        standIn = null
        if (successor !== hostId) setHost(successor, "left", epoch + 1)
      }
      var nextBots = botsIn.map(normBot)
      var botsMoved = !same(nextBots, bots)
      bots = nextBots
      if (lobby.settings && typeof lobby.settings === "object") {
        var changed = Object.keys(lobby.settings).filter(function (k) {
          return !same(lobby.settings[k], settings[k])
        })
        Object.keys(settings).forEach(function (k) {
          if (!(k in lobby.settings) && changed.indexOf(k) < 0) changed.push(k)
        })
        settings = JSON.parse(JSON.stringify(lobby.settings))
        if (session) session.settings = settings
        if (changed.length) emit("settings", settings, changed)
      }
      if (typeof lobby.mode === "string") modeId = lobby.mode
      rebuild()
      if (session) {
        session.bots = bots
        session.mode = modeId
      }
      if (botsMoved) emit("bots", bots)
      if (epoch === 0 && (lobby.state === "open" || lobby.state === "started")) electInitial()
      if (lobby.state === "ended" || lobby.phase === "ended") finish({ reason: "ended", by: null })
    }

    // ---- rpc, ping, clock ------------------------------------------------------------------------------------------------------------

    function now() {
      return Date.now() + offset
    }
    function serve(from, data) {
      if (typeof data.id !== "number" || typeof data.n !== "string" || !TYPE.test(data.n)) return
      var reply = function (ok, v) {
        var env = { k: "rs", to: [from], id: data.id, ok: ok }
        if (ok) env.v = v === undefined ? null : v
        else env.e = String(v).slice(0, 200)
        if (!transmit(env, true)) {
          if (ok) transmit({ k: "rs", to: [from], id: data.id, ok: false, e: "reply too large" }, true)
        }
      }
      if (!isHost()) return reply(false, "not the host")
      var handler = rpcHandlers.get(data.n)
      if (!handler) return reply(false, "unknown rpc")
      var sender = humans.get(from).p
      try {
        Promise.resolve(handler(data.a === undefined ? null : data.a, sender)).then(
          function (v) {
            reply(true, v)
          },
          function (e) {
            reply(false, e && e.message ? e.message : "failed")
          },
        )
      } catch (e) {
        reply(false, e && e.message ? e.message : "failed")
      }
    }
    function answered(from, data) {
      var call = pendingRpc.get(data.id)
      if (!call || call.to !== from) return
      pendingRpc.delete(data.id)
      clearTimeout(call.timer)
      if (data.ok === true) call.resolve(data.v === undefined ? null : data.v)
      else call.reject(failure(typeof data.e === "string" ? data.e.slice(0, 200) : "failed", "failed"))
    }
    function failure(message, code) {
      var e = new Error(message)
      e.code = code
      return e
    }
    function rpc(name, args, options) {
      if (typeof name !== "string" || !TYPE.test(name)) return Promise.reject(failure("bad rpc name", "bad_name"))
      if (!live) return Promise.reject(failure("not in a match", "not_joined"))
      if (isHost() || !net) {
        var handler = rpcHandlers.get(name)
        if (!isHost()) return Promise.reject(failure("no transport", "no_transport"))
        if (!handler) return Promise.reject(failure("unknown rpc", "failed"))
        return new Promise(function (resolve, reject) {
          try {
            Promise.resolve(handler(args === undefined ? null : args, me)).then(resolve, function (e) {
              reject(failure(e && e.message ? e.message : "failed", "failed"))
            })
          } catch (e) {
            reject(failure(e && e.message ? e.message : "failed", "failed"))
          }
        })
      }
      if (pendingRpc.size >= LIMITS.maxPending) return Promise.reject(failure("too many calls waiting", "busy"))
      return new Promise(function (resolve, reject) {
        var id = ++rpcId
        var call = { to: hostId, resolve: resolve, reject: reject, name: name, args: args, timer: null, retry: !!(options && options.retry) }
        call.timer = later(function () {
          pendingRpc.delete(id)
          reject(failure("no answer", "timeout"))
        }, (options && options.timeoutMs) || timing.rpcMs)
        pendingRpc.set(id, call)
        if (!transmit({ k: "rq", to: [hostId], id: id, n: name, a: args === undefined ? null : args }, false)) {
          pendingRpc.delete(id)
          clearTimeout(call.timer)
          reject(failure("not sent", "not_sent"))
        }
      })
    }
    /** After a host change: calls waiting on the old host fail, or go to the new one if the caller said they may be repeated. */
    function retargetRpc() {
      pendingRpc.forEach(function (call, id) {
        if (call.to === hostId) return
        if (call.retry && hostId && !isHost()) {
          call.to = hostId
          transmit({ k: "rq", to: [hostId], id: id, n: call.name, a: call.args === undefined ? null : call.args }, false)
        } else {
          pendingRpc.delete(id)
          clearTimeout(call.timer)
          call.reject(failure("the host changed", "host_changed"))
        }
      })
    }

    function ping(id) {
      if (!active()) return Promise.resolve(live ? 0 : null)
      var target = id || (isHost() ? candidates(me.id)[0] : hostId)
      if (!target) return Promise.resolve(0)
      if (target === me.id) return Promise.resolve(0)
      return new Promise(function (resolve) {
        var n = ++pingId
        var timer = later(function () {
          pings.delete(n)
          resolve(null)
        }, timing.pingMs)
        pings.set(n, { to: target, t0: Date.now(), resolve: resolve, timer: timer })
        if (!transmit({ k: "pi", to: [target], n: n, t0: Date.now() }, true)) {
          pings.delete(n)
          clearTimeout(timer)
          resolve(null)
        }
      })
    }
    function gotPong(from, data) {
      var p = pings.get(data.n)
      if (!p || p.to !== from) return
      pings.delete(data.n)
      clearTimeout(p.timer)
      var t1 = Date.now()
      var rtt = Math.max(0, t1 - p.t0)
      // The host's clock is the match's clock: its answer, plus half the trip, is "now" there.
      if (from === hostId && !isHost() && typeof data.tn === "number" && isFinite(data.tn)) {
        samples.push({ rtt: rtt, offset: data.tn + rtt / 2 - t1 })
        if (samples.length > 8) samples.shift()
        var best = samples.reduce(function (a, b) {
          return b.rtt < a.rtt ? b : a
        })
        offset = best.offset
      }
      p.resolve(rtt)
    }
    function syncClock(n) {
      clearTimeout(syncTimer)
      if (!active() || !live) return
      if (!isHost()) ping()
      syncTimer = later(function () {
        syncClock(n + 1)
      }, n < 4 ? 150 : timing.syncMs)
    }

    // ---- Connection: down, up, resume ------------------------------------------------------------------------------------------------

    function connection(c) {
      if (!live) return
      if (!c.up) {
        connected = false
        if (session) session.connected = false
        emit("conn", { connected: false, resumed: false })
        if (c.final) finish({ reason: "disconnected", by: null })
        return
      }
      var resumed = everConnected
      connected = true
      everConnected = true
      if (session) session.connected = true
      if (resumed && net) {
        // Back after a drop: the state we hold may be behind, and our own writes may not have reached anyone.
        gotSnap = false
        markAllMine()
        requestSnapshot(0)
        flushOutbox()
        schedule()
        samples = []
        syncClock(0)
      }
      emit("conn", { connected: true, resumed: resumed })
    }

    // ---- Start, join, end ------------------------------------------------------------------------------------------------------------

    function reset() {
      humans = new Map()
      order = []
      players = []
      bots = []
      settings = {}
      lobbyHost = null
      standIn = null
      hostId = null
      epoch = 0
      demoted = {}
      connected = false
      everConnected = false
      seq = 0
      inbound = {}
      lastSeen = {}
      outbox = []
      gotSnap = false
      lastAnswer = {}
      pendingRpc = new Map()
      pings = new Map()
      samples = []
      migration = null
      iid = randomId()
      matchKnown = false
      tokens = LIMITS.burst
      tokenAt = Date.now()
      winStart = Date.now()
      winCount = 0
      stats = { sent: 0, received: 0, dropped: 0, refused: 0 }
      offs = []
    }

    function soloSession(info, options) {
      var player = (info && info.player) || { id: "local", name: "You", handle: "you", avatar: null }
      me = norm(player)
      me.isMe = true
      me.isHost = true
      humans.set(me.id, { p: me, present: true, away: false, timer: null })
      order = [me.id]
      hostId = me.id
      settings = options && options.settings && typeof options.settings === "object" ? JSON.parse(JSON.stringify(options.settings)) : {}
      modeId = info && info.mode ? info.mode.id : (options && options.mode) || null
      modeInfo = info && info.mode ? info.mode : null
      matchId = "solo-" + randomId()
      rebuild()
    }

    function buildSession() {
      session = {
        matchId: matchId,
        me: me,
        host: hostPlayer(),
        isHost: isHost(),
        players: players,
        bots: bots,
        settings: settings,
        mode: modeId,
        modeInfo: modeInfo,
        connected: solo || connected,
        epoch: epoch,
        solo: solo,
      }
      Object.keys(api).forEach(function (k) {
        session[k] = api[k]
      })
      return session
    }

    function finish(info) {
      if (!live) return
      var was = open
      live = false
      clearTimeout(flushTimer)
      clearTimeout(askTimer)
      clearTimeout(syncTimer)
      humans.forEach(function (e) {
        clearTimeout(e.timer)
      })
      pendingRpc.forEach(function (call) {
        clearTimeout(call.timer)
        call.reject(failure("the match ended", "ended"))
      })
      pendingRpc.clear()
      pings.forEach(function (p) {
        clearTimeout(p.timer)
        p.resolve(null)
      })
      pings.clear()
      if (migration) migration.done()
      offs.splice(0).forEach(function (off) {
        try {
          off()
        } catch (e) {}
      })
      var info2 = { reason: info.reason, by: info.by || null }
      if (was) listeners.end.forEach(function (h) {
        safe(h, info2)
      })
      open = false
      joining = null
      snapWaiters.splice(0).forEach(function (f) {
        f()
      })
    }

    function go(lobby, options) {
      // The hub's go signal: the host started the match. Already started (a reload, a late join): at once.
      return new Promise(function (resolve) {
        if (options.go === false || !lobby || lobby.state === "started" || lobby.phase === "started") {
          return resolve({ matchId: lobby && lobby.matchId })
        }
        var off = ptp.lobby.onMatchStart(function (m) {
          off()
          resolve(m || {})
        }, { hold: !!options.hold })
        offs.push(off)
      })
    }

    /** Waits (a little) for the room: welcomed, and everyone the hub says has the game open to have shown up. */
    function settle() {
      return new Promise(function (resolve) {
        var end = Date.now() + timing.settleMs
        var check = function () {
          var lobby = ptp.getLobby && ptp.getLobby()
          var want = ((lobby && lobby.members) || []).filter(function (m) {
            return m && m.online && m.bot !== true && me && m.id !== me.id
          })
          var ok = connected && want.every(function (m) {
            return present(String(m.id))
          })
          if (ok || Date.now() >= end || !live) return resolve()
          later(check, 25)
        }
        check()
      })
    }

    function join(options) {
      if (joining) return joining
      options = options || {}
      timing = {}
      Object.keys(TIMING).forEach(function (k) {
        timing[k] = options.timing && typeof options.timing[k] === "number" ? options.timing[k] : TIMING[k]
      })
      reset()
      early = []
      if (options.reconnect && ptp.room.tune) ptp.room.tune(options.reconnect)
      solo = false
      live = true
      open = false
      var external = options.transport === "external"
      joining = ptp.session().then(function (info) {
        if (!live) throw failure("left before the match started", "ended")
        if (!info || !info.lobby) {
          net = false
          solo = true
          soloSession(info, options)
          open = true
          early = null
          return buildSession()
        }
        var lobby = info.lobby
        net = !external
        me = norm(info.player)
        me.isMe = true
        humans.set(me.id, { p: me, present: true, away: false, timer: null })
        modeInfo = info.mode || null
        matchId = lobby.matchId || lobby.id
        matchKnown = !!lobby.matchId
        lobbyChanged(lobby)
        markAllMine()
        hostId = me.id
        // The room: who is here, who left, what they sent, and whether the line to the hub holds.
        offs.push(ptp.room.onJoin(came), ptp.room.onLeave(went), ptp.room.onMessage(receive), ptp.room.onConnection(connection), ptp.lobby.onChange(lobbyChanged))
        if (ptp.lobby.onKicked) offs.push(ptp.lobby.onKicked(function () {
          finish({ reason: "kicked", by: null })
        }))
        if (typeof window !== "undefined" && window.addEventListener) {
          var bye = function () {
            if (live && net && connected) transmit({ k: "by" }, true)
          }
          window.addEventListener("pagehide", bye)
          offs.push(function () {
            window.removeEventListener("pagehide", bye)
          })
        }
        return go(lobby, options).then(function (m) {
          if (!live) throw failure("left before the match started", "ended")
          if (m && typeof m.matchId === "string" && m.matchId) {
            matchId = m.matchId
            matchKnown = true
          }
          if (ptp.getLobby()) lobbyChanged(ptp.getLobby())
          return settle()
        }).then(function () {
          if (!live) throw failure("left before the match started", "ended")
          // The hub's lobby host is the host if they are here; whoever got here first may have been standing in.
          rebuild()
          electInitial()
          if (!net || options.snapshot === false || isHost() || !candidates(me.id).length) return
          return new Promise(function (resolve) {
            var t = later(resolve, timing.snapshotWaitMs)
            snapWaiters.push(function () {
              clearTimeout(t)
              resolve()
            })
            requestSnapshot(0)
          })
        }).then(function () {
          if (!live) throw failure("left before the match started", "ended")
          open = true
          buildSession()
          rebuild()
          schedule()
          // The game registers its listeners right after the await: hand over what came meanwhile on the next turn.
          later(function () {
            var held = early || []
            early = null
            held.forEach(function (e) {
              fireSet(typeHandlers.get(e[0]), e[1], e[2])
            })
          }, 0)
          if (net) syncClock(0)
          return session
        })
      })
      return joining
    }

    function leave() {
      if (live && net && connected) transmit({ k: "by" }, true)
      finish({ reason: "left", by: me })
    }
    function end(reason) {
      if (!live || !isHost()) return false
      if (net && connected) transmit({ k: "en", r: typeof reason === "string" ? reason.slice(0, 64) : "ended" }, true)
      finish({ reason: typeof reason === "string" ? reason.slice(0, 64) : "ended", by: me })
      return true
    }

    var api = {
      /** Events fire after join() has resolved. Each returns an unsubscribe. */
      onPlayerJoin: function (h) {
        return listen(listeners.join, h)
      },
      onPlayerLeave: function (h) {
        return listen(listeners.leave, h)
      },
      onPlayerAway: function (h) {
        return listen(listeners.away, h)
      },
      onPlayerBack: function (h) {
        return listen(listeners.back, h)
      },
      onHostChange: function (h) {
        return listen(listeners.host, h)
      },
      onBotsChange: function (h) {
        return listen(listeners.bots, h)
      },
      onSettings: function (h) {
        return listen(listeners.settings, h)
      },
      onEnd: function (h) {
        return listen(listeners.end, h)
      },
      onConnection: function (h) {
        return listen(listeners.conn, h)
      },
      send: send,
      on: function (type, handler) {
        return mapListen(typeHandlers, type, handler)
      },
      state: state,
      onState: function (key, handler) {
        var off = mapListen(watchers, key, handler)
        if (store.has(key)) {
          var entry = store.get(key)
          later(function () {
            var set = watchers.get(key)
            var e = humans.get(entry.w)
            if (set && set.has(handler)) safe(handler, entry.v, { from: e ? e.p : null, counter: entry.c })
          }, 0)
        }
        return off
      },
      /** Host only: answers calls other players make with rpc(name, args). The handler gets (args, fromPlayer) and may return a promise. */
      handle: function (name, handler) {
        if (typeof name !== "string" || !TYPE.test(name) || typeof handler !== "function") return function () {}
        rpcHandlers.set(name, handler)
        return function () {
          if (rpcHandlers.get(name) === handler) rpcHandlers.delete(name)
        }
      },
      rpc: rpc,
      ping: ping,
      now: now,
      stats: function () {
        return { sent: stats.sent, received: stats.received, dropped: stats.dropped, refused: stats.refused, queued: outbox.length, keys: store.size, offset: offset }
      },
      leave: leave,
      end: end,
    }

    var mp = { join: join, limits: LIMITS }
    Object.keys(api).forEach(function (k) {
      mp[k] = api[k]
    })
    Object.defineProperty(mp, "session", {
      get: function () {
        return open ? session : null
      },
      enumerable: true,
    })
    return mp
  }
  // #endregion

  globalThis.PushToPlay.net = makeNet(globalThis.PushToPlay.room)
  globalThis.PushToPlay.mp = makeMp(globalThis.PushToPlay)
  // ptp.settings: the engine is packages/sdk/src/settings.js, placed here by composeSdk() (a copy of this file without it has no ptp.settings).
  /*
 * ptp.settings: the player's settings for this game, chosen in the hub's one Game settings sheet.
 *
 * This text is not a script of its own. composeSdk() (apps/server/src/publish/bridge.ts) places it inside sdk.js at the
 * settings marker (the line PTP_SETTINGS between two at-signs), so it runs inside the SDK's closure and is given what it needs by sdk.js:
 *   env = { launch, load(), session(), request(method, path, body), framed, hubOrigin, injected, cfg }
 * The contract (ids, types, ranges) is packages/shared/src/settings.ts; the clean-up below is a plain-JS copy of cleanSettingValue
 * there, and packages/sdk/test/settings.test.mjs checks the two agree. Outside the hub every call is safe and does nothing.
 *
 *   ptp.settings.get(id?)            the value (or every value) now; undefined for a setting the game does not declare
 *   ptp.settings.defs()              what the game declares, as the manifest says (after the standard parts are filled in)
 *   ptp.settings.onChange(fn)        fn(values, changedIds) when the player changes something in the hub, even while playing
 *   ptp.settings.set(id, value)      the game changes one (it is saved by the hub and shown in the sheet); resolves true when saved
 *   ptp.settings.ready()             resolves once the values are known (they already are after `await ptp.session()`)
 *   volumeFor("music"|"sfx"|"master") 0 to 1 with mute and master volume applied; pixelRatioCap(); motionReduced(); sensitivity(); vibrate()
 */
function makeSettings(env) {
  var SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/
  var BANNED = { constructor: 1, prototype: 1, proto: 1, hasownproperty: 1, tostring: 1, valueof: 1 }
  function isId(v) {
    return typeof v === "string" && SLUG.test(v) && !BANNED[v.toLowerCase()]
  }
  var defs = []
  var byId = {}
  var values = {}
  var filled = false
  var hubLevel = false
  var handlers = new Set()
  var starting = null
  var CHANGE_MS = 250

  function own(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k)
  }

  // Plain-JS copy of cleanSettingValue (packages/shared/src/settings.ts): the same answer for the same input.
  function clean(def, raw) {
    if (def.type === "toggle") return typeof raw === "boolean" ? raw : undefined
    if (def.type === "choice") {
      if (typeof raw !== "string" || !def.choices) return undefined
      for (var i = 0; i < def.choices.length; i++) if (def.choices[i].id === raw) return raw
      return undefined
    }
    if (typeof raw !== "number" || !isFinite(raw)) return undefined
    var min = typeof def.min === "number" ? def.min : 0
    var max = typeof def.max === "number" ? def.max : 100
    var step = typeof def.step === "number" && def.step > 0 ? def.step : 1
    var snapped = min + Math.round((Math.min(max, Math.max(min, raw)) - min) / step) * step
    return Math.min(max, Math.max(min, Math.round(snapped * 1e6) / 1e6))
  }

  function usable(list) {
    var out = []
    if (!Array.isArray(list)) return out
    list.forEach(function (d) {
      if (d && typeof d === "object" && isId(d.id) && (d.type === "toggle" || d.type === "choice" || d.type === "range") && out.length < 24) out.push(d)
    })
    return out
  }

  /** Only declared ids with values that fit. */
  function cleaned(raw) {
    var out = {}
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out
    defs.forEach(function (d) {
      if (!own(raw, d.id)) return
      var v = clean(d, raw[d.id])
      if (v !== undefined) out[d.id] = v
    })
    return out
  }

  function fill(list, given, level) {
    defs = usable(list)
    byId = {}
    defs.forEach(function (d) {
      byId[d.id] = d
    })
    var next = {}
    defs.forEach(function (d) {
      next[d.id] = d.default
    })
    var mine = cleaned(given)
    Object.keys(mine).forEach(function (k) {
      next[k] = mine[k]
    })
    values = next
    hubLevel = level === true
    filled = true
    apply()
  }

  /** What the session already told us (it carries the player's values), so `get` works at once after `await ptp.session()`. */
  function sync() {
    if (filled) return
    var s = env.session()
    if (s && Array.isArray(s.settingDefs)) fill(s.settingDefs, s.settings, false)
  }

  function ready() {
    if (!starting) {
      starting = env
        .load()
        .then(function () {
          sync()
          if (filled || !env.launch) return
          // A game with no mode has no session: ask for the settings directly.
          return env
            .request("GET", "settings")
            .then(function (res) {
              return res.ok ? res.json() : null
            })
            .then(function (body) {
              if (body && Array.isArray(body.defs)) fill(body.defs, body.values, body.hubLevel === true)
            })
        })
        .catch(function () {})
        .then(function () {
          filled = true
          return api
        })
    }
    return starting
  }

  function notify(changed) {
    if (!changed.length) return
    var snapshot = copy()
    handlers.forEach(function (fn) {
      try {
        fn(snapshot, changed.slice())
      } catch (e) {
        setTimeout(function () {
          throw e
        })
      }
    })
  }

  function copy() {
    var out = {}
    Object.keys(values).forEach(function (k) {
      out[k] = values[k]
    })
    return out
  }

  /** Takes values said by the hub (or applied by the game): returns the ids that changed. */
  function take(raw) {
    var next = cleaned(raw)
    var changed = []
    Object.keys(next).forEach(function (k) {
      if (values[k] !== next[k]) {
        values[k] = next[k]
        changed.push(k)
      }
    })
    if (changed.length) apply()
    return changed
  }

  // The hub's page says when the player changes something while the game runs: { ptp: "lobby-event", event: "settings", values }.
  // Same rules as the lobby events: only from the hub's page, only its origin, only plain values, in a small message.
  function plain(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false
    var keys = Object.keys(v)
    if (keys.length > 32) return false
    var used = 0
    for (var i = 0; i < keys.length; i++) {
      var x = v[keys[i]]
      used += keys[i].length + 8
      if (!isId(keys[i])) return false
      if (typeof x === "string") used += x.length
      else if (typeof x === "number") {
        if (!isFinite(x)) return false
      } else if (typeof x !== "boolean") return false
      if (typeof x === "string" && x.length > 32) return false
    }
    return used <= 4096
  }

  if (env.framed && typeof window !== "undefined" && window.addEventListener)
    window.addEventListener("message", function (e) {
      if (e.source !== window.parent || e.origin !== env.hubOrigin) return
      var d = e.data
      if (!d || d.ptp !== "lobby-event" || d.event !== "settings" || !plain(d.values)) return
      ready().then(function () {
        notify(take(d.values))
      })
    })

  var pending = null
  var timer = null
  var waiters = []
  function flush() {
    timer = null
    var body = pending
    var done = waiters
    pending = null
    waiters = []
    var finish = function (ok) {
      done.forEach(function (resolve) {
        resolve(ok)
      })
    }
    if (!env.launch || !body) return finish(false)
    env
      .load()
      .then(function () {
        return env.request("PUT", "settings", { values: body })
      })
      .then(
        function (res) {
          finish(!!res.ok)
        },
        function () {
          finish(false)
        },
      )
  }

  // #region What the page does with the values itself
  // Reduced motion: a class on <html> for the game's own CSS, and (for a game with no manifest) the animations switched off. The game's
  // matchMedia is never touched: ptp.settings.motionReduced() is the answer to ask.
  function motionNow() {
    var v = own(values, "reducedMotion") ? values.reducedMotion : "system"
    if (v === "on") return true
    if (v === "off") return false
    try {
      return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    } catch (e) {
      return false
    }
  }
  var styled = false
  function applyMotion() {
    if (!own(byId, "reducedMotion")) return
    var html = typeof document !== "undefined" && document.documentElement
    if (!html) return
    var reduced = motionNow()
    try {
      html.classList.toggle("ptp-reduced-motion", reduced)
      html.setAttribute("data-ptp-motion", reduced ? "reduce" : "full")
      if (hubLevel && !styled && document.head) {
        styled = true
        var style = document.createElement("style")
        style.textContent = "html.ptp-reduced-motion *,html.ptp-reduced-motion *::before,html.ptp-reduced-motion *::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}"
        document.head.appendChild(style)
      }
    } catch (e) {}
  }

  // Sound for a game that declares nothing: the script wraps the page's audio output so mute and master volume work in it. Installed
  // only when the hub says so (data-hs, bridge.hubSettings), and only for a game with no pushtoplay.json. Every step is guarded: a page
  // whose audio does something unusual keeps its sound exactly as it was.
  var audio = null
  function audioLevel() {
    var master = typeof values.master === "number" ? values.master : 100
    return values.muted === true ? 0 : Math.max(0, Math.min(1, master / 100))
  }
  function installAudio() {
    var level = 1
    var gains = []
    var media = []
    var wrapped = typeof WeakMap === "function" ? new WeakMap() : null
    try {
      var proto = (globalThis.BaseAudioContext && globalThis.BaseAudioContext.prototype) || (globalThis.AudioContext && globalThis.AudioContext.prototype)
      var desc = proto && Object.getOwnPropertyDescriptor(proto, "destination")
      if (desc && desc.get && desc.configurable && wrapped) {
        Object.defineProperty(proto, "destination", {
          configurable: true,
          enumerable: desc.enumerable,
          get: function () {
            var real = desc.get.call(this)
            try {
              if (globalThis.OfflineAudioContext && this instanceof globalThis.OfflineAudioContext) return real
              var node = wrapped.get(this)
              if (!node) {
                node = this.createGain()
                node.gain.value = level
                node.connect(real)
                wrapped.set(this, node)
                if (gains.length < 32) gains.push(node)
              }
              return node
            } catch (e) {
              return real
            }
          },
        })
      }
    } catch (e) {}
    function quiet(el) {
      try {
        if (level === 0) {
          if (!el.__ptpq) {
            el.__ptpq = { was: el.muted }
            media.push(el)
          }
          el.muted = true
        } else if (el.__ptpq) {
          el.muted = el.__ptpq.was
          delete el.__ptpq
        }
      } catch (e) {}
    }
    try {
      var play = globalThis.HTMLMediaElement && globalThis.HTMLMediaElement.prototype.play
      if (play)
        globalThis.HTMLMediaElement.prototype.play = function () {
          quiet(this)
          return play.apply(this, arguments)
        }
    } catch (e) {}
    return {
      set: function (next) {
        level = next
        gains.forEach(function (g) {
          try {
            g.gain.value = next
          } catch (e) {}
        })
        try {
          var list = typeof document !== "undefined" ? document.querySelectorAll("audio,video") : []
          for (var i = 0; i < list.length; i++) quiet(list[i])
          media.forEach(quiet)
        } catch (e) {}
      },
    }
  }
  if (env.injected && env.cfg && env.cfg.hs === true) audio = installAudio()

  function apply() {
    applyMotion()
    if (audio && hubLevel) audio.set(audioLevel())
  }
  // #endregion

  var api = {
    get: function (id) {
      sync()
      ready()
      if (id === undefined) return copy()
      return typeof id === "string" && own(values, id) ? values[id] : undefined
    },
    defs: function () {
      sync()
      ready()
      return JSON.parse(JSON.stringify(defs))
    },
    onChange: function (handler) {
      if (typeof handler !== "function") return function () {}
      handlers.add(handler)
      ready()
      return function () {
        handlers.delete(handler)
      }
    },
    set: function (id, value) {
      return ready().then(function () {
        var def = typeof id === "string" && own(byId, id) ? byId[id] : null
        if (!def) return false
        var v = clean(def, value)
        if (v === undefined) return false
        var changed = values[id] !== v
        values[id] = v
        if (changed) {
          apply()
          notify([id])
        }
        if (!pending) pending = {}
        pending[id] = v
        return new Promise(function (resolve) {
          waiters.push(resolve)
          if (!timer) timer = setTimeout(flush, CHANGE_MS)
        })
      })
    },
    ready: ready,
    /** 0 to 1: the player's volume for "music", "sfx" or "master", with mute and master volume applied. A game that does not declare music or effects volume gets master only. */
    volumeFor: function (kind) {
      sync()
      var master = typeof values.master === "number" ? values.master : 100
      if (values.muted === true) return 0
      var part = (kind === "music" || kind === "sfx") && typeof values[kind] === "number" ? values[kind] : 100
      return Math.max(0, Math.min(1, (master / 100) * (part / 100)))
    },
    /** The most a canvas should multiply its size by: use Math.min(devicePixelRatio, ptp.settings.pixelRatioCap()). The one place graphics tiers become a resolution. */
    pixelRatioCap: function () {
      sync()
      var tier = own(values, "graphics") ? values.graphics : "auto"
      if (tier === "low") return 1
      if (tier === "medium") return 1.5
      if (tier === "high") return 2
      try {
        return window.matchMedia && window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2
      } catch (e) {
        return 2
      }
    },
    /** Whether motion should be reduced: the player's choice, or the device's when they have not made one. */
    motionReduced: function () {
      sync()
      return motionNow()
    },
    /** A multiplier for look speed: 1 is the game's own default (the player's 50 to 200 percent). */
    sensitivity: function () {
      sync()
      return typeof values.sensitivity === "number" ? values.sensitivity / 100 : 1
    },
    /** navigator.vibrate, unless the player turned vibration off or the device cannot. Returns whether it vibrated. */
    vibrate: function (pattern) {
      sync()
      try {
        if (values.haptics === false || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return false
        return navigator.vibrate(pattern) === true
      } catch (e) {
        return false
      }
    },
  }
  return api
}

  if (typeof makeSettings === "function") globalThis.PushToPlay.settings = makeSettings({ launch: launch, load: load, session: function () { return session }, request: request, framed: framed, hubOrigin: hubOrigin, injected: injected, cfg: cfgIn })
  // The short name used in the docs.
  // A copy the hub added gives way to the game's own, so ptp and PushToPlay stay the same object.
  if (!globalThis.ptp || globalThis.ptp.injected === true) globalThis.ptp = globalThis.PushToPlay
})()
