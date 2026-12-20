import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

// Configurazione del tuo progetto Firebase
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

// Inizializzazione scacchi
const game = new Chess();

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const syncStatusEl = document.getElementById("syncStatus");
const totalTimeEl = document.getElementById("totalTime");
const lastMoveTimeEl = document.getElementById("lastMoveTime");
const moveListEl = document.getElementById("moveList");
const btnReset = document.getElementById("btnReset");
const btnWhite = document.getElementById("btnWhite");
const btnBlack = document.getElementById("btnBlack");

const UNICODE_PIECES = {
  wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔",
  bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚",
};

// Ruolo scelto su questo dispositivo: 'w' (Matteo / Bianco) oppure 'b' (Lorenzo / Nero)
let myColor = "w";
let selectedSquare = null;
let legalTargets = [];
let gameStartTime = null;
let lastMoveTimestamp = null;
let timerInterval = null;
let recordedMoves = [];

function formatTime(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const sec = String(totalSec % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function startTimerLoop() {
  if (timerInterval) clearInterval(timerInterval);
  if (!gameStartTime) return;
  timerInterval = setInterval(() => {
    totalTimeEl.textContent = formatTime(Date.now() - gameStartTime);
  }, 500);
}

function stopTimerLoop() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateRoleButtons() {
  btnWhite.classList.toggle("active", myColor === "w");
  btnBlack.classList.toggle("active", myColor === "b");
}

btnWhite.addEventListener("click", () => {
  myColor = "w";
  selectedSquare = null;
  legalTargets = [];
  updateRoleButtons();
  renderBoard();
});

btnBlack.addEventListener("click", () => {
  myColor = "b";
  selectedSquare = null;
  legalTargets = [];
  updateRoleButtons();
  renderBoard();
});

function renderBoard() {
  boardEl.innerHTML = "";
  const board = game.board();

  // Se sei il Nero, gira la scacchiera dal tuo punto di vista
  const rowOrder = myColor === "w" ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];
  const colOrder = myColor === "w" ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];

  for (const r of rowOrder) {
    for (const c of colOrder) {
      const squareName = "abcdefgh"[c] + (8 - r);
      const isLight = (r + c) % 2 === 0;
      const piece = board[r][c];

      const sq = document.createElement("div");
      sq.className = `square ${isLight ? "light" : "dark"}`;
      if (selectedSquare === squareName) sq.classList.add("selected");
      if (legalTargets.includes(squareName)) {
        sq.classList.add("legal");
        if (piece) sq.classList.add("has-piece");
      }

      if (piece) {
        sq.textContent = UNICODE_PIECES[piece.color + piece.type];
      }

      sq.addEventListener("click", () => handleSquareClick(squareName));
      boardEl.appendChild(sq);
    }
  }

  updateStatus();
}

async function saveStateToFirebase() {
  await setDoc(liveGameRef, {
    fen: game.fen(),
    moves: recordedMoves,
    gameStartTime: gameStartTime,
    lastMoveTimestamp: lastMoveTimestamp,
    updatedAt: Date.now()
  });
}

async function handleSquareClick(squareName) {
  if (game.game_over()) return;
  // Puoi muovere solo quando è il tuo turno
  if (game.turn() !== myColor) return;

  if (selectedSquare && legalTargets.includes(squareName)) {
    const now = Date.now();
    if (!gameStartTime) {
      gameStartTime = now;
      lastMoveTimestamp = now;
    }
    const moveDurationSec = lastMoveTimestamp ? (now - lastMoveTimestamp) / 1000 : 0;

    const move = game.move({
      from: selectedSquare,
      to: squareName,
      promotion: "q",
    });

    if (move) {
      lastMoveTimestamp = now;
      lastMoveTimeEl.textContent = `${moveDurationSec.toFixed(1)}s`;

      recordedMoves.push({
        n: recordedMoves.length + 1,
        color: move.color === "w" ? "bianco" : "nero",
        san: move.san,
        fen: game.fen(),
        durationSec: Number(moveDurationSec.toFixed(2)),
        timestamp: now
      });

      selectedSquare = null;
      legalTargets = [];
      renderBoard();
      renderMoves();

      await saveStateToFirebase();
    }
    return;
  }

  const piece = game.get(squareName);
  if (piece && piece.color === myColor) {
    selectedSquare = squareName;
    const moves = game.moves({ square: squareName, verbose: true });
    legalTargets = moves.map((m) => m.to);
  } else {
    selectedSquare = null;
    legalTargets = [];
  }

  renderBoard();
}

function updateStatus() {
  if (game.in_checkmate()) {
    const winner = game.turn() === "w" ? "Nero" : "Bianco";
    statusEl.textContent = `Scacco matto — Vince ${winner}`;
    stopTimerLoop();
  } else if (game.in_draw() || game.in_stalemate()) {
    statusEl.textContent = "Patta";
    stopTimerLoop();
  } else {
    const turn = game.turn() === "w" ? "Bianco" : "Nero";
    const check = game.in_check() ? " (Scacco!)" : "";
    const whose = game.turn() === myColor ? " — Tocca a te" : " — Attendi avversario";
    statusEl.textContent = `Turno: ${turn}${check}${whose}`;
  }
}

function renderMoves() {
  moveListEl.innerHTML = recordedMoves
    .map((m) => `<div>#${m.n} [${m.color}] ${m.san} — ${m.durationSec}s</div>`)
    .join("");
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

btnReset.addEventListener("click", async () => {
  game.reset();
  stopTimerLoop();
  gameStartTime = null;
  lastMoveTimestamp = null;
  recordedMoves = [];
  selectedSquare = null;
  legalTargets = [];
  totalTimeEl.textContent = "00:00";
  lastMoveTimeEl.textContent = "0.0s";
  moveListEl.innerHTML = "";
  renderBoard();
  await saveStateToFirebase();
});

// Ascolta in tempo reale gli aggiornamenti dal database
onSnapshot(
  liveGameRef,
  (snapshot) => {
    syncStatusEl.textContent = "Online ●";
    syncStatusEl.classList.add("ok");

    if (!snapshot.exists()) {
      // Prima apertura in assoluto: crea la stanza iniziale
      saveStateToFirebase();
      return;
    }

    const data = snapshot.data();
    game.load(data.fen || new Chess().fen());
    recordedMoves = data.moves || [];
    gameStartTime = data.gameStartTime || null;
    lastMoveTimestamp = data.lastMoveTimestamp || null;

    if (recordedMoves.length > 0) {
      lastMoveTimeEl.textContent = `${recordedMoves[recordedMoves.length - 1].durationSec.toFixed(1)}s`;
    } else {
      lastMoveTimeEl.textContent = "0.0s";
    }

    if (gameStartTime && !game.game_over()) {
      startTimerLoop();
    } else {
      stopTimerLoop();
      totalTimeEl.textContent = gameStartTime
        ? formatTime((lastMoveTimestamp || Date.now()) - gameStartTime)
        : "00:00";
    }

    renderMoves();
    renderBoard();
  },
  (error) => {
    syncStatusEl.textContent = "Errore DB: " + error.code;
    syncStatusEl.classList.remove("ok");
  }
);

renderBoard();