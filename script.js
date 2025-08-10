/* ============================================================
   Checkers with jumps and kinging (Grid version)
   - Red moves up, Black moves down
   - Kings move in both directions
   - Highlights legal moves (green = normal, red = capture)
   - Multi-jump chains supported
   - No page shifting on click/touch
============================================================ */

const ROWS = 8, COLS = 8;

// boardState holds: null, 'R', 'B', 'RK', 'BK'
let boardState = [];
let currentPlayer = 'R';     // Red starts
let selected = null;         // {row, col}
let inCaptureChain = false;  // true while chaining captures

// DOM
const boardEl  = document.getElementById('board');
const statusEl = document.getElementById('status');
const resetBtn = document.getElementById('resetBtn');

// Build board squares
function buildBoard() {
  boardEl.innerHTML = '';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const sq = document.createElement('div');
      sq.className = 'square ' + (isDark(r, c) ? 'dark' : 'light');
      sq.dataset.row = r.toString();
      sq.dataset.col = c.toString();

      // SINGLE pointer handler on squares (destinations)
      sq.addEventListener('pointerdown', (e) => {
        e.preventDefault();            // block default focus/scroll
        if (!selected) return;         // must select a piece first
        const toRow = parseInt(sq.dataset.row, 10);
        const toCol = parseInt(sq.dataset.col, 10);
        tryMove(selected.row, selected.col, toRow, toCol);
      });

      boardEl.appendChild(sq);
    }
  }
}

// Global guards to stop scrolling/panning over the board (Chrome-safe)
['pointermove','touchmove','wheel'].forEach(evt => {
  boardEl.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
});

// Setup pieces
function initPieces() {
  boardState = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  // Top 3 rows: Black on dark
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < COLS; c++) {
      if (isDark(r, c)) boardState[r][c] = 'B';
    }
  }
  // Bottom 3 rows: Red on dark
  for (let r = ROWS - 3; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (isDark(r, c)) boardState[r][c] = 'R';
    }
  }
  renderPieces();
  currentPlayer = 'R';
  selected = null;
  inCaptureChain = false;
  setStatus('Red to move.');
}

// Render pieces to the grid
function renderPieces() {
  // Remove old piece nodes
  document.querySelectorAll('.piece').forEach(p => p.remove());

  // Place new nodes from boardState
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const v = boardState[r][c];
      if (!v) continue;

      const sq = getSquareEl(r, c);
      const piece = document.createElement('div');
      piece.className = 'piece ' + (isRed(v) ? 'red' : 'black') + (isKing(v) ? ' king' : '');

      // Stop focus/drag to prevent page shifting
      piece.setAttribute('tabindex', '-1');
      piece.setAttribute('draggable', 'false');

      // SINGLE pointer handler on pieces (don’t add touchstart too)
      piece.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();

        // If we are chaining captures, only that same piece can be selected
        if (inCaptureChain && (!selected || selected.row !== r || selected.col !== c)) {
          setStatus('Finish the capture chain with the same piece.');
          return;
        }
        onPieceClick(r, c);
      });

      sq.appendChild(piece);
    }
  }
}

// Piece selection
function onPieceClick(r, c) {
  const v = boardState[r][c];
  if (!v) return;

  if (ownerOf(v) !== currentPlayer) {
    setStatus(nameOf(currentPlayer) + ' to move. You cannot move the other player\'s piece.');
    return;
  }

  // Click same piece to unselect (only if not in a capture chain)
  if (!inCaptureChain && selected && selected.row === r && selected.col === c) {
    clearHighlights();
    selected = null;
    setStatus(nameOf(currentPlayer) + ': piece unselected.');
    return;
  }

  selected = { row: r, col: c };
  showHintsForSelected();
  setStatus(nameOf(currentPlayer) + ': piece selected. Click a highlighted square to move.');
}

// Compute legal moves for a piece
// Returns { moves: Array<[r,c]>, captures: Array<{to:[r,c], remove:[r,c]}> }
function getLegalMoves(r, c) {
  const v = boardState[r][c];
  if (!v) return { moves: [], captures: [] };

  const dirs = directionsFor(v);
  const moves = [];
  const captures = [];

  dirs.forEach(([dr, dc]) => {
    const r1 = r + dr, c1 = c + dc;         // one step
    const r2 = r + 2 * dr, c2 = c + 2 * dc; // jump landing

    // normal move
    if (inBounds(r1, c1) && isDark(r1, c1) && boardState[r1][c1] === null) {
      moves.push([r1, c1]);
    }
    // capture move
    if (inBounds(r2, c2) && isDark(r2, c2) && boardState[r2][c2] === null) {
      const mid = boardState[r1]?.[c1] ?? null;
      if (mid && ownerOf(mid) !== ownerOf(v)) {
        captures.push({ to: [r2, c2], remove: [r1, c1] });
      }
    }
  });

  return { moves, captures };
}

