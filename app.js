import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDocs,
  collection,
  query,
  orderBy,
  onSnapshot,
  runTransaction
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

console.info("[CHESS.none] app.js v6 attivo — layout 3 colonne + cassetto dati");

const firebaseConfig = {
  apiKey: "AIzaSyC7yjNgHWQumIMPxxPIzojGsMTH0eYnbZI",
  authDomain: "chessnone-c13b7.firebaseapp.com",
  projectId: "chessnone-c13b7",
  storageBucket: "chessnone-c13b7.firebasestorage.app",
  messagingSenderId: "260179311442",
  appId: "1:260179311442:web:3fa253f53ad2cac27b188b"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const liveGameRef = doc(db, "rooms", "live");
const finishedGamesCol = collection(db, "finished_games");

const game = new Chess();

// Tempo iniziale per giocatore (10 minuti)
const INITIAL_CLOCK_MS = 10 * 60 * 1000;
const LOW_TIME_MS = 60 * 1000;
const TENTHS_THRESHOLD_MS = 20 * 1000;

// DOM
const appEl = document.getElementById("app");
const boardStageEl = document.getElementById("boardStage");
const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const syncStatusEl = document.getElementById("syncStatus");
const totalTimeEl = document.getElementById("totalTime");
const lastMoveTimeEl = document.getElementById("lastMoveTime");
const moveListEl = document.getElementById("moveList");

const dataDrawerEl = document.getElementById("dataDrawer");
const drawerBackdropEl = document.getElementById("drawerBackdrop");
const btnToggleData = document.getElementById("btnToggleData");
const btnCloseData = document.getElementById("btnCloseData");

const clockWhiteEl = document.getElementById("clockWhite");
const clockBlackEl = document.getElementById("clockBlack");
const clockWhiteLabelEl = document.getElementById("clockWhiteLabel");
const clockBlackLabelEl = document.getElementById("clockBlackLabel");
const clockWhiteTimeEl = document.getElementById("clockWhiteTime");
const clockBlackTimeEl = document.getElementById("clockBlackTime");

const btnReset = document.getElementById("btnReset");
const btnDraw = document.getElementById("btnDraw");
const btnResign = document.getElementById("btnResign");
const btnExportCsv = document.getElementById("btnExportCsv");
const btnExportJson = document.getElementById("btnExportJson");

const evalWhiteEl = document.getElementById("evalWhite");
const evalLabelEl = document.getElementById("evalLabel");

const promotionOverlayEl = document.getElementById("promotionOverlay");
const promotionChoicesEl = document.getElementById("promotionChoices");
const btnCancelPromotion = document.getElementById("btnCancelPromotion");

const btnPlayerMatteo = document.getElementById("btnPlayerMatteo");
const btnPlayerLorenzo = document.getElementById("btnPlayerLorenzo");
const btnColorWhite = document.getElementById("btnColorWhite");
const btnColorBlack = document.getElementById("btnColorBlack");

const metricEls = {
  balance: { val: document.getElementById("mBalance"), bar: document.getElementById("bBalance") },
  density: { val: document.getElementById("mDensity"), bar: document.getElementById("bDensity") },
  pace: { val: document.getElementById("mPace"), bar: document.getElementById("bPace") },
  volatility: { val: document.getElementById("mVolatility"), bar: document.getElementById("bVolatility") },
  mobility: { val: document.getElementById("mMobility"), bar: document.getElementById("bMobility") },
  accuracy: { val: document.getElementById("mAccuracy"), bar: document.getElementById("bAccuracy") }
};

// Pezzi SVG vettoriali (geometria identica B/N)
const PIECE_SHAPES = {
  p: `
    <path class="fill-main" d="M13.5 38 H31.5 V34.8 L28.5 31.8 C26.6 29.3 25.8 25.2 25.4 21.2 H19.6 C19.2 25.2 18.4 29.3 16.5 31.8 L13.5 34.8 Z"/>
    <path class="fill-main" d="M17.5 21.2 H27.5 C27.5 19.6 26.2 18.8 24.8 18.8 H20.2 C18.8 18.8 17.5 19.6 17.5 21.2 Z"/>
    <circle class="fill-main" cx="22.5" cy="13.5" r="4.8"/>
    <path class="detail-line" d="M16.5 34.5 H28.5"/>
  `,
  r: `
    <path class="fill-main" d="M12 38 H33 V34.5 L29.5 31 V20 L33 17 V10 H28.5 V13.8 H25 V10 H20 V13.8 H16.5 V10 H12 V17 L15.5 20 V31 L12 34.5 Z"/>
    <path class="detail-line" d="M14.5 17 H30.5 M16.5 20 H28.5 M16.5 31 H28.5 M14.5 34.5 H30.5"/>
  `,
  n: `
    <path class="fill-main" d="M13 38 H33 V34.5 H13 Z"/>
    <path class="fill-main" d="M15.5 34.5 C15.8 28.5 19.5 25.5 21.8 22.2 C19.2 22.8 16.2 24 13.8 23.2 C11.8 22.5 11.4 20.2 13 18.2 L18 12.2 L19.2 8.5 L22.8 11.2 C28.2 11.8 32 16.8 32.2 23.8 C32.4 28 31.2 31.8 30.5 34.5 Z"/>
    <circle class="detail-dot" cx="18.6" cy="15.8" r="1.2"/>
    <path class="detail-line" d="M24.2 14.5 C27.8 16.5 29.4 21 29.2 28.5"/>
  `,
  b: `
    <circle class="fill-main" cx="22.5" cy="8.2" r="2.2"/>
    <path class="fill-main" d="M22.5 10.8 C17.2 14.8 14.8 20.2 16.6 26.5 H28.4 C30.2 20.2 27.8 14.8 22.5 10.8 Z"/>
    <path class="fill-main" d="M15.5 26.5 H29.5 L28 31 L32 34.5 V38 H13 V34.5 L17 31 Z"/>
    <path class="detail-line" d="M20.2 17.2 L24.8 21.8 M17.2 31 H27.8 M15.5 34.5 H29.5"/>
  `,
  q: `
    <path class="fill-main" d="M13 38 H32 V34.5 L29.5 31 L35.2 16.2 L30.6 22.6 L29.2 12.8 L25.4 21.2 L22.5 11.2 L19.6 21.2 L15.8 12.8 L14.4 22.6 L9.8 16.2 L15.5 31 L13 34.5 Z"/>
    <circle class="fill-main" cx="9.6" cy="15.2" r="1.8"/>
    <circle class="fill-main" cx="15.7" cy="11.8" r="1.8"/>
    <circle class="fill-main" cx="22.5" cy="10.2" r="1.9"/>
    <circle class="fill-main" cx="29.3" cy="11.8" r="1.8"/>
    <circle class="fill-main" cx="35.4" cy="15.2" r="1.8"/>
    <path class="detail-line" d="M16.5 31 H28.5 M15 34.5 H30"/>
  `,
  k: `
    <path class="fill-main" d="M22.5 6 V13 M19.5 9.2 H25.5"/>
    <path class="fill-main" d="M15.2 31 C11.2 25.2 10.8 17.8 15.2 15.6 C18.4 14 21 16.4 22.5 19.2 C24 16.4 26.6 14 29.8 15.6 C34.2 17.8 33.8 25.2 29.8 31 Z"/>
    <path class="fill-main" d="M13 38 H32 V34.5 L29.8 31 H15.2 L13 34.5 Z"/>
    <path class="detail-line" d="M22.5 19.5 V30.5 M15.5 34.5 H29.5"/>
  `
};

const PROMOTION_LABELS = {
  q: "Regina",
  r: "Torre",
  b: "Alfiere",
  n: "Cavallo"
};

function createPieceSvg(color, type) {
  return `<svg class="piece-svg piece-${color}" viewBox="0 0 45 45" aria-hidden="true">${PIECE_SHAPES[type]}</svg>`;
}

// Stato applicazione
let myPlayer = localStorage.getItem("chessnone_player") || "Lorenzo";
let myColor = localStorage.getItem("chessnone_color") || "w";
let isDataDrawerOpen = false;

let currentGameId = generateGameId();
let selectedSquare = null;
let legalTargets = [];
let gameStartTime = null;
let lastMoveTimestamp = null;
let clocksMs = { w: INITIAL_CLOCK_MS, b: INITIAL_CLOCK_MS };
let turnStartedAt = null;
let timeoutHandlingGameId = null;
let timerInterval = null;
let recordedMoves = [];
let currentGameSaved = false;
let manualEnd = null;
let dragState = null;
let pendingPromotion = null;

function generateGameId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `game_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// ==========================================
// CASSETTO DATI (DESTRA)
// ==========================================
function setDataDrawerOpen(open) {
  isDataDrawerOpen = Boolean(open);
  appEl.classList.toggle("data-open", isDataDrawerOpen);
  btnToggleData.setAttribute("aria-expanded", String(isDataDrawerOpen));
  dataDrawerEl.setAttribute("aria-hidden", String(!isDataDrawerOpen));
  drawerBackdropEl.setAttribute("aria-hidden", String(!isDataDrawerOpen));
}

btnToggleData.addEventListener("click", () => {
  setDataDrawerOpen(!isDataDrawerOpen);
});

btnCloseData.addEventListener("click", () => {
  setDataDrawerOpen(false);
});

drawerBackdropEl.addEventListener("click", () => {
  setDataDrawerOpen(false);
});

// Normalizzazione 0.0000 -> 1.0000
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round4 = (v) => Number(clamp01(v).toFixed(4));

function computeNormalizedMetrics({
  evalCp = 0,
  prevEvalCp = 0,
  mate = null,
  moverColor = "bianco",
  durationSec = 0,
  piecesLeft = 32,
  legalMovesBefore = 20
}) {
  let balance = 0.5;
  if (mate !== null) {
    balance = mate > 0 ? 1 : 0;
  } else {
    balance = 1 / (1 + Math.exp(-evalCp / 400));
  }

  const density = (piecesLeft - 2) / 30;
  const pace = Math.log1p(Math.max(0, durationSec)) / Math.log1p(60);

  const clampCp = (c) => Math.max(-1200, Math.min(1200, c));
  const currC = clampCp(evalCp);
  const prevC = clampCp(prevEvalCp);
  const volatility = Math.abs(currC - prevC) / 400;

  const mobility = legalMovesBefore / 45;

  const loss = Math.max(
    0,
    moverColor === "bianco" ? (prevC - currC) : (currC - prevC)
  );
  const accuracy = Math.exp(-loss / 150);

  return {
    balance: round4(balance),
    density: round4(density),
    pace: round4(pace),
    volatility: round4(volatility),
    mobility: round4(mobility),
    accuracy: round4(accuracy),
    lossCp: Math.round(loss)
  };
}

function computeGameSummaryNorm(moves, piecesFinal) {
  const avg = (key) => {
    const vals = moves
      .map((m) => m.norm?.[key])
      .filter((v) => typeof v === "number" && !Number.isNaN(v));
    if (vals.length === 0) return 0;
    return round4(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  return {
    avg_balance: avg("balance"),
    avg_pace: avg("pace"),
    avg_volatility: avg("volatility"),
    avg_mobility: avg("mobility"),
    avg_accuracy: avg("accuracy"),
    final_density: round4((piecesFinal - 2) / 30),
    game_length: round4(moves.length / 100)
  };
}

function updateMetricsUI(norm) {
  if (!norm) {
    norm = { balance: 0.5, density: 1, pace: 0, volatility: 0, mobility: 0.44, accuracy: 1 };
  }
  for (const key of Object.keys(metricEls)) {
    const v = typeof norm[key] === "number" ? clamp01(norm[key]) : 0;
    metricEls[key].val.textContent = v.toFixed(2);
    metricEls[key].bar.style.width = `${(v * 100).toFixed(1)}%`;
  }
}

// ==========================================
// OROLOGI 10 MINUTI (BIANCO & NERO)
// ==========================================
function formatClock(ms) {
  const safeMs = Math.max(0, ms);
  if (safeMs === 0) return "00:00.0";

  if (safeMs < TENTHS_THRESHOLD_MS) {
    const sec = Math.floor(safeMs / 1000);
    const tenths = Math.floor((safeMs % 1000) / 100);
    return `00:${String(sec).padStart(2, "0")}.${tenths}`;
  }

  const totalSec = Math.ceil(safeMs / 1000);
  const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const sec = String(totalSec % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function getLiveClockMs(color, now = Date.now()) {
  const base = Math.max(0, Number(clocksMs[color] ?? INITIAL_CLOCK_MS));
  if (!isGameEnded() && turnStartedAt && game.turn() === color) {
    const elapsed = Math.max(0, now - turnStartedAt);
    return Math.max(0, base - elapsed);
  }
  return base;
}

function freezeActiveClock(now = Date.now()) {
  if (!turnStartedAt || isGameEnded()) return;
  const active = game.turn();
  clocksMs[active] = getLiveClockMs(active, now);
  turnStartedAt = null;
}

function renderClocks(now = Date.now()) {
  const wMs = getLiveClockMs("w", now);
  const bMs = getLiveClockMs("b", now);
  const running = Boolean(turnStartedAt) && !isGameEnded();
  const activeTurn = game.turn();

  const opponentPlayer = myPlayer === "Lorenzo" ? "Matteo" : "Lorenzo";
  clockWhiteLabelEl.textContent = myColor === "w" ? myPlayer : opponentPlayer;
  clockBlackLabelEl.textContent = myColor === "b" ? myPlayer : opponentPlayer;

  clockWhiteTimeEl.textContent = formatClock(wMs);
  clockBlackTimeEl.textContent = formatClock(bMs);

  clockWhiteEl.classList.toggle("is-active", running && activeTurn === "w");
  clockBlackEl.classList.toggle("is-active", running && activeTurn === "b");

  clockWhiteEl.classList.toggle("is-low", wMs > 0 && wMs <= LOW_TIME_MS);
  clockBlackEl.classList.toggle("is-low", bMs > 0 && bMs <= LOW_TIME_MS);

  clockWhiteEl.classList.toggle("is-flagged", wMs <= 0);
  clockBlackEl.classList.toggle("is-flagged", bMs <= 0);

  if (running) {
    const activeMs = activeTurn === "w" ? wMs : bMs;
    if (activeMs <= 0) {
      handleTimeout(activeTurn);
    }
  }
}

function hasSufficientMatingMaterial(color) {
  const board = game.board();
  let knights = 0;
  let lightBishops = 0;
  let darkBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== color) continue;

      if (p.type === "p" || p.type === "r" || p.type === "q") {
        return true;
      }
      if (p.type === "n") {
        knights++;
      } else if (p.type === "b") {
        if ((r + c) % 2 === 0) lightBishops++;
        else darkBishops++;
      }
    }
  }

  const totalBishops = lightBishops + darkBishops;
  const hasOppositeBishops = lightBishops > 0 && darkBishops > 0;

  if (hasOppositeBishops) return true;
  if (totalBishops >= 1 && knights >= 1) return true;
  if (knights >= 3) return true;

  return false;
}

async function handleTimeout(flaggedColor) {
  if (isGameEnded() || timeoutHandlingGameId === currentGameId) return;
  timeoutHandlingGameId = currentGameId;

  cleanupDrag();
  closePromotionPicker();
  clocksMs[flaggedColor] = 0;
  turnStartedAt = null;

  const opponentColor = flaggedColor === "w" ? "b" : "w";
  const opponentCanMate = hasSufficientMatingMaterial(opponentColor);

  if (opponentCanMate) {
    manualEnd = {
      esito: opponentColor === "w" ? "bianco" : "nero",
      motivo_fine: "tempo_scaduto"
    };
  } else {
    manualEnd = {
      esito: "patta",
      motivo_fine: "tempo_scaduto_materiale_insufficiente"
    };
  }

  stopTimerLoop();
  renderClocks();
  renderBoard();
  await archiveFinishedGame();
}

// Stockfish (Web Worker)
let stockfishWorker = null;
let evalQueue = Promise.resolve();

function initStockfish() {
  try {
    const workerCode = `importScripts('https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js');`;
    const blob = new Blob([workerCode], { type: "application/javascript" });
    stockfishWorker = new Worker(URL.createObjectURL(blob));
    stockfishWorker.postMessage("uci");
  } catch (err) {
    console.warn("Stockfish non inizializzato:", err);
  }
}

initStockfish();

function evaluatePosition(fen, depth = 11) {
  const temp = new Chess(fen);
  if (temp.in_checkmate()) {
    const whiteWon = temp.turn() === "b";
    return Promise.resolve({
      cp: whiteWon ? 10000 : -10000,
      mate: whiteWon ? 1 : -1,
      label: "#",
      raw: whiteWon ? "M0" : "-M0"
    });
  }
  if (temp.in_draw() || temp.in_stalemate()) {
    return Promise.resolve({ cp: 0, mate: null, label: "0.0", raw: "0" });
  }

  return new Promise((resolve) => {
    if (!stockfishWorker) {
      resolve({ cp: 0, mate: null, label: "0.0", raw: "0" });
      return;
    }

    const turn = fen.split(" ")[1];
    let latestScore = { cp: 0, mate: null };

    const handleMessage = (e) => {
      const line = typeof e.data === "string" ? e.data : "";

      if (line.includes("score cp ")) {
        const match = line.match(/score cp (-?\d+)/);
        if (match) {
          let val = parseInt(match[1], 10);
          if (turn === "b") val = -val;
          latestScore = { cp: val, mate: null };
        }
      } else if (line.includes("score mate ")) {
        const match = line.match(/score mate (-?\d+)/);
        if (match) {
          let val = parseInt(match[1], 10);
          if (turn === "b") val = -val;
          latestScore = { cp: val > 0 ? 10000 : -10000, mate: val };
        }
      }

      if (line.startsWith("bestmove")) {
        stockfishWorker.removeEventListener("message", handleMessage);

        let label = "0.0";
        let raw = String(latestScore.cp);

        if (latestScore.mate !== null) {
          label = latestScore.mate > 0 ? `M${latestScore.mate}` : `-M${Math.abs(latestScore.mate)}`;
          raw = label;
        } else {
          const pawns = latestScore.cp / 100;
          label = pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
        }

        resolve({ ...latestScore, label, raw });
      }
    };

    stockfishWorker.addEventListener("message", handleMessage);
    stockfishWorker.postMessage(`position fen ${fen}`);
    stockfishWorker.postMessage(`go depth ${depth}`);
  });
}

function updateEvalBar(evalObj) {
  if (!evalObj) return;

  let pct = 50;
  if (evalObj.mate !== null) {
    pct = evalObj.mate > 0 ? 100 : 0;
  } else {
    const sig = 1 / (1 + Math.exp(-evalObj.cp / 400));
    pct = 5 + sig * 90;
  }

  evalWhiteEl.style.width = `${pct}%`;
  evalLabelEl.textContent = evalObj.label;

  const whiteAdv = evalObj.mate !== null ? evalObj.mate > 0 : evalObj.cp >= 0;
  evalLabelEl.classList.toggle("is-white-adv", whiteAdv);
  evalLabelEl.classList.toggle("is-black-adv", !whiteAdv);
}

function classifyMoveQuality(lossCp) {
  if (lossCp <= 20) return "migliore";
  if (lossCp <= 80) return "buona";
  if (lossCp <= 180) return "media";
  return "sbagliata";
}

// Utility & UI
function isGameEnded() {
  return Boolean(manualEnd) || game.game_over();
}

function countRemainingPieces() {
  const board = game.board();
  let count = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]) count++;
    }
  }
  return count;
}

function formatTime(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const sec = String(totalSec % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function formatDateISO(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

function startTimerLoop() {
  if (timerInterval) clearInterval(timerInterval);
  if ((!gameStartTime && !turnStartedAt) || isGameEnded()) return;

  timerInterval = setInterval(() => {
    const now = Date.now();
    if (gameStartTime) {
      totalTimeEl.textContent = formatTime(now - gameStartTime);
    }
    renderClocks(now);
  }, 100);
}

function stopTimerLoop() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateSetupButtons() {
  btnPlayerMatteo.classList.toggle("active", myPlayer === "Matteo");
  btnPlayerLorenzo.classList.toggle("active", myPlayer === "Lorenzo");
  btnColorWhite.classList.toggle("active", myColor === "w");
  btnColorBlack.classList.toggle("active", myColor === "b");
  boardStageEl.classList.toggle("is-flipped", myColor === "b");
}

btnPlayerMatteo.addEventListener("click", () => {
  myPlayer = "Matteo";
  localStorage.setItem("chessnone_player", myPlayer);
  updateSetupButtons();
  renderClocks();
  updateStatus();
});

btnPlayerLorenzo.addEventListener("click", () => {
  myPlayer = "Lorenzo";
  localStorage.setItem("chessnone_player", myPlayer);
  updateSetupButtons();
  renderClocks();
  updateStatus();
});

btnColorWhite.addEventListener("click", () => {
  myColor = "w";
  localStorage.setItem("chessnone_color", myColor);
  selectedSquare = null;
  legalTargets = [];
  updateSetupButtons();
  renderClocks();
  renderBoard();
});

btnColorBlack.addEventListener("click", () => {
  myColor = "b";
  localStorage.setItem("chessnone_color", myColor);
  selectedSquare = null;
  legalTargets = [];
  updateSetupButtons();
  renderClocks();
  renderBoard();
});

function getLastMoveSquares() {
  const last = recordedMoves[recordedMoves.length - 1];
  if (last && last.from && last.to) {
    return { from: last.from, to: last.to };
  }
  const hist = game.history({ verbose: true });
  if (hist.length > 0) {
    const h = hist[hist.length - 1];
    return { from: h.from, to: h.to };
  }
  return null;
}

function findKingSquare(color) {
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === "k" && p.color === color) {
        return "abcdefgh"[c] + (8 - r);
      }
    }
  }
  return null;
}

function renderBoard() {
  boardEl.innerHTML = "";
  const board = game.board();
  const lastMove = getLastMoveSquares();
  const checkedKingSq = game.in_check() ? findKingSquare(game.turn()) : null;

  const rowOrder = myColor === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const colOrder = myColor === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  rowOrder.forEach((r, visualRow) => {
    colOrder.forEach((c, visualCol) => {
      const fileChar = "abcdefgh"[c];
      const rankChar = String(8 - r);
      const squareName = fileChar + rankChar;
      const isLight = (r + c) % 2 === 0;
      const piece = board[r][c];

      const sq = document.createElement("div");
      sq.className = `square ${isLight ? "light" : "dark"}`;
      sq.dataset.square = squareName;

      if (lastMove && (lastMove.from === squareName || lastMove.to === squareName)) {
        sq.classList.add("last-move");
      }
      if (selectedSquare === squareName) {
        sq.classList.add("selected");
      }
      if (checkedKingSq === squareName) {
        sq.classList.add("in-check");
      }
      if (legalTargets.includes(squareName)) {
        sq.classList.add("legal");
        if (piece) sq.classList.add("has-piece");
      }
      if (dragState && dragState.isDragging && dragState.from === squareName) {
        sq.classList.add("dragging-source");
      }

      if (visualCol === 0) {
        const rankEl = document.createElement("span");
        rankEl.className = "coord coord-rank";
        rankEl.textContent = rankChar;
        sq.appendChild(rankEl);
      }
      if (visualRow === 7) {
        const fileEl = document.createElement("span");
        fileEl.className = "coord coord-file";
        fileEl.textContent = fileChar;
        sq.appendChild(fileEl);
      }

      if (piece) {
        sq.insertAdjacentHTML("beforeend", createPieceSvg(piece.color, piece.type));
      }

      boardEl.appendChild(sq);
    });
  });

  updateStatus();
  updateActionButtons();
}

function updateActionButtons() {
  const canConclude = recordedMoves.length > 0 && !isGameEnded();
  btnDraw.disabled = !canConclude;
  btnResign.disabled = !canConclude;
}

// Selettore promozione manuale
function isLegalPromotionMove(fromSq, toSq) {
  const piece = game.get(fromSq);
  if (!piece || piece.type !== "p") return false;

  const targetRank = toSq[1];
  const isPromoRank =
    (piece.color === "w" && targetRank === "8") ||
    (piece.color === "b" && targetRank === "1");
  if (!isPromoRank) return false;

  const moves = game.moves({ square: fromSq, verbose: true });
  return moves.some((m) => m.to === toSq);
}

function openPromotionPicker(fromSq, toSq, color) {
  if (!promotionOverlayEl || !promotionChoicesEl) {
    console.error("[CHESS.none] Manca #promotionOverlay o #promotionChoices in index.html");
    alert("Aggiorna anche index.html: manca il contenitore del selettore di promozione.");
    return;
  }

  pendingPromotion = { from: fromSq, to: toSq, color, gameId: currentGameId };
  renderBoard();
  promotionChoicesEl.innerHTML = "";

  ["q", "r", "b", "n"].forEach((pieceType) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "promotion-btn";
    btn.title = PROMOTION_LABELS[pieceType];
    btn.setAttribute("aria-label", PROMOTION_LABELS[pieceType]);
    btn.innerHTML = createPieceSvg(color, pieceType);

    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const choice = pendingPromotion;
      closePromotionPicker();
      if (choice && choice.gameId === currentGameId) {
        executeMove(choice.from, choice.to, pieceType);
      }
    });

    promotionChoicesEl.appendChild(btn);
  });

  requestAnimationFrame(() => {
    if (pendingPromotion) {
      promotionOverlayEl.hidden = false;
    }
  });
}

function closePromotionPicker(clearSelection = false) {
  pendingPromotion = null;
  if (promotionOverlayEl) promotionOverlayEl.hidden = true;
  if (promotionChoicesEl) promotionChoicesEl.innerHTML = "";

  if (clearSelection) {
    selectedSquare = null;
    legalTargets = [];
    renderBoard();
  }
}

if (btnCancelPromotion) {
  btnCancelPromotion.addEventListener("click", () => closePromotionPicker(true));
}

if (promotionOverlayEl) {
  promotionOverlayEl.addEventListener("click", (e) => {
    if (e.target === promotionOverlayEl) {
      closePromotionPicker(true);
    }
  });
}

window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (pendingPromotion) {
    closePromotionPicker(true);
  } else if (isDataDrawerOpen) {
    setDataDrawerOpen(false);
  }
});

// Firebase sync & transazioni
async function saveStateToFirebase() {
  await setDoc(liveGameRef, {
    gameId: currentGameId,
    pgn: game.pgn(),
    fen: game.fen(),
    moves: recordedMoves,
    gameStartTime: gameStartTime,
    lastMoveTimestamp: lastMoveTimestamp,
    clocksMs: { w: clocksMs.w, b: clocksMs.b },
    turnStartedAt: turnStartedAt,
    savedAsFinished: currentGameSaved,
    manualEnd: manualEnd,
    updatedAt: Date.now()
  });
}

async function patchMoveEvaluationInFirebase(targetGameId, moveIndex, moveTimestamp, patch) {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(liveGameRef);
    if (!snap.exists()) return;

    const data = snap.data();
    if (data.gameId !== targetGameId) return;

    const moves = Array.isArray(data.moves) ? [...data.moves] : [];
    const targetMove = moves[moveIndex];
    if (!targetMove || targetMove.timestamp !== moveTimestamp) return;

    moves[moveIndex] = { ...targetMove, ...patch };
    tx.update(liveGameRef, { moves, updatedAt: Date.now() });
  });
}

async function archiveFinishedGame() {
  if (currentGameSaved || recordedMoves.length === 0 || !isGameEnded()) return;

  const gameDate = gameStartTime ? formatDateISO(gameStartTime) : formatDateISO(Date.now());
  const whiteMove = recordedMoves.find((m) => m.color === "bianco");
  const blackMove = recordedMoves.find((m) => m.color === "nero");

  let esito = "patta";
  let motivoFine = "patta";

  if (manualEnd) {
    esito = manualEnd.esito;
    motivoFine = manualEnd.motivo_fine;
  } else if (game.in_checkmate()) {
    esito = game.turn() === "w" ? "nero" : "bianco";
    motivoFine = "scacco_matto";
  } else if (game.in_stalemate()) {
    motivoFine = "stallo";
  } else if (game.in_threefold_repetition()) {
    motivoFine = "ripetizione";
  } else if (game.insufficient_material()) {
    motivoFine = "materiale_insufficiente";
  }

  const totalMoves = recordedMoves.length;
  const totalTimeSec = gameStartTime && lastMoveTimestamp
    ? Number(Math.max(0, (lastMoveTimestamp - gameStartTime) / 1000).toFixed(2))
    : 0;
  const avgMoveTimeSec = totalMoves > 0
    ? Number((totalTimeSec / totalMoves).toFixed(2))
    : 0;
  const piecesFinal = countRemainingPieces();
  const summaryNorm = computeGameSummaryNorm(recordedMoves, piecesFinal);

  const whiteClockFinalSec = Number((Math.max(0, clocksMs.w) / 1000).toFixed(2));
  const blackClockFinalSec = Number((Math.max(0, clocksMs.b) / 1000).toFixed(2));

  currentGameSaved = true;

  await setDoc(doc(finishedGamesCol, currentGameId), {
    gameId: currentGameId,
    data: gameDate,
    finishedAt: Date.now(),
    giocatore_bianco: whiteMove ? whiteMove.player || "" : "",
    giocatore_nero: blackMove ? blackMove.player || "" : "",
    esito,
    motivo_fine: motivoFine,
    numero_mosse_totali: totalMoves,
    tempo_totale_secondi: totalTimeSec,
    tempo_medio_mossa_sec: avgMoveTimeSec,
    tempo_residuo_bianco_sec: whiteClockFinalSec,
    tempo_residuo_nero_sec: blackClockFinalSec,
    pezzi_finali: piecesFinal,
    summary_norm: summaryNorm,
    pgn: game.pgn(),
    moves: recordedMoves
  });

  await saveStateToFirebase();
}

// Esecuzione mosse (nessun fallback automatico a Regina)
async function executeMove(fromSq, toSq, promotionPiece = null) {
  if (isGameEnded() || game.turn() !== myColor) return false;

  const now = Date.now();

  if (turnStartedAt && getLiveClockMs(myColor, now) <= 0) {
    await handleTimeout(myColor);
    return false;
  }

  const isPromo = isLegalPromotionMove(fromSq, toSq);
  if (isPromo && !promotionPiece) {
    openPromotionPicker(fromSq, toSq, myColor);
    return false;
  }

  const legalMovesBefore = game.moves().length;

  const moveOptions = { from: fromSq, to: toSq };
  if (isPromo) {
    moveOptions.promotion = promotionPiece;
  }

  const move = game.move(moveOptions);
  if (!move) return false;

  const moveIndex = recordedMoves.length;
  let moveDurationSec = 0;

  if (!gameStartTime) {
    gameStartTime = now;
  }

  // Blocca il timer del giocatore che ha appena mosso e scala il tempo usato
  if (moveIndex > 0 && turnStartedAt) {
    const elapsedMs = Math.max(0, now - turnStartedAt);
    moveDurationSec = elapsedMs / 1000;
    clocksMs[myColor] = Math.max(0, clocksMs[myColor] - elapsedMs);
  } else if (lastMoveTimestamp) {
    moveDurationSec = Math.max(0, (now - lastMoveTimestamp) / 1000);
  }

  // Avvia il timer dell'avversario (o fermalo se la partita è finita)
  turnStartedAt = game.game_over() ? null : now;
  lastMoveTimestamp = now;
  lastMoveTimeEl.textContent = `${moveDurationSec.toFixed(1)}s`;

  const moveColorLabel = move.color === "w" ? "bianco" : "nero";
  const newFen = game.fen();
  const piecesLeft = countRemainingPieces();
  const capturedGameId = currentGameId;
  const prevCp = moveIndex > 0 ? (recordedMoves[moveIndex - 1].eval_cp_num || 0) : 0;
  const clockRemainingSec = Number((clocksMs[myColor] / 1000).toFixed(2));

  const initialNorm = computeNormalizedMetrics({
    evalCp: prevCp,
    prevEvalCp: prevCp,
    mate: null,
    moverColor: moveColorLabel,
    durationSec: moveDurationSec,
    piecesLeft,
    legalMovesBefore
  });

  recordedMoves.push({
    n: moveIndex + 1,
    player: myPlayer,
    color: moveColorLabel,
    from: move.from,
    to: move.to,
    san: move.san,
    fen: newFen,
    durationSec: Number(moveDurationSec.toFixed(2)),
    clockRemainingSec,
    piecesLeft,
    legalMovesBefore,
    timestamp: now,
    eval_stockfish_cp: "",
    eval_cp_num: prevCp,
    loss_cp: 0,
    qualita_mossa: "",
    norm: {
      balance: initialNorm.balance,
      density: initialNorm.density,
      pace: initialNorm.pace,
      volatility: initialNorm.volatility,
      mobility: initialNorm.mobility,
      accuracy: initialNorm.accuracy
    }
  });

  selectedSquare = null;
  legalTargets = [];
  updateMetricsUI(recordedMoves[moveIndex].norm);
  renderClocks(now);
  renderBoard();
  renderMoves();

  if (game.game_over()) {
    stopTimerLoop();
  } else {
    startTimerLoop();
  }

  await saveStateToFirebase();

  evalQueue = evalQueue.then(async () => {
    if (capturedGameId !== currentGameId) return;

    const evalObj = await evaluatePosition(newFen, 11);
    if (capturedGameId !== currentGameId) return;

    updateEvalBar(evalObj);

    const prevMoveCp = moveIndex > 0 ? (recordedMoves[moveIndex - 1]?.eval_cp_num || 0) : 0;
    const finalNorm = computeNormalizedMetrics({
      evalCp: evalObj.cp,
      prevEvalCp: prevMoveCp,
      mate: evalObj.mate,
      moverColor: moveColorLabel,
      durationSec: moveDurationSec,
      piecesLeft,
      legalMovesBefore
    });

    const patch = {
      eval_stockfish_cp: evalObj.raw,
      eval_cp_num: evalObj.cp,
      loss_cp: finalNorm.lossCp,
      qualita_mossa: classifyMoveQuality(finalNorm.lossCp),
      norm: {
        balance: finalNorm.balance,
        density: finalNorm.density,
        pace: finalNorm.pace,
        volatility: finalNorm.volatility,
        mobility: finalNorm.mobility,
        accuracy: finalNorm.accuracy
      }
    };

    if (recordedMoves[moveIndex] && recordedMoves[moveIndex].timestamp === now) {
      recordedMoves[moveIndex] = { ...recordedMoves[moveIndex], ...patch };
      updateMetricsUI(patch.norm);
      renderMoves();
    }

    await patchMoveEvaluationInFirebase(capturedGameId, moveIndex, now, patch);

    if (game.game_over() && capturedGameId === currentGameId) {
      stopTimerLoop();
      await archiveFinishedGame();
    }
  });

  return true;
}

// Drag & Drop + Click (Pointer Events)
function clearDragOverHighlight() {
  boardEl.querySelectorAll(".square.drag-over").forEach((el) => {
    el.classList.remove("drag-over");
  });
}

function cleanupDrag() {
  if (dragState && dragState.ghostEl) {
    dragState.ghostEl.remove();
  }
  clearDragOverHighlight();
  dragState = null;
}

boardEl.addEventListener("pointerdown", (e) => {
  if (pendingPromotion) return;
  if (e.button !== 0 && e.pointerType === "mouse") return;
  if (isGameEnded() || game.turn() !== myColor) return;

  const sqEl = e.target.closest(".square");
  if (!sqEl) return;
  const squareName = sqEl.dataset.square;
  const piece = game.get(squareName);

  if (selectedSquare && legalTargets.includes(squareName) && (!piece || piece.color !== myColor)) {
    executeMove(selectedSquare, squareName);
    return;
  }

  if (piece && piece.color === myColor) {
    const rect = sqEl.getBoundingClientRect();
    dragState = {
      pointerId: e.pointerId,
      from: squareName,
      pieceColor: piece.color,
      pieceType: piece.type,
      startX: e.clientX,
      startY: e.clientY,
      size: rect.width,
      isDragging: false,
      ghostEl: null
    };
    return;
  }

  if (selectedSquare) {
    selectedSquare = null;
    legalTargets = [];
    renderBoard();
  }
});

window.addEventListener("pointermove", (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;

  const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);

  if (!dragState.isDragging && dist > 6) {
    dragState.isDragging = true;
    selectedSquare = dragState.from;
    legalTargets = game.moves({ square: dragState.from, verbose: true }).map((m) => m.to);
    renderBoard();

    const ghost = document.createElement("div");
    ghost.className = "drag-ghost";
    ghost.style.width = `${dragState.size}px`;
    ghost.style.height = `${dragState.size}px`;
    ghost.innerHTML = createPieceSvg(dragState.pieceColor, dragState.pieceType);
    document.body.appendChild(ghost);
    dragState.ghostEl = ghost;
  }

  if (dragState.isDragging && dragState.ghostEl) {
    dragState.ghostEl.style.left = `${e.clientX}px`;
    dragState.ghostEl.style.top = `${e.clientY}px`;

    clearDragOverHighlight();
    const hovered = document.elementFromPoint(e.clientX, e.clientY)?.closest(".square");
    if (hovered && legalTargets.includes(hovered.dataset.square)) {
      hovered.classList.add("drag-over");
    }
  }
});

window.addEventListener("pointerup", (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;

  const state = dragState;
  cleanupDrag();

  if (state.isDragging) {
    const dropSqEl = document.elementFromPoint(e.clientX, e.clientY)?.closest(".square");
    const dropSq = dropSqEl?.dataset.square;

    if (dropSq && legalTargets.includes(dropSq)) {
      executeMove(state.from, dropSq);
    } else {
      selectedSquare = null;
      legalTargets = [];
      renderBoard();
    }
  } else {
    if (selectedSquare === state.from) {
      selectedSquare = null;
      legalTargets = [];
    } else {
      selectedSquare = state.from;
      legalTargets = game.moves({ square: state.from, verbose: true }).map((m) => m.to);
    }
    renderBoard();
  }
});

window.addEventListener("pointercancel", () => {
  if (!dragState) return;
  cleanupDrag();
  renderBoard();
});

// Status & Log
function updateStatus() {
  if (manualEnd) {
    if (manualEnd.motivo_fine === "tempo_scaduto_materiale_insufficiente") {
      statusEl.textContent = "Tempo scaduto — Patta per materiale insufficiente";
    } else if (manualEnd.esito === "patta") {
      statusEl.textContent = "Patta accordata (salvata)";
    } else if (manualEnd.motivo_fine === "tempo_scaduto") {
      const winner = manualEnd.esito === "bianco" ? "Bianco" : "Nero";
      statusEl.textContent = `Tempo scaduto — Vince ${winner}`;
    } else {
      const winner = manualEnd.esito === "bianco" ? "Bianco" : "Nero";
      statusEl.textContent = `Abbandono — Vince ${winner}`;
    }
    stopTimerLoop();
    return;
  }

  if (game.in_checkmate()) {
    const winner = game.turn() === "w" ? "Nero" : "Bianco";
    statusEl.textContent = `Scacco matto — Vince ${winner}`;
    stopTimerLoop();
  } else if (game.in_draw() || game.in_stalemate()) {
    statusEl.textContent = "Patta (salvata)";
    stopTimerLoop();
  } else {
    const turn = game.turn() === "w" ? "Bianco" : "Nero";
    const check = game.in_check() ? " (Scacco!)" : "";
    const whose = game.turn() === myColor ? `Tocca a te (${myPlayer})` : "Attendi avversario";
    statusEl.textContent = `Turno: ${turn}${check} · ${whose}`;
  }
}

function renderMoves() {
  moveListEl.innerHTML = recordedMoves
    .map((m) => {
      const evalTxt = m.eval_stockfish_cp !== "" ? ` | ${m.eval_stockfish_cp}` : "";
      const qualTxt = m.qualita_mossa ? ` (${m.qualita_mossa})` : "";
      return `<div>#${m.n} [${m.player || "?"}] ${m.san} — ${m.durationSec}s${evalTxt}${qualTxt}</div>`;
    })
    .join("");
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

