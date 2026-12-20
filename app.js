const game = new Chess();

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const totalTimeEl = document.getElementById("totalTime");
const lastMoveTimeEl = document.getElementById("lastMoveTime");
const moveListEl = document.getElementById("moveList");
const btnReset = document.getElementById("btnReset");

const UNICODE_PIECES = {
  wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔",
  bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚",
};

let selectedSquare = null;
let legalTargets = [];
let gameStartTime = null;
let lastMoveTimestamp = null;
let timerInterval = null;
let recordedMoves = [];

function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const sec = String(totalSec % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function startTimerIfNeeded() {
  if (gameStartTime !== null) return;
  gameStartTime = Date.now();
  lastMoveTimestamp = gameStartTime;
  timerInterval = setInterval(() => {
    totalTimeEl.textContent = formatTime(Date.now() - gameStartTime);
  }, 500);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function renderBoard() {
  boardEl.innerHTML = "";
  const board = game.board();

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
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

function handleSquareClick(squareName) {
  if (game.game_over()) return;

  // Se clicco su una destinazione legale, eseguo la mossa
  if (selectedSquare && legalTargets.includes(squareName)) {
    startTimerIfNeeded();
    const now = Date.now();
    const moveDurationSec = lastMoveTimestamp ? (now - lastMoveTimestamp) / 1000 : 0;

    const move = game.move({
      from: selectedSquare,
      to: squareName,
      promotion: "q", // promozione automatica a regina per ora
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
      });

      renderMoves();
    }

    selectedSquare = null;
    legalTargets = [];
    renderBoard();

    if (game.game_over()) stopTimer();
    return;
  }

  // Altrimenti seleziono un pezzo del turno corrente
  const piece = game.get(squareName);
  if (piece && piece.color === game.turn()) {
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
  } else if (game.in_draw() || game.in_stalemate()) {
    statusEl.textContent = "Patta";
  } else {
    const turn = game.turn() === "w" ? "Bianco" : "Nero";
    const check = game.in_check() ? " (Scacco!)" : "";
    statusEl.textContent = `Turno: ${turn}${check}`;
  }
}

function renderMoves() {
  moveListEl.innerHTML = recordedMoves
    .map((m) => `<div>#${m.n} [${m.color}] ${m.san} — ${m.durationSec}s</div>`)
    .join("");
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

btnReset.addEventListener("click", () => {
  game.reset();
  stopTimer();
  gameStartTime = null;
  lastMoveTimestamp = null;
  recordedMoves = [];
  selectedSquare = null;
  legalTargets = [];
  totalTimeEl.textContent = "00:00";
  lastMoveTimeEl.textContent = "0.0s";
  moveListEl.innerHTML = "";
  renderBoard();
});

renderBoard();