"use strict";
/*
 * Tiny Bridge Daily — game logic + page wiring.
 *
 * The pure logic (everything above the "PAGE WIRING" marker) has no
 * browser dependencies, so Node can import it for tests. The page
 * wiring at the bottom only runs when a real document exists.
 */

/* ------------------------------------------------------------------ */
/* Plank cost table: cost rises with strength. One fixed table.        */
/* ------------------------------------------------------------------ */
var COST_TABLE = {
  1: 2, 2: 3, 3: 5, 4: 6, 5: 8, 6: 9,
  7: 11, 8: 13, 9: 14, 10: 16, 11: 17, 12: 19
};
var MIN_STRENGTH = 1;
var MAX_STRENGTH = 12;

function costOf(strength) {
  return COST_TABLE[strength];
}

/* ------------------------------------------------------------------ */
/* Small seeded random number generator (mulberry32) + string hash.    */
/* ------------------------------------------------------------------ */
function hashSeed(text) {
  var h = 2166136261 >>> 0;
  for (var i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seedInt) {
  var a = seedInt >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) { // inclusive both ends
  return min + Math.floor(rng() * (max - min + 1));
}

/* ------------------------------------------------------------------ */
/* Bridge generation, in the plan's exact order:                       */
/*   (a) pick each bay's load                                          */
/*   (b) build the stored solution (one plank per bay, strength >=     */
/*       that bay's load)                                              */
/*   (c) set the coin budget to the stored solution's total cost       */
/*   (d) build the tray: stored solution planks + up to 3 decoys       */
/* Then the stored solution is replayed through the test-run checker;  */
/* a bridge that fails is regenerated with a new seed, never shown.    */
/* ------------------------------------------------------------------ */
function generateBridge(seedInt, bayCountWanted) {
  var attempt = 0;
  while (true) {
    var rng = makeRng((seedInt + attempt * 1013904223) >>> 0);

    // (a) bay count and loads
    var bayCount = bayCountWanted || randInt(rng, 3, 7);
    var loads = [];
    var i;
    for (i = 0; i < bayCount; i++) loads.push(randInt(rng, 2, 10));

    // (b) stored solution planks: strength equal to or just above the load
    var planks = {};       // id -> {id, strength, cost}
    var solution = [];     // plank id per bay
    var nextId = 0;
    function addPlank(strength) {
      var id = "p" + nextId++;
      planks[id] = { id: id, strength: strength, cost: costOf(strength) };
      return id;
    }
    for (i = 0; i < bayCount; i++) {
      var bump = [0, 0, 1, 2][randInt(rng, 0, 3)];
      var s = Math.min(MAX_STRENGTH, loads[i] + bump);
      solution.push(addPlank(s));
    }

    // (c) budget = stored solution's total cost
    var budget = 0;
    solution.forEach(function (id) { budget += planks[id].cost; });

    // (d) tray = solution planks + up to 3 decoys (weaker, or
    //     stronger-but-costlier), then shuffled deterministically
    var tray = solution.slice();
    var decoyCount = randInt(rng, 1, 3);
    for (i = 0; i < decoyCount; i++) {
      var kind = rng() < 0.5 ? "weak" : "strong";
      var dStrength;
      if (kind === "weak") {
        dStrength = randInt(rng, MIN_STRENGTH, 5);
      } else {
        dStrength = randInt(rng, 8, MAX_STRENGTH);
      }
      tray.push(addPlank(dStrength));
    }
    // Fisher-Yates shuffle with the same seeded rng
    for (i = tray.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = tray[i]; tray[i] = tray[j]; tray[j] = tmp;
    }

    var bridge = {
      bayCount: bayCount,
      loads: loads,
      planks: planks,
      solution: solution,
      budget: budget,
      tray: tray
    };

    // Proof: replay the stored solution; it must cross within budget.
    var proof = newSession(bridge);
    solution.forEach(function (id, bay) { placePlank(proof, id, bay); });
    var proofResult = runTest(proof);
    if (proofResult.outcome === "win" && proofResult.totalCost === budget) {
      return bridge;
    }
    attempt++;
    if (attempt > 100) throw new Error("Could not generate a proven bridge");
  }
}

/* The daily bridge: same bridge for a given Coordinated Universal
 * Time (UTC) date string "YYYY-MM-DD", for every player worldwide. */
function bridgeForDate(dateStr) {
  return generateBridge(hashSeed("tiny-bridge-daily:" + dateStr), null);
}

/* A practice bridge of a fixed size (3, 5, or 7 bays). */
function practiceBridge(bayCount, seedInt) {
  return generateBridge(seedInt >>> 0, bayCount);
}

function todayUtcDateStr(now) {
  var d = now || new Date();
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
}

/* ------------------------------------------------------------------ */
/* A play session: which plank sits in which bay.                      */
/* ------------------------------------------------------------------ */
function newSession(bridge) {
  return {
    bridge: bridge,
    placed: bridge.loads.map(function () { return null; }), // plank id per bay
    hintsUsed: 0,
    status: "playing", // "playing" | "won"
    result: null
  };
}

function plankInBay(session, plankId) {
  return session.placed.indexOf(plankId);
}

function placePlank(session, plankId, bayIndex) {
  if (session.status === "won") return { ok: false, reason: "finished" };
  if (!session.bridge.planks[plankId]) return { ok: false, reason: "unknown-plank" };
  if (bayIndex < 0 || bayIndex >= session.bridge.bayCount) return { ok: false, reason: "unknown-bay" };
  if (session.placed[bayIndex] !== null) return { ok: false, reason: "bay-filled" };
  if (plankInBay(session, plankId) !== -1) return { ok: false, reason: "plank-placed" };
  session.placed[bayIndex] = plankId;
  return { ok: true };
}

function returnPlank(session, bayIndex) {
  if (session.status === "won") return { ok: false, reason: "finished" };
  if (bayIndex < 0 || bayIndex >= session.bridge.bayCount) return { ok: false, reason: "unknown-bay" };
  if (session.placed[bayIndex] === null) return { ok: false, reason: "bay-empty" };
  session.placed[bayIndex] = null;
  return { ok: true };
}

function totalCost(session) {
  var sum = 0;
  session.placed.forEach(function (id) {
    if (id !== null) sum += session.bridge.planks[id].cost;
  });
  return sum;
}

function allFilled(session) {
  return session.placed.every(function (id) { return id !== null; });
}

/* ------------------------------------------------------------------ */
/* The test run. The car rolls bay by bay. A bay holds if its plank's  */
/* strength is equal to or above the bay's load. A weak bay stops the  */
/* car safely before it. Holding but over budget is not a win.         */
/* ------------------------------------------------------------------ */
function runTest(session) {
  var bridge = session.bridge;
  if (!allFilled(session)) {
    return { outcome: "not-ready", message: "Fill every bay before you tap Test." };
  }
  for (var bay = 0; bay < bridge.bayCount; bay++) {
    var plank = bridge.planks[session.placed[bay]];
    var load = bridge.loads[bay];
    if (plank.strength < load) {
      var weakResult = {
        outcome: "weak",
        weakBay: bay,
        message: "Bay " + (bay + 1) + " is too weak: it needs strength " + load +
          " or more, but the plank there has strength " + plank.strength +
          ". The car stopped safely before Bay " + (bay + 1) + "."
      };
      session.result = weakResult;
      return weakResult;
    }
  }
  var cost = totalCost(session);
  if (cost > bridge.budget) {
    var over = cost - bridge.budget;
    var overResult = {
      outcome: "over",
      totalCost: cost,
      overBy: over,
      message: "Every plank held, but the bridge costs " + cost + " coins — that is " +
        over + (over === 1 ? " coin" : " coins") + " over the budget of " +
        bridge.budget + " coins."
    };
    session.result = overResult;
    return overResult;
  }
  var winResult = {
    outcome: "win",
    totalCost: cost,
    message: "Your bridge held! The little car crossed for " + cost +
      " coins, within the budget of " + bridge.budget + " coins."
  };
  session.result = winResult;
  session.status = "won";
  return winResult;
}

/* ------------------------------------------------------------------ */
/* Free hints: 2 per day, never sold. A hint names one bay whose       */
/* placed plank is too weak, and the smallest strength that bay       */
/* needs (its load). An empty bay is "not yet placed", not wrong.      */
/* If no placed plank is too weak, the hint is not spent.              */
/* ------------------------------------------------------------------ */
var MAX_HINTS = 2;

function getHint(session) {
  if (session.hintsUsed >= MAX_HINTS) {
    return { ok: false, spent: false, reason: "no-hints-left", message: "No hints left today." };
  }
  var bridge = session.bridge;
  for (var bay = 0; bay < bridge.bayCount; bay++) {
    var id = session.placed[bay];
    if (id === null) continue; // empty counts as not yet placed, not wrong
    if (bridge.planks[id].strength < bridge.loads[bay]) {
      session.hintsUsed++;
      return {
        ok: true,
        spent: true,
        bay: bay,
        message: "Bay " + (bay + 1) + " needs strength " + bridge.loads[bay] + " or more.",
        hintsLeft: MAX_HINTS - session.hintsUsed
      };
    }
  }
  return {
    ok: true,
    spent: false,
    message: "No placed plank is too weak right now.",
    hintsLeft: MAX_HINTS - session.hintsUsed
  };
}

/* ------------------------------------------------------------------ */
/* Share card: offered only after a win. Carries the total cost, the   */
/* budget, and the share text. Never contains the stored solution.     */
/* ------------------------------------------------------------------ */
var SHARE_TEXT_PATTERN = "My tiny bridge held! The little car crossed in Tiny Bridge Daily for {cost} coins.";

function shareCardData(session) {
  if (session.status !== "won" || !session.result || session.result.outcome !== "win") {
    return null;
  }
  return {
    title: "Tiny Bridge Daily",
    totalCost: session.result.totalCost,
    budget: session.bridge.budget,
    shareText: SHARE_TEXT_PATTERN.replace("{cost}", session.result.totalCost)
  };
}

/* ------------------------------------------------------------------ */
/* Progress, saved on the device only. Crossed days and practice-only  */
/* days are kept apart — honest history only.                          */
/* ------------------------------------------------------------------ */
function emptyProgress() {
  return { crossed: {}, practice: {} };
}

function recordWin(progress, dateStr, info) {
  if (info && info.practice) {
    progress.practice[dateStr] = true;
  } else {
    progress.crossed[dateStr] = { cost: info.cost, budget: info.budget };
  }
  return progress;
}

function serializeProgress(progress) {
  return JSON.stringify(progress);
}

function parseProgress(text) {
  if (!text) return emptyProgress();
  try {
    var p = JSON.parse(text);
    if (!p || typeof p !== "object") return emptyProgress();
    if (!p.crossed || typeof p.crossed !== "object") p.crossed = {};
    if (!p.practice || typeof p.practice !== "object") p.practice = {};
    return p;
  } catch (e) {
    return emptyProgress();
  }
}

var api = {
  COST_TABLE: COST_TABLE,
  MIN_STRENGTH: MIN_STRENGTH,
  MAX_STRENGTH: MAX_STRENGTH,
  MAX_HINTS: MAX_HINTS,
  SHARE_TEXT_PATTERN: SHARE_TEXT_PATTERN,
  costOf: costOf,
  hashSeed: hashSeed,
  makeRng: makeRng,
  generateBridge: generateBridge,
  bridgeForDate: bridgeForDate,
  practiceBridge: practiceBridge,
  todayUtcDateStr: todayUtcDateStr,
  newSession: newSession,
  placePlank: placePlank,
  returnPlank: returnPlank,
  totalCost: totalCost,
  allFilled: allFilled,
  runTest: runTest,
  getHint: getHint,
  shareCardData: shareCardData,
  emptyProgress: emptyProgress,
  recordWin: recordWin,
  serializeProgress: serializeProgress,
  parseProgress: parseProgress
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = api;
}
if (typeof globalThis !== "undefined") {
  globalThis.TinyBridge = api;
}

/* ================================================================== */
/* PAGE WIRING — runs only in a real browser page.                     */
/* ================================================================== */
if (typeof document !== "undefined" && document.getElementById("home-screen")) {
  (function () {
    var STORAGE_KEY = "tiny-bridge-daily-progress-v1";
    var progress = api.parseProgress(null);
    try {
      progress = api.parseProgress(window.localStorage.getItem(STORAGE_KEY));
    } catch (e) { /* storage unavailable: play without saving */ }

    function saveProgress() {
      try {
        window.localStorage.setItem(STORAGE_KEY, api.serializeProgress(progress));
      } catch (e) { /* ignore */ }
    }

    var screens = ["home-screen", "bridge-screen", "month-screen", "help-screen"];
    function show(id) {
      screens.forEach(function (s) {
        document.getElementById(s).style.display = (s === id) ? "block" : "none";
      });
    }

    var session = null;
    var sessionMeta = null; // {dateStr, practice}
    var selectedPlankId = null;

    var els = {
      costLine: document.getElementById("cost-line"),
      bays: document.getElementById("bays"),
      tray: document.getElementById("tray"),
      carTrack: document.getElementById("car-track"),
      car: document.getElementById("car"),
      testBtn: document.getElementById("test-btn"),
      hintBtn: document.getElementById("hint-btn"),
      resultLine: document.getElementById("result-line"),
      bridgeTitle: document.getElementById("bridge-title"),
      shareCard: document.getElementById("share-card"),
      monthGrid: document.getElementById("month-grid"),
      monthTitle: document.getElementById("month-title")
    };

    function startGame(bridge, meta) {
      session = api.newSession(bridge);
      sessionMeta = meta;
      selectedPlankId = null;
      els.bridgeTitle.textContent = meta.practice
        ? "Practice bridge — " + bridge.bayCount + " bays"
        : "Today's bridge — " + meta.dateStr;
      els.resultLine.textContent = "";
      els.shareCard.style.display = "none";
      els.car.style.left = "0%";
      show("bridge-screen");
      render();
    }

    function render() {
      var bridge = session.bridge;
      els.costLine.textContent = "Cost so far: " + api.totalCost(session) +
        " coins · Budget: " + bridge.budget + " coins";

      // Bays
      els.bays.innerHTML = "";
      bridge.loads.forEach(function (load, bay) {
        var div = document.createElement("button");
        div.className = "bay";
        var placedId = session.placed[bay];
        if (placedId !== null) {
          var p = bridge.planks[placedId];
          div.innerHTML = "Bay " + (bay + 1) + "<br>needs " + load +
            "<br><strong>Plank: strength " + p.strength + " · " + p.cost + " coins</strong>" +
            "<br><small>Tap to return it</small>";
          div.addEventListener("click", function () {
            api.returnPlank(session, bay);
            selectedPlankId = null;
            render();
          });
        } else {
          div.innerHTML = "Bay " + (bay + 1) + "<br>needs " + load + "<br><em>empty</em>";
          div.addEventListener("click", function () {
            if (selectedPlankId !== null) {
              api.placePlank(session, selectedPlankId, bay);
              selectedPlankId = null;
              render();
            }
          });
        }
        els.bays.appendChild(div);
      });

      // Tray (planks not currently placed)
      els.tray.innerHTML = "";
      bridge.tray.forEach(function (id) {
        if (session.placed.indexOf(id) !== -1) return;
        var p = bridge.planks[id];
        var btn = document.createElement("button");
        btn.className = "plank" + (selectedPlankId === id ? " selected" : "");
        btn.textContent = "Strength " + p.strength + " · " + p.cost + " coins";
        btn.addEventListener("click", function () {
          selectedPlankId = (selectedPlankId === id) ? null : id;
          render();
        });
        els.tray.appendChild(btn);
      });

      els.testBtn.disabled = !api.allFilled(session) || session.status === "won";
      els.hintBtn.textContent = "Hint (" + (api.MAX_HINTS - session.hintsUsed) + " left)";
      els.hintBtn.disabled = session.status === "won";
    }

    function moveCarTo(fraction, done) {
      var steps = 20;
      var start = parseFloat(els.car.style.left) || 0;
      var target = fraction * 92; // percent across the track
      var i = 0;
      var timer = setInterval(function () {
        i++;
        els.car.style.left = (start + (target - start) * (i / steps)) + "%";
        if (i >= steps) { clearInterval(timer); if (done) done(); }
      }, 30);
    }

    els.testBtn.addEventListener("click", function () {
      var result = api.runTest(session);
      render();
      if (result.outcome === "weak") {
        var frac = result.weakBay / session.bridge.bayCount;
        moveCarTo(frac, function () {
          els.resultLine.textContent = result.message;
        });
      } else {
        moveCarTo(1, function () {
          els.resultLine.textContent = result.message;
          if (result.outcome === "win") {
            api.recordWin(progress, sessionMeta.dateStr, {
              cost: result.totalCost,
              budget: session.bridge.budget,
              practice: sessionMeta.practice
            });
            saveProgress();
            var card = api.shareCardData(session);
            if (card) {
              document.getElementById("share-text").textContent = card.shareText;
              document.getElementById("share-numbers").textContent =
                "Crossed for " + card.totalCost + " coins · Budget " + card.budget + " coins";
              els.shareCard.style.display = "block";
            }
          }
          render();
        });
      }
    });

    els.hintBtn.addEventListener("click", function () {
      var hint = api.getHint(session);
      els.resultLine.textContent = hint.message;
      render();
    });

    document.getElementById("play-today-btn").addEventListener("click", function () {
      var dateStr = api.todayUtcDateStr();
      startGame(api.bridgeForDate(dateStr), { dateStr: dateStr, practice: false });
    });

    [3, 5, 7].forEach(function (size) {
      document.getElementById("practice-" + size).addEventListener("click", function () {
        var dateStr = api.todayUtcDateStr();
        var seed = (Date.now() % 2147483647) >>> 0;
        startGame(api.practiceBridge(size, seed), { dateStr: dateStr, practice: true });
      });
    });

    document.getElementById("share-btn").addEventListener("click", function () {
      var card = api.shareCardData(session);
      if (!card) return;
      var text = card.shareText;
      if (navigator.share) {
        navigator.share({ title: card.title, text: text }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function () {
          els.resultLine.textContent = "Share text copied.";
        });
      }
    });

    function renderMonth() {
      var now = new Date();
      var year = now.getUTCFullYear();
      var month = now.getUTCMonth();
      var names = ["January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December"];
      els.monthTitle.textContent = names[month] + " " + year;
      var daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      function pad(n) { return (n < 10 ? "0" : "") + n; }
      els.monthGrid.innerHTML = "";
      for (var day = 1; day <= daysInMonth; day++) {
        var ds = year + "-" + pad(month + 1) + "-" + pad(day);
        var cell = document.createElement("div");
        cell.className = "month-day";
        var mark = "";
        if (progress.crossed[ds]) { mark = " ✓ crossed"; cell.classList.add("crossed"); }
        else if (progress.practice[ds]) { mark = " · practice"; cell.classList.add("practice"); }
        cell.textContent = day + mark;
        els.monthGrid.appendChild(cell);
      }
    }

    document.getElementById("month-btn").addEventListener("click", function () {
      renderMonth();
      show("month-screen");
    });
    document.getElementById("help-btn").addEventListener("click", function () { show("help-screen"); });
    document.getElementById("bridge-home-btn").addEventListener("click", function () { show("home-screen"); });
    document.getElementById("month-home-btn").addEventListener("click", function () { show("home-screen"); });
    document.getElementById("help-home-btn").addEventListener("click", function () { show("home-screen"); });
    document.getElementById("tomorrow-btn").addEventListener("click", function () { show("home-screen"); });

    show("home-screen");
  })();
}