// Controlli partita & Export
btnResign.addEventListener("click", async () => {
  if (recordedMoves.length === 0 || isGameEnded()) return;
  const ok = confirm("Vuoi abbandonare la partita? Verrà assegnata la vittoria all'avversario e salvata nel database.");
  if (!ok) return;

  closePromotionPicker();
  freezeActiveClock();
  manualEnd = {
    esito: myColor === "w" ? "nero" : "bianco",
    motivo_fine: "abbandono"
  };
  stopTimerLoop();
  renderClocks();
  renderBoard();
  await archiveFinishedGame();
});

btnDraw.addEventListener("click", async () => {
  if (recordedMoves.length === 0 || isGameEnded()) return;
  const ok = confirm("Confermi di chiudere la partita in patta accordata e salvarla nel database?");
  if (!ok) return;

  closePromotionPicker();
  freezeActiveClock();
  manualEnd = {
    esito: "patta",
    motivo_fine: "patta_accordata"
  };
  stopTimerLoop();
  renderClocks();
  renderBoard();
  await archiveFinishedGame();
});

btnReset.addEventListener("click", async () => {
  if (recordedMoves.length > 0 && !isGameEnded()) {
    const ok = confirm("C'è una partita in corso non salvata. Vuoi davvero azzerarla?");
    if (!ok) return;
  }

  closePromotionPicker();
  game.reset();
  stopTimerLoop();
  currentGameId = generateGameId();
  timeoutHandlingGameId = null;
  gameStartTime = null;
  lastMoveTimestamp = null;
  clocksMs = { w: INITIAL_CLOCK_MS, b: INITIAL_CLOCK_MS };
  turnStartedAt = null;
  recordedMoves = [];
  currentGameSaved = false;
  manualEnd = null;
  selectedSquare = null;
  legalTargets = [];
  totalTimeEl.textContent = "00:00";
  lastMoveTimeEl.textContent = "0.0s";
  moveListEl.innerHTML = "";
  updateEvalBar({ cp: 0, mate: null, label: "0.0" });
  updateMetricsUI(null);
  renderClocks();
  renderBoard();
  await saveStateToFirebase();
});

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

