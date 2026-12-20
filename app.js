import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  addDoc,
  getDocs,
  collection,
  query,
  orderBy,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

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

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const syncStatusEl = document.getElementById("syncStatus");
const totalTimeEl = document.getElementById("totalTime");
const lastMoveTimeEl = document.getElementById("lastMoveTime");
const moveListEl = document.getElementById("moveList");
const btnReset = document.getElementById("btnReset");
const btnExportCsv = document.getElementById("btnExportCsv");

const btnPlayerMatteo = document.getElementById("btnPlayerMatteo");
const btnPlayerLorenzo = document.getElementById("btnPlayerLorenzo");
const btnColorWhite = document.getElementById("btnColorWhite");
const btnColorBlack = document.getElementById("btnColorBlack");

const UNICODE_PIECES = {
  wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔",
  bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚",
};

let myPlayer = "Matteo";
let myColor = "w";

let selectedSquare = null;
let legalTargets = [];
let gameStartTime = null;
let lastMoveTimestamp = null;
let timerInterval = null;
let recordedMoves = [];
let currentGameSaved = false; // evita di salvare 2 volte la stessa partita finita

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

function updateSetupButtons() {
  btnPlayerMatteo.classList.toggle("active", myPlayer === "Matteo");
  btnPlayerLorenzo.classList.toggle("active", myPlayer === "Lorenzo");
  btnColorWhite.classList.toggle("active", myColor === "w");
  btnColorBlack.classList.toggle("active", myColor === "b");
}

btnPlayerMatteo.addEventListener("click", () => {
  myPlayer = "Matteo";
  updateSetupButtons();
  updateStatus();
});

btnPlayerLorenzo.addEventListener("click", () => {
  myPlayer = "Lorenzo";
  updateSetupButtons();
  updateStatus();
});

btnColorWhite.addEventListener("click", () => {
  myColor = "w";
  selectedSquare = null;
  legalTargets = [];
  updateSetupButtons();
  renderBoard();
});

btnColorBlack.addEventListener("click", () => {
  myColor = "b";
  selectedSquare = null;
  legalTargets = [];
  updateSetupButtons();
  renderBoard();
});

function renderBoard() {
  boardEl.innerHTML = "";
  const board = game.board();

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
    savedAsFinished: currentGameSaved,
    updatedAt: Date.now()
  });
}

// Salva la partita nello storico SOLO quando è realmente finita
async function archiveFinishedGame() {
  if (currentGameSaved || recordedMoves.length === 0 || !game.game_over()) return;
  currentGameSaved = true;

  const gameDate = gameStartTime ? formatDateISO(gameStartTime) : formatDateISO(Date.now());
  const whiteMove = recordedMoves.find((m) => m.color === "bianco");
  const blackMove = recordedMoves.find((m) => m.color === "nero");

  let esito = "patta";
  let motivoFine = "patta";
  if (game.in_checkmate()) {
    esito = game.turn() === "w" ? "nero" : "bianco";
    motivoFine = "scacco_matto";
  } else if (game.in_stalemate()) {
    motivoFine = "stallo";
  } else if (game.in_threefold_repetition()) {
    motivoFine = "ripetizione";
  }

  const totalMoves = recordedMoves.length;
  const totalTimeSec = gameStartTime && lastMoveTimestamp
    ? Number(((lastMoveTimestamp - gameStartTime) / 1000).toFixed(2))
    : 0;
  const avgMoveTimeSec = totalMoves > 0
    ? Number((totalTimeSec / totalMoves).toFixed(2))
    : 0;

  await addDoc(finishedGamesCol, {
    data: gameDate,
    finishedAt: Date.now(),
    giocatore_bianco: whiteMove ? whiteMove.player || "" : "",
    giocatore_nero: blackMove ? blackMove.player || "" : "",
    esito,
    motivo_fine: motivoFine,
    numero_mosse_totali: totalMoves,
    tempo_totale_secondi: totalTimeSec,
    tempo_medio_mossa_sec: avgMoveTimeSec,
    pezzi_finali: countRemainingPieces(),
    moves: recordedMoves
  });

  await saveStateToFirebase();
}

