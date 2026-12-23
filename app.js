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

console.info("[CHESS.none] app.js v8 attivo — pezzi catturati & vantaggio materiale sulle righe timer");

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

// Valori pezzi per materiale e rilevazione sacrifici
const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const INITIAL_PIECE_COUNTS = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const CAPTURED_DISPLAY_ORDER = ["q", "r", "b", "n", "p"];

// Scala qualità mosse (8 livelli)
const QUALITY_LEVELS = [
  "Geniale",
  "Grande mossa",
  "Migliore",
  "Buona",
  "Mossa mancata",
  "Imprecisione",
  "Errore",
  "Errore grave"
];

const QUALITY_META = {
  "Geniale": { symbol: "!!", css: "q-brilliant" },
  "Grande mossa": { symbol: "!", css: "q-great" },
  "Migliore": { symbol: "★", css: "q-best" },
  "Buona": { symbol: "", css: "" },
  "Mossa mancata": { symbol: "×", css: "q-miss" },
  "Imprecisione": { symbol: "?!", css: "q-inaccuracy" },
  "Errore": { symbol: "?", css: "q-mistake" },
  "Errore grave": { symbol: "??", css: "q-blunder" }
};

// Compatibilità con eventuali partite salvate prima di v7
function normalizeQualityLabel(raw) {
  if (!raw) return "";
  const map = {
    migliore: "Migliore",
    buona: "Buona",
    media: "Imprecisione",
    sbagliata: "Errore"
  };
  return map[raw] || raw;
}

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
const capturedByWhiteEl = document.getElementById("capturedByWhite");
const capturedByBlackEl = document.getElementById("capturedByBlack");

const btnReset = document.getElementById("btnReset");
const btnDraw = document.getElementById("btnDraw");
const btnResign = document.getElementById("btnResign");
const btnExportCsv = document.getElementById("btnExportCsv");
const btnExportJson = document.getElementById("btnExportJson");
const btnExportLegend = document.getElementById("btnExportLegend");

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

// Cache locale delle valutazioni MultiPV (per evitare di rianalizzare la stessa posizione)
const positionAnalysisCache = new Map();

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

btnToggleData.addEventListener("click", () => setDataDrawerOpen(!isDataDrawerOpen));
btnCloseData.addEventListener("click", () => setDataDrawerOpen(false));
drawerBackdropEl.addEventListener("click", () => setDataDrawerOpen(false));

// ==========================================
// NORMALIZZAZIONE 0–1 (4 METRICHE PULITE)
// ==========================================
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round4 = (v) => Number(clamp01(v).toFixed(4));

function evalToWhiteWinProb(cp = 0, mate = null) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? 1 : 0;
  }
  return 1 / (1 + Math.exp(-cp / 400));
}

function evalToMoverWinProb(evalObj, moverIsWhite) {
  if (!evalObj) return 0.5;
  const whiteWp = evalToWhiteWinProb(evalObj.cp ?? 0, evalObj.mate ?? null);
  return moverIsWhite ? whiteWp : 1 - whiteWp;
}

function computeNormalizedMetrics({
  evalCp = 0,
  prevEvalCp = 0,
  mate = null,
  moverColor = "bianco",
  durationSec = 0,
  piecesLeft = 32,
  wpLoss = null
}) {
  const balance = evalToWhiteWinProb(evalCp, mate);
  const density = (piecesLeft - 2) / 30;
  const pace = Math.log1p(Math.max(0, durationSec)) / Math.log1p(60);

  const clampCp = (c) => Math.max(-1200, Math.min(1200, c));
  const currC = clampCp(evalCp);
  const prevC = clampCp(prevEvalCp);
  const lossCp = Math.max(0, moverColor === "bianco" ? (prevC - currC) : (currC - prevC));

  const effectiveWpLoss = typeof wpLoss === "number"
    ? Math.max(0, wpLoss)
    : Math.max(0, evalToMoverWinProb({ cp: prevC, mate: null }, moverColor === "bianco") -
        evalToMoverWinProb({ cp: currC, mate }, moverColor === "bianco"));

  // Accuratezza della singola mossa basata sul calo di probabilità di vittoria
  const accuracy = Math.exp(-4.35 * effectiveWpLoss);

  return {
    balance: round4(balance),
    density: round4(density),
    pace: round4(pace),
    accuracy: round4(accuracy),
    lossCp: Math.round(lossCp),
    wpLoss: round4(effectiveWpLoss)
  };
}