btnExportCsv.addEventListener("click", async () => {
  const q = query(finishedGamesCol, orderBy("finishedAt", "asc"));
  const snap = await getDocs(q);

  if (snap.empty) {
    alert("Nessuna partita completata ancora salvata nel database.");
    return;
  }

  const summaryHeader = [
    "data", "id_partita", "giocatore_bianco", "giocatore_nero", "esito", "motivo_fine",
    "numero_mosse_totali", "tempo_totale_secondi", "tempo_medio_mossa_sec",
    "tempo_residuo_bianco_sec", "tempo_residuo_nero_sec", "pezzi_finali",
    "mosse_migliori_b", "buone_b", "medie_b", "sbagliate_b",
    "mosse_migliori_n", "buone_n", "medie_n", "sbagliate_n",
    "norm_avg_balance", "norm_avg_pace", "norm_avg_volatility",
    "norm_avg_mobility", "norm_avg_accuracy", "norm_final_density", "norm_game_length"
  ].join(",");

  const movesHeader = [
    "data", "id_partita", "n_mossa", "giocatore", "colore", "notazione",
    "tempo_mossa_sec", "tempo_residuo_sec", "eval_stockfish_cp", "loss_cp", "qualita_mossa",
    "pezzi_rimasti", "scelte_legali",
    "norm_balance", "norm_density", "norm_pace", "norm_volatility", "norm_mobility", "norm_accuracy",
    "fen"
  ].join(",");

  const summaryRows = [];
  const movesRows = [];
  let index = 1;

  snap.forEach((docSnap) => {
    const g = docSnap.data();
    const gameId = String(index).padStart(2, "0");
    index++;

    const moves = g.moves || [];
    const sn = g.summary_norm || computeGameSummaryNorm(moves, g.pezzi_finali ?? 32);
    const countQuality = (color, label) =>
      moves.filter((m) => m.color === color && m.qualita_mossa === label).length;

    summaryRows.push([
      g.data || "", gameId, g.giocatore_bianco || "", g.giocatore_nero || "",
      g.esito || "", g.motivo_fine || "", g.numero_mosse_totali ?? moves.length,
      g.tempo_totale_secondi ?? "", g.tempo_medio_mossa_sec ?? "",
      g.tempo_residuo_bianco_sec ?? "", g.tempo_residuo_nero_sec ?? "", g.pezzi_finali ?? "",
      countQuality("bianco", "migliore"), countQuality("bianco", "buona"),
      countQuality("bianco", "media"), countQuality("bianco", "sbagliata"),
      countQuality("nero", "migliore"), countQuality("nero", "buona"),
      countQuality("nero", "media"), countQuality("nero", "sbagliata"),
      sn.avg_balance, sn.avg_pace, sn.avg_volatility,
      sn.avg_mobility, sn.avg_accuracy, sn.final_density, sn.game_length
    ].join(","));

    moves.forEach((m) => {
      const dateStr = m.timestamp ? formatDateISO(m.timestamp) : (g.data || "");
      const fenSafe = `"${(m.fen || "").replace(/"/g, '""')}"`;
      const n = m.norm || {};

      movesRows.push([
        dateStr, gameId, m.n, m.player || "", m.color, m.san,
        m.durationSec, m.clockRemainingSec ?? "", m.eval_stockfish_cp ?? "",
        m.loss_cp ?? "", m.qualita_mossa ?? "",
        m.piecesLeft ?? "", m.legalMovesBefore ?? "",
        n.balance ?? "", n.density ?? "", n.pace ?? "",
        n.volatility ?? "", n.mobility ?? "", n.accuracy ?? "",
        fenSafe
      ].join(","));
    });
  });

  const today = formatDateISO(Date.now());
  downloadTextFile(`partite_riepilogo_${today}.csv`, [summaryHeader, ...summaryRows].join("\n"), "text/csv;charset=utf-8;");
  setTimeout(() => {
    downloadTextFile(`mosse_dettaglio_${today}.csv`, [movesHeader, ...movesRows].join("\n"), "text/csv;charset=utf-8;");
  }, 300);
});