async function handleSquareClick(squareName) {
  if (game.game_over()) return;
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
        player: myPlayer,
        color: move.color === "w" ? "bianco" : "nero",
        san: move.san,
        fen: game.fen(),
        durationSec: Number(moveDurationSec.toFixed(2)),
        piecesLeft: countRemainingPieces(),
        timestamp: now
      });

      selectedSquare = null;
      legalTargets = [];
      renderBoard();
      renderMoves();

      await saveStateToFirebase();

      if (game.game_over()) {
        stopTimerLoop();
        await archiveFinishedGame();
      }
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
    statusEl.textContent = `Scacco matto — Vince ${winner} (partita salvata)`;
    stopTimerLoop();
  } else if (game.in_draw() || game.in_stalemate()) {
    statusEl.textContent = "Patta (partita salvata)";
    stopTimerLoop();
  } else {
    const turn = game.turn() === "w" ? "Bianco" : "Nero";
    const check = game.in_check() ? " (Scacco!)" : "";
    const whose = game.turn() === myColor ? ` — Tocca a te (${myPlayer})` : " — Attendi avversario";
    statusEl.textContent = `Turno: ${turn}${check}${whose}`;
  }
}

function renderMoves() {
  moveListEl.innerHTML = recordedMoves
    .map((m) => `<div>#${m.n} [${m.player || "?"} · ${m.color}] ${m.san} — ${m.durationSec}s</div>`)
    .join("");
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

function downloadCsvFile(filename, csvContent) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Esporta SOLO le partite concluse salvate su Firebase
btnExportCsv.addEventListener("click", async () => {
  const q = query(finishedGamesCol, orderBy("finishedAt", "asc"));
  const snap = await getDocs(q);

  if (snap.empty) {
    alert("Nessuna partita completata ancora salvata nel database.");
    return;
  }

  const summaryHeader = [
    "data",
    "id_partita",
    "giocatore_bianco",
    "giocatore_nero",
    "esito",
    "motivo_fine",
    "numero_mosse_totali",
    "tempo_totale_secondi",
    "tempo_medio_mossa_sec",
    "pezzi_finali",
    "mosse_migliori_b",
    "buone_b",
    "medie_b",
    "sbagliate_b",
    "mosse_migliori_n",
    "buone_n",
    "medie_n",
    "sbagliate_n"
  ].join(",");

  const movesHeader = [
    "data",
    "id_partita",
    "n_mossa",
    "giocatore",
    "colore",
    "notazione",
    "tempo_mossa_sec",
    "eval_stockfish_cp",
    "qualita_mossa",
    "pezzi_rimasti",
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
    const countQuality = (color, label) =>
      moves.filter((m) => m.color === color && m.qualita_mossa === label).length || "";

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
      g.pezzi_finali ?? "",
      countQuality("bianco", "migliore"),
      countQuality("bianco", "buona"),
      countQuality("bianco", "media"),
      countQuality("bianco", "sbagliata"),
      countQuality("nero", "migliore"),
      countQuality("nero", "buona"),
      countQuality("nero", "media"),
      countQuality("nero", "sbagliata")
    ].join(","));

    moves.forEach((m) => {
      const dateStr = m.timestamp ? formatDateISO(m.timestamp) : (g.data || "");
      const fenSafe = `"${(m.fen || "").replace(/"/g, '""')}"`;

      movesRows.push([
        dateStr,
        gameId,
        m.n,
        m.player || "",
        m.color,
        m.san,
        m.durationSec,
        m.eval_stockfish_cp ?? "",
        m.qualita_mossa ?? "",
        m.piecesLeft ?? "",
        fenSafe
      ].join(","));
    });
  });

  const today = formatDateISO(Date.now());
  downloadCsvFile(`partite_giornaliere_${today}.csv`, [summaryHeader, ...summaryRows].join("\n"));
  setTimeout(() => {
    downloadCsvFile(`mosse_dettaglio_${today}.csv`, [movesHeader, ...movesRows].join("\n"));
  }, 300);
});

btnReset.addEventListener("click", async () => {
  game.reset();
  stopTimerLoop();
  gameStartTime = null;
  lastMoveTimestamp = null;
  recordedMoves = [];
  currentGameSaved = false;
  selectedSquare = null;
  legalTargets = [];
  totalTimeEl.textContent = "00:00";
  lastMoveTimeEl.textContent = "0.0s";
  moveListEl.innerHTML = "";
  renderBoard();
  await saveStateToFirebase();
});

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
    game.load(data.fen || new Chess().fen());
    recordedMoves = data.moves || [];
    gameStartTime = data.gameStartTime || null;
    lastMoveTimestamp = data.lastMoveTimestamp || null;
    currentGameSaved = Boolean(data.savedAsFinished);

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

updateSetupButtons();
renderBoard();