function computeGameSummaryNorm(moves, piecesFinal) {
  const avgFiltered = (list, key) => {
    const vals = list
      .map((m) => m.norm?.[key])
      .filter((v) => typeof v === "number" && !Number.isNaN(v));
    if (vals.length === 0) return 0;
    return round4(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  const whiteMoves = moves.filter((m) => m.color === "bianco");
  const blackMoves = moves.filter((m) => m.color === "nero");

  return {
    avg_balance: avgFiltered(moves, "balance"),
    avg_pace: avgFiltered(moves, "pace"),
    avg_accuracy_white: avgFiltered(whiteMoves, "accuracy"),
    avg_accuracy_black: avgFiltered(blackMoves, "accuracy"),
    final_density: round4((piecesFinal - 2) / 30),
    game_length: round4(moves.length / 100)
  };
}

function updateMetricsUI(norm) {
  if (!norm) {
    norm = { balance: 0.5, density: 1, pace: 0, accuracy: 1 };
  }
  for (const key of Object.keys(metricEls)) {
    const v = typeof norm[key] === "number" ? clamp01(norm[key]) : 0;
    metricEls[key].val.textContent = v.toFixed(2);
    metricEls[key].bar.style.width = `${(v * 100).toFixed(1)}%`;
  }
}

// ==========================================
// QUALITÀ MOSSE A 8 LIVELLI (STILE CHESS.COM)
// ==========================================
function getMaterialBalance(chessInstance, color) {
  const board = chessInstance.board();
  let diff = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const v = PIECE_VALUES[p.type] || 0;
      diff += p.color === color ? v : -v;
    }
  }
  return diff;
}

// ==========================================
// PEZZI CATTURATI & VANTAGGIO MATERIALE
// ==========================================
function getCapturedCounts() {
  const counts = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 }, // pezzi neri catturati dal Bianco
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 }  // pezzi bianchi catturati dal Nero
  };

  const history = game.history({ verbose: true });
  if (history.length > 0) {
    for (const move of history) {
      if (move.captured && counts[move.color]?.[move.captured] !== undefined) {
        counts[move.color][move.captured]++;
      }
    }
    return counts;
  }

  // Fallback se la posizione è stata caricata solo da FEN senza storico PGN
  const onBoard = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 }
  };
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && onBoard[p.color]?.[p.type] !== undefined) {
        onBoard[p.color][p.type]++;
      }
    }
  }

  for (const type of CAPTURED_DISPLAY_ORDER) {
    counts.w[type] = Math.max(0, INITIAL_PIECE_COUNTS[type] - onBoard.b[type]);
    counts.b[type] = Math.max(0, INITIAL_PIECE_COUNTS[type] - onBoard.w[type]);
  }
  return counts;
}

function buildCapturedHtml(pieceCounts, pieceColor, advantage) {
  const parts = [];

  for (const type of CAPTURED_DISPLAY_ORDER) {
    const count = pieceCounts[type] || 0;
    if (count <= 0) continue;

    let icons = "";
    for (let i = 0; i < count; i++) {
      icons += `<span class="captured-piece">${createPieceSvg(pieceColor, type)}</span>`;
    }
    parts.push(`<span class="captured-group">${icons}</span>`);
  }

  if (advantage > 0) {
    parts.push(`<span class="material-adv">+${advantage}</span>`);
  }

  return parts.join("");
}

function renderCapturedPieces() {
  if (!capturedByWhiteEl || !capturedByBlackEl) return;

  const captured = getCapturedCounts();
  const whiteBalance = getMaterialBalance(game, "w");
  const whiteAdv = whiteBalance > 0 ? whiteBalance : 0;
  const blackAdv = whiteBalance < 0 ? -whiteBalance : 0;

  capturedByWhiteEl.innerHTML = buildCapturedHtml(captured.w, "b", whiteAdv);
  capturedByBlackEl.innerHTML = buildCapturedHtml(captured.b, "w", blackAdv);
}

function isMaterialSacrifice(fenBefore, moveObj, fenAfter) {
  const color = moveObj.color;
  const beforeChess = new Chess(fenBefore);
  const afterChess = new Chess(fenAfter);
  if (afterChess.in_checkmate()) return false;

  const matBefore = getMaterialBalance(beforeChess, color);
  const matAfter = getMaterialBalance(afterChess, color);

  const oppCaptures = afterChess.moves({ verbose: true }).filter((m) => m.captured);
  if (oppCaptures.length === 0) return false;

  for (const cap of oppCaptures) {
    const lostVal = PIECE_VALUES[cap.captured] || 0;
    if (lostVal < 3) continue; // Almeno Cavallo/Alfiere/Torre/Regina

    // Richiede che il sacrificio coinvolga il pezzo appena mosso oppure un contrattacco/scacco
    const isRelevantSacrifice =
      cap.to === moveObj.to || afterChess.in_check() || Boolean(moveObj.captured);
    if (!isRelevantSacrifice) continue;

    const sim = new Chess(fenAfter);
    sim.move({ from: cap.from, to: cap.to, promotion: cap.promotion || "q" });

    const recaptures = sim.moves({ verbose: true }).filter((m) => m.to === cap.to && m.captured);
    let worstNetSwing;
    if (recaptures.length === 0) {
      worstNetSwing = (matAfter - lostVal) - matBefore;
    } else {
      const oppPieceVal = PIECE_VALUES[cap.piece] || 0;
      worstNetSwing = (matAfter - lostVal + oppPieceVal) - matBefore;
    }

    if (worstNetSwing <= -2) {
      return true;
    }
  }

  return false;
}