btnExportJson.addEventListener("click", async () => {
  const q = query(finishedGamesCol, orderBy("finishedAt", "asc"));
  const snap = await getDocs(q);

  if (snap.empty) {
    alert("Nessuna partita completata ancora salvata nel database.");
    return;
  }

  const games = [];
  let index = 1;

  snap.forEach((docSnap) => {
    const g = docSnap.data();
    const moves = g.moves || [];
    games.push({
      id: String(index++).padStart(2, "0"),
      gameId: g.gameId || docSnap.id,
      data: g.data || "",
      giocatore_bianco: g.giocatore_bianco || "",
      giocatore_nero: g.giocatore_nero || "",
      esito: g.esito || "",
      motivo_fine: g.motivo_fine || "",
      summary_raw: {
        numero_mosse_totali: g.numero_mosse_totali ?? moves.length,
        tempo_totale_secondi: g.tempo_totale_secondi ?? 0,
        tempo_medio_mossa_sec: g.tempo_medio_mossa_sec ?? 0,
        tempo_residuo_bianco_sec: g.tempo_residuo_bianco_sec ?? null,
        tempo_residuo_nero_sec: g.tempo_residuo_nero_sec ?? null,
        pezzi_finali: g.pezzi_finali ?? 0
      },
      summary_norm: g.summary_norm || computeGameSummaryNorm(moves, g.pezzi_finali ?? 32),
      moves: moves.map((m) => ({
        n: m.n,
        player: m.player || "",
        color: m.color,
        san: m.san,
        raw: {
          durationSec: m.durationSec,
          clockRemainingSec: m.clockRemainingSec ?? null,
          eval_cp: m.eval_cp_num ?? 0,
          eval_label: m.eval_stockfish_cp ?? "",
          loss_cp: m.loss_cp ?? 0,
          qualita_mossa: m.qualita_mossa ?? "",
          piecesLeft: m.piecesLeft ?? 32,
          legalMovesBefore: m.legalMovesBefore ?? 20,
          timestamp: m.timestamp ?? null
        },
        norm: m.norm || null
      }))
    });
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    timeControlSec: INITIAL_CLOCK_MS / 1000,
    range: "0..1",
    axes_reference: {
      balance: "Sigmoid su eval Stockfish (0 Nero, 0.5 Pari, 1 Bianco)",
      density: "(piecesLeft - 2) / 30",
      pace: "log1p(durationSec) / log1p(60)",
      volatility: "|currEval - prevEval| / 400",
      mobility: "legalMovesBefore / 45",
      accuracy: "exp(-lossCp / 150)"
    },
    totalGames: games.length,
    games
  };

  const today = formatDateISO(Date.now());
  downloadTextFile(`chess_none_dataset_${today}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8;");
});

// Listener real-time Firestore
onSnapshot(
  liveGameRef,
  (snapshot) => {
    syncStatusEl.textContent = "Online ●";
    syncStatusEl.classList.add("ok");

    if (!snapshot.exists()) {
      saveStateToFirebase();
      return;
    }

    const data = snapshot.data();
    if (data.gameId && data.gameId !== currentGameId) {
      timeoutHandlingGameId = null;
    }
    currentGameId = data.gameId || currentGameId;

    if (data.pgn) {
      const loaded = game.load_pgn(data.pgn);
      if (!loaded) game.load(data.fen || new Chess().fen());
    } else if (data.fen) {
      game.load(data.fen);
    } else {
      game.reset();
    }

    recordedMoves = data.moves || [];
    gameStartTime = data.gameStartTime || null;
    lastMoveTimestamp = data.lastMoveTimestamp || null;
    clocksMs = data.clocksMs
      ? {
          w: Number(data.clocksMs.w ?? INITIAL_CLOCK_MS),
          b: Number(data.clocksMs.b ?? INITIAL_CLOCK_MS)
        }
      : { w: INITIAL_CLOCK_MS, b: INITIAL_CLOCK_MS };
    turnStartedAt = data.turnStartedAt ?? null;
    currentGameSaved = Boolean(data.savedAsFinished);
    manualEnd = data.manualEnd || null;

    if (
      pendingPromotion &&
      (pendingPromotion.gameId !== currentGameId || isGameEnded() || game.turn() !== myColor)
    ) {
      closePromotionPicker();
    }

    if (recordedMoves.length > 0) {
      const last = recordedMoves[recordedMoves.length - 1];
      lastMoveTimeEl.textContent = `${last.durationSec.toFixed(1)}s`;
      updateMetricsUI(last.norm || null);

      if (last.eval_stockfish_cp !== "" && last.eval_stockfish_cp !== undefined) {
        const evalStr = String(last.eval_stockfish_cp);
        const isMate = evalStr.includes("M");
        const mateVal = isMate ? (evalStr.startsWith("-") ? -1 : 1) : null;
        const cpNum = Number(last.eval_cp_num || 0);
        const pawns = cpNum / 100;

        updateEvalBar({
          cp: cpNum,
          mate: mateVal,
          label: isMate
            ? (evalStr === "M0" || evalStr === "-M0" ? "#" : evalStr)
            : (pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1))
        });
      }
    } else {
      lastMoveTimeEl.textContent = "0.0s";
      updateEvalBar({ cp: 0, mate: null, label: "0.0" });
      updateMetricsUI(null);
    }

    if ((gameStartTime || turnStartedAt) && !isGameEnded()) {
      startTimerLoop();
    } else {
      stopTimerLoop();
      totalTimeEl.textContent = gameStartTime
        ? formatTime(Math.max(0, (lastMoveTimestamp || Date.now()) - gameStartTime))
        : "00:00";
    }

    renderClocks();
    renderMoves();
    renderBoard();
  },
  (error) => {
    syncStatusEl.textContent = "Errore DB: " + error.code;
    syncStatusEl.classList.remove("ok");
  }
);

updateSetupButtons();
updateMetricsUI(null);
renderClocks();
renderBoard();