// Try to move selected piece to target
function tryMove(fr, fc, tr, tc) {
  const v = boardState[fr][fc];
  if (!v) return;

  const { moves, captures } = getLegalMoves(fr, fc);

  // If chaining captures, only capture targets are allowed
  const onlyCaptures = inCaptureChain;
  const isCaptureTarget = captures.some(c => c.to[0] === tr && c.to[1] === tc);
  const isMoveTarget = moves.some(m => m[0] === tr && m[1] === tc);

  if (onlyCaptures && !isCaptureTarget) {
    setStatus('You must continue capturing with this piece.');
    return;
  }
  if (!(isCaptureTarget || isMoveTarget)) {
    setStatus('That is not a legal destination for this piece.');
    return;
  }

  // Perform the move
  let didCapture = false;
  if (isCaptureTarget) {
    const cap = captures.find(c => c.to[0] === tr && c.to[1] === tc);
    const [rr, cc] = cap.remove;
    boardState[rr][cc] = null;
    didCapture = true;
  }

  boardState[tr][tc] = v;
  boardState[fr][fc] = null;

  // King on far side
  if (!isKing(v)) {
    if (isRed(v) && tr === 0) boardState[tr][tc] = 'RK';
    if (isBlack(v) && tr === ROWS - 1) boardState[tr][tc] = 'BK';
  }

  renderPieces();

  // If captured, check for another capture from the new square
  if (didCapture) {
    const { captures: moreCaps } = getLegalMoves(tr, tc);
    if (moreCaps.length > 0) {
      selected = { row: tr, col: tc };
      inCaptureChain = true;
      showHintsForSelected(true); // show capture hints only
      setStatus(nameOf(currentPlayer) + ': you can capture again with the same piece.');
      return;
    }
  }

  // End turn, no more captures
  clearHighlights();
  selected = null;
  inCaptureChain = false;
  currentPlayer = currentPlayer === 'R' ? 'B' : 'R';
  setStatus(nameOf(currentPlayer) + ' to move.');
}

// Show hints for the selected piece
function showHintsForSelected(captureOnly = false) {
  clearHighlights();
  if (!selected) return;

  const { row, col } = selected;
  const { moves, captures } = getLegalMoves(row, col);

  // Show ring on selected piece
  const pieceEl = getSquareEl(row, col).querySelector('.piece');
  if (pieceEl) pieceEl.classList.add('selected');

  // Prefer capture hints if any exist, or if in capture chain
  const showCaps = captureOnly || captures.length > 0 || inCaptureChain;

  if (showCaps) {
    captures.forEach(({ to: [r, c] }) => {
      getSquareEl(r, c).classList.add('hint-capture');
    });
  } else {
    moves.forEach(([r, c]) => {
      getSquareEl(r, c).classList.add('hint-move');
    });
  }
}

/* ===== Helpers ===== */
function isDark(r, c) { return (r + c) % 2 === 1; }
function inBounds(r, c) { return r >= 0 && r < ROWS && c >= 0 && c < COLS; }
function ownerOf(v) { return v.startsWith('R') ? 'R' : 'B'; }
function isRed(v) { return ownerOf(v) === 'R'; }
function isBlack(v) { return ownerOf(v) === 'B'; }
function isKing(v) { return v.endsWith('K'); }
function nameOf(p) { return p === 'R' ? 'Red' : 'Black'; }
function getSquareEl(r, c) { return boardEl.children[r * COLS + c]; }

function directionsFor(v) {
  if (isKing(v)) return [[-1,-1], [-1,1], [1,-1], [1,1]];
  if (isRed(v))  return [[-1,-1], [-1, 1]];  // up
  return [[1,-1], [1, 1]];                   // down for black
}

function clearHighlights() {
  document.querySelectorAll('.piece.selected').forEach(p => p.classList.remove('selected'));
  document.querySelectorAll('.hint-move').forEach(s => s.classList.remove('hint-move'));
  document.querySelectorAll('.hint-capture').forEach(s => s.classList.remove('hint-capture'));
}

function setStatus(msg) { statusEl.textContent = msg; }

/* Reset and first load */
resetBtn.addEventListener('click', () => {
  buildBoard();
  initPieces();
});
buildBoard();
initPieces();