function classifyMoveQuality({
  moveIndex,
  moverIsWhite,
  playedUci,
  preAnalysis,
  afterAnalysis,
  wpLoss,
  prevWpLoss,
  isSacrifice
}) {
  const bestEval = preAnalysis ? { cp: preAnalysis.cp, mate: preAnalysis.mate } : null;
  const secondEval = preAnalysis?.second || null;
  const bestUci = preAnalysis?.bestMoveUci || null;
  const isExactBest = Boolean(bestUci && playedUci === bestUci);

  const wpBest = evalToMoverWinProb(bestEval, moverIsWhite);
  const wpSecond = secondEval ? evalToMoverWinProb(secondEval, moverIsWhite) : null;
  const wpAfter = evalToMoverWinProb(afterAnalysis, moverIsWhite);
  const gapToSecond = wpSecond !== null ? Math.max(0, wpBest - wpSecond) : 0;

  const hadForcedMate =
    bestEval?.mate !== null &&
    bestEval?.mate !== undefined &&
    ((moverIsWhite && bestEval.mate > 0) || (!moverIsWhite && bestEval.mate < 0));

  const keptForcedMate =
    afterAnalysis?.mate !== null &&
    afterAnalysis?.mate !== undefined &&
    ((moverIsWhite && afterAnalysis.mate > 0) || (!moverIsWhite && afterAnalysis.mate < 0));

  // 1. Geniale (!!): sacrificio di materiale approvato da Stockfish in posizione non già decisa
  if (
    moveIndex >= 4 &&
    isSacrifice &&
    wpLoss <= 0.025 &&
    wpBest < 0.88 &&
    wpAfter >= 0.45 &&
    (isExactBest || gapToSecond >= 0.06)
  ) {
    return "Geniale";
  }

  // 2. Grande mossa (!): unica mossa davvero buona con netto stacco dalla seconda scelta
  if (
    moveIndex >= 4 &&
    (isExactBest || wpLoss <= 0.015) &&
    wpBest < 0.94 &&
    wpAfter >= 0.35 &&
    gapToSecond >= 0.14
  ) {
    return "Grande mossa";
  }

  // 3. Mossa mancata (×): mancato matto forzato o chiara occasione vincente/punizione
  if (hadForcedMate && !keptForcedMate && wpAfter >= 0.35) {
    return "Mossa mancata";
  }
  if (
    wpLoss >= 0.12 &&
    wpAfter >= 0.35 &&
    ((wpBest >= 0.70 && gapToSecond >= 0.12) ||
      (prevWpLoss >= 0.12 && wpBest >= 0.62 && gapToSecond >= 0.10))
  ) {
    return "Mossa mancata";
  }

  // 4–8. Scala standard basata sul calo di probabilità di vittoria
  if (isExactBest || wpLoss <= 0.02) return "Migliore";
  if (wpLoss <= 0.05) return "Buona";
  if (wpLoss <= 0.10) return "Imprecisione";
  if (wpLoss <= 0.20) return "Errore";
  return "Errore grave";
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

// ==========================================
// STOCKFISH (WEB WORKER CON MULTIPV 2)
// ==========================================
let stockfishWorker = null;
let evalQueue = Promise.resolve();

function initStockfish() {
  try {
    const workerCode = `importScripts('https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js');`;
    const blob = new Blob([workerCode], { type: "application/javascript" });
    stockfishWorker = new Worker(URL.createObjectURL(blob));
    stockfishWorker.postMessage("uci");
    stockfishWorker.postMessage("setoption name MultiPV value 2");
  } catch (err) {
    console.warn("Stockfish non inizializzato:", err);
  }
}

initStockfish();

function formatEvalDisplay(cp, mate) {
  if (mate !== null && mate !== undefined) {
    const label = mate === 0 ? "#" : (mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`);
    const raw = mate === 0 ? "M0" : label;
    return { label, raw };
  }
  const pawns = cp / 100;
  return {
    label: pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1),
    raw: String(cp)
  };
}

function evaluatePositionMultiPV(fen, depth = 11) {
  if (positionAnalysisCache.has(fen)) {
    return Promise.resolve(positionAnalysisCache.get(fen));
  }

  const temp = new Chess(fen);
  if (temp.in_checkmate()) {
    const whiteWon = temp.turn() === "b";
    const res = {
      cp: whiteWon ? 10000 : -10000,
      mate: whiteWon ? 1 : -1,
      label: "#",
      raw: whiteWon ? "M0" : "-M0",
      bestMoveUci: null,
      second: null
    };
    positionAnalysisCache.set(fen, res);
    return Promise.resolve(res);
  }
  if (temp.in_draw() || temp.in_stalemate()) {
    const res = {
      cp: 0,
      mate: null,
      label: "0.0",
      raw: "0",
      bestMoveUci: null,
      second: null
    };
    positionAnalysisCache.set(fen, res);
    return Promise.resolve(res);
  }

  return new Promise((resolve) => {
    if (!stockfishWorker) {
      resolve({ cp: 0, mate: null, label: "0.0", raw: "0", bestMoveUci: null, second: null });
      return;
    }

    const turn = fen.split(" ")[1];
    const lines = { 1: null, 2: null };

    const handleMessage = (e) => {
      const line = typeof e.data === "string" ? e.data : "";

      if (line.startsWith("info ") && line.includes(" score ")) {
        const isBound = line.includes("upperbound") || line.includes("lowerbound");
        const mpvMatch = line.match(/multipv (\d+)/);
        const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;

        if ((mpv === 1 || mpv === 2) && (!isBound || !lines[mpv])) {
          let score = null;
          if (line.includes("score cp ")) {
            const m = line.match(/score cp (-?\d+)/);
            if (m) {
              let val = parseInt(m[1], 10);
              if (turn === "b") val = -val;
              score = { cp: val, mate: null };
            }
          } else if (line.includes("score mate ")) {
            const m = line.match(/score mate (-?\d+)/);
            if (m) {
              let val = parseInt(m[1], 10);
              if (turn === "b") val = -val;
              score = { cp: val > 0 ? 10000 : -10000, mate: val };
            }
          }

          if (score) {
            const pvMatch = line.match(/ pv ([a-h][1-8][a-h][1-8][qrbn]?)/);
            lines[mpv] = {
              cp: score.cp,
              mate: score.mate,
              bestMoveUci: pvMatch ? pvMatch[1] : (lines[mpv]?.bestMoveUci || null)
            };
          }
        }
      }

      if (line.startsWith("bestmove")) {
        stockfishWorker.removeEventListener("message", handleMessage);
        const bmMatch = line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)/);
        const primary = lines[1] || { cp: 0, mate: null, bestMoveUci: null };
        const bestMoveUci = primary.bestMoveUci || (bmMatch ? bmMatch[1] : null);
        const formatted = formatEvalDisplay(primary.cp, primary.mate);

        const result = {
          cp: primary.cp,
          mate: primary.mate,
          label: formatted.label,
          raw: formatted.raw,
          bestMoveUci,
          second: lines[2] ? { cp: lines[2].cp, mate: lines[2].mate } : null
        };

        positionAnalysisCache.set(fen, result);
        resolve(result);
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
  if (evalObj.mate !== null && evalObj.mate !== undefined) {
    pct = evalObj.mate > 0 ? 100 : 0;
  } else {
    const sig = 1 / (1 + Math.exp(-evalObj.cp / 400));
    pct = 5 + sig * 90;
  }

  evalWhiteEl.style.width = `${pct}%`;
  evalLabelEl.textContent = evalObj.label;

  const whiteAdv = evalObj.mate !== null && evalObj.mate !== undefined
    ? evalObj.mate > 0
    : evalObj.cp >= 0;
  evalLabelEl.classList.toggle("is-white-adv", whiteAdv);
  evalLabelEl.classList.toggle("is-black-adv", !whiteAdv);
}

// ==========================================
// UTILITY & UI
// ==========================================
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

function csvCell(val) {
  const str = val === null || val === undefined ? "" : String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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

  renderCapturedPieces();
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
  if (!promotionOverlayEl || !promotionChoicesEl) return;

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

// ==========================================
// FIREBASE SYNC & ARCHIVIAZIONE
// ==========================================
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

// ==========================================
// ESECUZIONE MOSSE & ANALISI MULTIPV
// ==========================================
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

  const fenBefore = game.fen();
  const moveOptions = { from: fromSq, to: toSq };
  if (isPromo) {
    moveOptions.promotion = promotionPiece;
  }

  const move = game.move(moveOptions);
  if (!move) return false;

  const fenAfter = game.fen();
  const playedUci = move.from + move.to + (move.promotion || "");
  const moveIndex = recordedMoves.length;
  let moveDurationSec = 0;

  if (!gameStartTime) {
    gameStartTime = now;
  }

  if (moveIndex > 0 && turnStartedAt) {
    const elapsedMs = Math.max(0, now - turnStartedAt);
    moveDurationSec = elapsedMs / 1000;
    clocksMs[myColor] = Math.max(0, clocksMs[myColor] - elapsedMs);
  } else if (lastMoveTimestamp) {
    moveDurationSec = Math.max(0, (now - lastMoveTimestamp) / 1000);
  }

  turnStartedAt = game.game_over() ? null : now;
  lastMoveTimestamp = now;
  lastMoveTimeEl.textContent = `${moveDurationSec.toFixed(1)}s`;

  const moveColorLabel = move.color === "w" ? "bianco" : "nero";
  const moverIsWhite = move.color === "w";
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
    wpLoss: 0
  });

  recordedMoves.push({
    n: moveIndex + 1,
    player: myPlayer,
    color: moveColorLabel,
    from: move.from,
    to: move.to,
    san: move.san,
    durationSec: Number(moveDurationSec.toFixed(2)),
    clockRemainingSec,
    piecesLeft,
    timestamp: now,
    eval_stockfish_cp: "",
    eval_cp_num: prevCp,
    loss_cp: 0,
    wp_loss: 0,
    qualita_mossa: "",
    norm: {
      balance: initialNorm.balance,
      density: initialNorm.density,
      pace: initialNorm.pace,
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

  const moveSnapshot = {
    color: move.color,
    from: move.from,
    to: move.to,
    captured: move.captured || null,
    promotion: move.promotion || null
  };

  evalQueue = evalQueue.then(async () => {
    if (capturedGameId !== currentGameId) return;

    // 1. Valuta posizione PRIMA della mossa (usa cache se già analizzata al turno precedente)
    const preAnalysis = await evaluatePositionMultiPV(fenBefore, 10);
    if (capturedGameId !== currentGameId) return;

    // 2. Valuta posizione DOPO la mossa (e la salva in cache per il turno successivo)
    const afterAnalysis = await evaluatePositionMultiPV(fenAfter, 11);
    if (capturedGameId !== currentGameId) return;

    updateEvalBar(afterAnalysis);

    const isExactBest = Boolean(preAnalysis.bestMoveUci && playedUci === preAnalysis.bestMoveUci);
    const wpBest = evalToMoverWinProb(preAnalysis, moverIsWhite);
    const wpAfter = evalToMoverWinProb(afterAnalysis, moverIsWhite);
    const wpLoss = isExactBest ? 0 : Math.max(0, wpBest - wpAfter);

    const prevWpLoss = moveIndex > 0 ? Number(recordedMoves[moveIndex - 1]?.wp_loss || 0) : 0;
    const isSacrifice = isMaterialSacrifice(fenBefore, moveSnapshot, fenAfter);

    const quality = classifyMoveQuality({
      moveIndex,
      moverIsWhite,
      playedUci,
      preAnalysis,
      afterAnalysis,
      wpLoss,
      prevWpLoss,
      isSacrifice
    });

    const finalNorm = computeNormalizedMetrics({
      evalCp: afterAnalysis.cp,
      prevEvalCp: preAnalysis.cp,
      mate: afterAnalysis.mate,
      moverColor: moveColorLabel,
      durationSec: moveDurationSec,
      piecesLeft,
      wpLoss
    });

    const patch = {
      eval_stockfish_cp: afterAnalysis.raw,
      eval_cp_num: afterAnalysis.cp,
      loss_cp: isExactBest ? 0 : finalNorm.lossCp,
      wp_loss: finalNorm.wpLoss,
      qualita_mossa: quality,
      norm: {
        balance: finalNorm.balance,
        density: finalNorm.density,
        pace: finalNorm.pace,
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

// ==========================================
// DRAG & DROP + CLICK (POINTER EVENTS)
// ==========================================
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

// ==========================================
// STATUS & LOG MOSSE
// ==========================================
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
      const evalTxt = m.eval_stockfish_cp !== "" && m.eval_stockfish_cp !== undefined
        ? ` | ${m.eval_stockfish_cp}`
        : "";
      const qLabel = normalizeQualityLabel(m.qualita_mossa);
      const qMeta = QUALITY_META[qLabel];
      const badgeHtml = qMeta && qMeta.symbol
        ? `<span class="move-badge ${qMeta.css}" title="${qLabel}">${qMeta.symbol}</span>`
        : "";
      const qualTxt = qLabel ? ` (${qLabel})` : "";
      return `<div>#${m.n} [${m.player || "?"}] ${m.san}${badgeHtml} — ${m.durationSec}s${evalTxt}${qualTxt}</div>`;
    })
    .join("");
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

// ==========================================
// CONTROLLI PARTITA
// ==========================================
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
  positionAnalysisCache.clear();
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

// ==========================================
// EXPORT CSV, JSON & LEGENDA
// ==========================================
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

function buildLegendText() {
  return [
    "CHESS.none — LEGENDA DEL DATASET",
    "================================================================",
    "",
    "L'esportazione CSV genera due file collegati tra loro dalla",
    "colonna 'ID Partita' (01, 02, 03...):",
    "  1. partite_riepilogo_YYYY-MM-DD.csv  (una riga per partita)",
    "  2. mosse_dettaglio_YYYY-MM-DD.csv    (una riga per ogni mossa)",
    "",
    "----------------------------------------------------------------",
    "1. FILE RIEPILOGO PARTITE (partite_riepilogo)",
    "----------------------------------------------------------------",
    "- Data                        : Data di inizio partita (AAAA-MM-GG).",
    "- ID Partita                  : Codice progressivo che collega i due CSV.",
    "- Giocatore Bianco / Nero     : Nome del giocatore di ciascun colore.",
    "- Vincitore                   : 'bianco', 'nero' oppure 'patta'.",
    "- Motivo Fine                 : Causa della conclusione (vedi sezione 5).",
    "- Mosse Totali                : Numero totale di semimosse (ply) giocate.",
    "- Durata Partita (sec)        : Secondi trascorsi dalla prima all'ultima mossa.",
    "- Tempo Medio Mossa (sec)     : Media dei secondi per mossa.",
    "- Tempo Rimasto Bianco/Nero   : Secondi residui sull'orologio (su 600s iniziali).",
    "- Pezzi Finali                : Pezzi rimasti sulla scacchiera (da 2 a 32).",
    "- Conteggi Qualita (Bianco/Nero): Numero di mosse per ciascuna delle 8 fasce",
    "                                (Geniali, Grandi Mosse, Migliori, Buone,",
    "                                 Mancate, Imprecisioni, Errori, Errori Gravi).",
    "- Equilibrio Medio (0-1)      : Media di 'Equilibrio' lungo tutta la partita.",
    "- Ritmo Medio (0-1)           : Media del 'Ritmo' di riflessione della partita.",
    "- Precisione Media Bianco (0-1): Precisione media delle sole mosse del Bianco.",
    "- Precisione Media Nero (0-1) : Precisione media delle sole mosse del Nero.",
    "- Densita Finale (0-1)        : Quanto era piena la scacchiera a fine partita.",
    "- Lunghezza Partita (0-1)     : Mosse Totali / 100 (satura a 1.0 da 100 ply).",
    "",
    "----------------------------------------------------------------",
    "2. FILE DETTAGLIO MOSSE (mosse_dettaglio)",
    "----------------------------------------------------------------",
    "- Data / ID Partita           : Riferimento alla partita.",
    "- N. Mossa                    : Numero progressivo della semimossa (1, 2, 3...).",
    "- Giocatore / Colore          : Chi ha eseguito la mossa.",
    "- Mossa                       : Notazione scacchistica standard (SAN, es. Nf3).",
    "- Tempo Mossa (sec)           : Secondi impiegati per pensare quella mossa.",
    "- Tempo Rimasto (sec)         : Secondi rimasti sull'orologio dopo la mossa.",
    "- Valutazione Stockfish       : Punteggio in centipedoni dal punto di vista del",
    "                                Bianco (+100 = +1 pedone Bianco, -200 = +2 Nero,",
    "                                M3 / -M2 = matto forzato in N mosse).",
    "- Perdita (cp)                : Centipedoni persi rispetto alla scelta migliore.",
    "- Qualita Mossa               : Fascia qualitativa a 8 livelli (vedi sezione 4).",
    "- Pezzi Rimasti               : Numero di pezzi sul tavolo dopo la mossa (2-32).",
    "- Equilibrio / Densita / Ritmo / Precisione (0-1): Metriche normalizzate.",
    "",
    "----------------------------------------------------------------",
    "3. LE 4 METRICHE NORMALIZZATE (VALORI DA 0.0000 A 1.0000)",
    "----------------------------------------------------------------",
    "- Equilibrio (BAL)",
    "  Formula : 1 / (1 + exp(-eval_cp / 400))",
    "  Lettura : 0.0 = dominio assoluto Nero | 0.5 = parita | 1.0 = dominio Bianco.",
    "",
    "- Densita (DEN)",
    "  Formula : (pezzi_rimasti - 2) / 30",
    "  Lettura : 1.0 = tutti i 32 pezzi presenti | 0.0 = solo i 2 Re sul tavolo.",
    "",
    "- Ritmo (PAC)",
    "  Formula : ln(1 + tempo_mossa_sec) / ln(1 + 60)",
    "  Lettura : Scala logaritmica. 0.0 = mossa istantanea | ~0.44 = ~5s |",
    "            ~0.75 = ~20s | 1.0 = 60 secondi o piu.",
    "",
    "- Precisione (ACC)",
    "  Formula : exp(-4.35 * calo_probabilita_vittoria)",
    "  Lettura : Calcolata sulla singola mossa nel dettaglio e mediata per singolo",
    "            giocatore nel riepilogo. 1.0 = mossa perfetta | scende in base a",
    "            quanto la mossa riduce la probabilita reale di vittoria.",
    "",
    "----------------------------------------------------------------",
    "4. SCALA QUALITA MOSSE (8 LIVELLI — ANALISI STOCKFISH MULTIPV 2)",
    "----------------------------------------------------------------",
    "- Geniale (!!)      : Mossa migliore (o quasi) che sacrifica almeno 2 punti",
    "                      di materiale netto mantenendo o migliorando la posizione",
    "                      in una fase ancora combattuta.",
    "- Grande mossa (!)  : Unica mossa davvero buona nella posizione (stacco >= 14%",
    "                      di probabilita di vittoria rispetto alla seconda scelta).",
    "- Migliore (★)      : Prima scelta del motore o calo <= 2%.",
    "- Buona             : Calo contenuto (tra 2% e 5%).",
    "- Mossa mancata (×) : Occasione decisiva sprecata (matto forzato mancato o",
    "                      tattica vincente/punizione non vista, tornando in parita).",
    "- Imprecisione (?!) : Calo moderato (tra 5% e 10%).",
    "- Errore (?)        : Sbaglio evidente (tra 10% e 20%).",
    "- Errore grave (??) : Svista decisiva (calo oltre il 20%).",
    "",
    "----------------------------------------------------------------",
    "5. CODICI 'MOTIVO FINE'",
    "----------------------------------------------------------------",
    "- scacco_matto                         : Vittoria per scacco matto.",
    "- abbandono                            : Un giocatore ha abbandonato.",
    "- tempo_scaduto                        : Orologio a 00:00.0 con avversario",
    "                                         dotato di materiale per dare matto.",
    "- tempo_scaduto_materiale_insufficiente: Orologio a 00:00.0, ma l'avversario",
    "                                         non ha pezzi sufficienti -> patta.",
    "- patta_accordata                      : Patta decisa manualmente.",
    "- stallo / ripetizione / materiale_insufficiente : Patta automatica da regole.",
    ""
  ].join("\n");
}

btnExportLegend.addEventListener("click", () => {
  downloadTextFile(
    "CHESS_none_legenda_dati.txt",
    "\uFEFF" + buildLegendText(),
    "text/plain;charset=utf-8;"
  );
});

btnExportCsv.addEventListener("click", async () => {
  const q = query(finishedGamesCol, orderBy("finishedAt", "asc"));
  const snap = await getDocs(q);

  if (snap.empty) {
    alert("Nessuna partita completata ancora salvata nel database.");
    return;
  }

  const summaryHeader = [
    "Data",
    "ID Partita",
    "Giocatore Bianco",
    "Giocatore Nero",
    "Vincitore",
    "Motivo Fine",
    "Mosse Totali",
    "Durata Partita (sec)",
    "Tempo Medio Mossa (sec)",
    "Tempo Rimasto Bianco (sec)",
    "Tempo Rimasto Nero (sec)",
    "Pezzi Finali",
    "Geniali (Bianco)",
    "Grandi Mosse (Bianco)",
    "Migliori (Bianco)",
    "Buone (Bianco)",
    "Mancate (Bianco)",
    "Imprecisioni (Bianco)",
    "Errori (Bianco)",
    "Errori Gravi (Bianco)",
    "Geniali (Nero)",
    "Grandi Mosse (Nero)",
    "Migliori (Nero)",
    "Buone (Nero)",
    "Mancate (Nero)",
    "Imprecisioni (Nero)",
    "Errori (Nero)",
    "Errori Gravi (Nero)",
    "Equilibrio Medio (0-1)",
    "Ritmo Medio (0-1)",
    "Precisione Media Bianco (0-1)",
    "Precisione Media Nero (0-1)",
    "Densità Finale (0-1)",
    "Lunghezza Partita (0-1)"
  ].map(csvCell).join(",");

  const movesHeader = [
    "Data",
    "ID Partita",
    "N. Mossa",
    "Giocatore",
    "Colore",
    "Mossa",
    "Tempo Mossa (sec)",
    "Tempo Rimasto (sec)",
    "Valutazione Stockfish",
    "Perdita (cp)",
    "Qualità Mossa",
    "Pezzi Rimasti",
    "Equilibrio (0-1)",
    "Densità (0-1)",
    "Ritmo (0-1)",
    "Precisione (0-1)"
  ].map(csvCell).join(",");

  const summaryRows = [];
  const movesRows = [];
  let index = 1;

  snap.forEach((docSnap) => {
    const g = docSnap.data();
    const gameId = String(index).padStart(2, "0");
    index++;

    const moves = g.moves || [];
    const computedSummary = computeGameSummaryNorm(moves, g.pezzi_finali ?? 32);
    const sn = {
      ...computedSummary,
      ...(g.summary_norm || {}),
      avg_accuracy_white: g.summary_norm?.avg_accuracy_white ?? computedSummary.avg_accuracy_white,
      avg_accuracy_black: g.summary_norm?.avg_accuracy_black ?? computedSummary.avg_accuracy_black
    };

    const countQuality = (color, label) =>
      moves.filter((m) => m.color === color && normalizeQualityLabel(m.qualita_mossa) === label).length;

    summaryRows.push([
      g.data || "",
      gameId,
      g.giocatore_bianco || "",
      g.giocatore_nero || "",
      g.esito || "",
      g.motivo_fine || "",
      g.numero_mosse_totali ?? moves.length,
      g.tempo_totale_secondi ?? "",
      g.tempo_medio_mossa_sec ?? "",
      g.tempo_residuo_bianco_sec ?? "",
      g.tempo_residuo_nero_sec ?? "",
      g.pezzi_finali ?? "",
      ...QUALITY_LEVELS.map((lvl) => countQuality("bianco", lvl)),
      ...QUALITY_LEVELS.map((lvl) => countQuality("nero", lvl)),
      sn.avg_balance,
      sn.avg_pace,
      sn.avg_accuracy_white,
      sn.avg_accuracy_black,
      sn.final_density,
      sn.game_length
    ].map(csvCell).join(","));

    moves.forEach((m) => {
      const dateStr = m.timestamp ? formatDateISO(m.timestamp) : (g.data || "");
      const n = m.norm || {};
      const qLabel = normalizeQualityLabel(m.qualita_mossa);

      movesRows.push([
        dateStr,
        gameId,
        m.n,
        m.player || "",
        m.color,
        m.san,
        m.durationSec,
        m.clockRemainingSec ?? "",
        m.eval_stockfish_cp ?? "",
        m.loss_cp ?? "",
        qLabel,
        m.piecesLeft ?? "",
        n.balance ?? "",
        n.density ?? "",
        n.pace ?? "",
        n.accuracy ?? ""
      ].map(csvCell).join(","));
    });
  });

  const today = formatDateISO(Date.now());
  downloadTextFile(
    `partite_riepilogo_${today}.csv`,
    "\uFEFF" + [summaryHeader, ...summaryRows].join("\n"),
    "text/csv;charset=utf-8;"
  );
  setTimeout(() => {
    downloadTextFile(
      `mosse_dettaglio_${today}.csv`,
      "\uFEFF" + [movesHeader, ...movesRows].join("\n"),
      "text/csv;charset=utf-8;"
    );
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
    const computedSummary = computeGameSummaryNorm(moves, g.pezzi_finali ?? 32);
    const sn = {
      avg_balance: g.summary_norm?.avg_balance ?? computedSummary.avg_balance,
      avg_pace: g.summary_norm?.avg_pace ?? computedSummary.avg_pace,
      avg_accuracy_white: g.summary_norm?.avg_accuracy_white ?? computedSummary.avg_accuracy_white,
      avg_accuracy_black: g.summary_norm?.avg_accuracy_black ?? computedSummary.avg_accuracy_black,
      final_density: g.summary_norm?.final_density ?? computedSummary.final_density,
      game_length: g.summary_norm?.game_length ?? computedSummary.game_length
    };

    games.push({
      id: String(index++).padStart(2, "0"),
      gameId: g.gameId || docSnap.id,
      data: g.data || "",
      giocatore_bianco: g.giocatore_bianco || "",
      giocatore_nero: g.giocatore_nero || "",
      vincitore: g.esito || "",
      motivo_fine: g.motivo_fine || "",
      summary_raw: {
        mosse_totali: g.numero_mosse_totali ?? moves.length,
        durata_partita_sec: g.tempo_totale_secondi ?? 0,
        tempo_medio_mossa_sec: g.tempo_medio_mossa_sec ?? 0,
        tempo_rimasto_bianco_sec: g.tempo_residuo_bianco_sec ?? null,
        tempo_rimasto_nero_sec: g.tempo_residuo_nero_sec ?? null,
        pezzi_finali: g.pezzi_finali ?? 0
      },
      summary_norm: sn,
      moves: moves.map((m) => ({
        n: m.n,
        giocatore: m.player || "",
        colore: m.color,
        mossa: m.san,
        raw: {
          tempo_mossa_sec: m.durationSec,
          tempo_rimasto_sec: m.clockRemainingSec ?? null,
          eval_cp: m.eval_cp_num ?? 0,
          eval_label: m.eval_stockfish_cp ?? "",
          perdita_cp: m.loss_cp ?? 0,
          qualita_mossa: normalizeQualityLabel(m.qualita_mossa),
          pezzi_rimasti: m.piecesLeft ?? 32,
          timestamp: m.timestamp ?? null
        },
        norm: m.norm
          ? {
              balance: m.norm.balance ?? null,
              density: m.norm.density ?? null,
              pace: m.norm.pace ?? null,
              accuracy: m.norm.accuracy ?? null
            }
          : null
      }))
    });
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    timeControlSec: INITIAL_CLOCK_MS / 1000,
    range: "0..1",
    quality_levels: QUALITY_LEVELS,
    axes_reference: {
      balance: "1 / (1 + exp(-evalCp / 400)) — 0 Nero, 0.5 Pari, 1 Bianco",
      density: "(pezziRimasti - 2) / 30",
      pace: "log1p(tempoMossaSec) / log1p(60)",
      accuracy: "exp(-4.35 * caloProbabilitaVittoria) — per singola mossa (e mediata per giocatore nel riepilogo)"
    },
    totalGames: games.length,
    games
  };

  const today = formatDateISO(Date.now());
  downloadTextFile(`chess_none_dataset_${today}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8;");
});

// ==========================================
// LISTENER REAL-TIME FIRESTORE
// ==========================================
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
      positionAnalysisCache.clear();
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