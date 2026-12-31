(() => {
  // effects.js
  function boardEffects(enabled) {
    let context;
    function unlock() {
      if (!enabled() || !window.AudioContext) return;
      try {
        context ??= new AudioContext();
        if (context.state === "suspended") context.resume().catch(() => {
        });
      } catch {
      }
    }
    for (const event of ["pointerdown", "keydown"]) window.addEventListener(event, unlock, { capture: true, passive: true });
    return (kind) => {
      if (!enabled()) return;
      unlock();
      if (!context) return;
      const [start, end, duration, type] = {
        success: [530, 1120, 0.19, "sine"],
        wrong: [230, 105, 0.22, "triangle"],
        timeout: [840, 185, 0.68, "sine"]
      }[kind];
      const t = context.currentTime, osc = context.createOscillator(), gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(start, t);
      osc.frequency.exponentialRampToValueAtTime(end, t + duration);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.15, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(1e-4, t + duration);
      osc.connect(gain).connect(context.destination);
      osc.start(t);
      osc.stop(t + duration);
    };
  }
  function premoveSound(enabled) {
    const key = "premoveClip";
    const input2 = document.getElementById("clipInput"), status = document.getElementById("clipStatus");
    const reset = document.getElementById("clipReset");
    let audio2;
    function select(clip) {
      audio2?.pause();
      audio2 = new Audio(clip?.src || "insights-sounds/Move.mp3");
      audio2.preload = "auto";
      if (!clip) {
        audio2.volume = 0.48;
        audio2.preservesPitch = false;
        audio2.playbackRate = 1.45;
      }
      reset.disabled = !clip;
      status.textContent = (clip?.name || "Soft piece tap") + " \xB7 Saved in this browser only";
    }
    function play2() {
      if (!enabled()) return;
      audio2.currentTime = 0;
      audio2.play().catch(() => {
      });
    }
    select(JSON.parse(localStorage.getItem(key) || "null"));
    document.getElementById("clipPreview").onclick = play2;
    reset.onclick = () => {
      localStorage.removeItem(key);
      select(null);
      play2();
    };
    input2.onchange = async () => {
      const file = input2.files[0];
      if (!file) return;
      input2.value = "";
      if (file.size > 512 * 1024) {
        status.textContent = "Choose a clip under 512 KB.";
        return;
      }
      input2.disabled = reset.disabled = true;
      try {
        const src = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const probe = new Audio();
        await new Promise((resolve, reject) => {
          probe.onloadedmetadata = resolve;
          probe.onerror = reject;
          probe.src = src;
        });
        if (!(probe.duration > 0 && probe.duration <= 2)) {
          status.textContent = "Choose a sound up to two seconds long.";
          return;
        }
        const clip = { src, name: file.name };
        localStorage.setItem(key, JSON.stringify(clip));
        select(clip);
        play2();
      } catch {
        status.textContent = "Could not save the clip. Try a short MP3 or WAV file.";
      } finally {
        input2.disabled = false;
        reset.disabled = !localStorage.getItem(key);
      }
    };
    return play2;
  }

  // node_modules/@badrap/result/dist/mjs/index.mjs
  var _Result = class {
    unwrap(ok, err) {
      const r = this._chain((value) => Result.ok(ok ? ok(value) : value), (error) => err ? Result.ok(err(error)) : Result.err(error));
      if (r.isErr) {
        throw r.error;
      }
      return r.value;
    }
    map(ok, err) {
      return this._chain((value) => Result.ok(ok(value)), (error) => Result.err(err ? err(error) : error));
    }
    chain(ok, err) {
      return this._chain(ok, err !== null && err !== void 0 ? err : ((error) => Result.err(error)));
    }
  };
  var _Ok = class extends _Result {
    constructor(value) {
      super();
      this.value = value;
      this.isOk = true;
      this.isErr = false;
    }
    _chain(ok, _err) {
      return ok(this.value);
    }
  };
  var _Err = class extends _Result {
    constructor(error) {
      super();
      this.error = error;
      this.isOk = false;
      this.isErr = true;
    }
    _chain(_ok, err) {
      return err(this.error);
    }
  };
  var Result;
  (function(Result2) {
    function ok(value) {
      return new _Ok(value);
    }
    Result2.ok = ok;
    function err(error) {
      return new _Err(error || new Error());
    }
    Result2.err = err;
    function all(obj) {
      if (Array.isArray(obj)) {
        const res2 = [];
        for (let i = 0; i < obj.length; i++) {
          const item = obj[i];
          if (item.isErr) {
            return item;
          }
          res2.push(item.value);
        }
        return Result2.ok(res2);
      }
      const res = {};
      const keys2 = Object.keys(obj);
      for (let i = 0; i < keys2.length; i++) {
        const item = obj[keys2[i]];
        if (item.isErr) {
          return item;
        }
        res[keys2[i]] = item.value;
      }
      return Result2.ok(res);
    }
    Result2.all = all;
  })(Result || (Result = {}));

  // node_modules/chessops/dist/esm/squareSet.js
  var popcnt32 = (n) => {
    n = n - (n >>> 1 & 1431655765);
    n = (n & 858993459) + (n >>> 2 & 858993459);
    return Math.imul(n + (n >>> 4) & 252645135, 16843009) >> 24;
  };
  var bswap32 = (n) => {
    n = n >>> 8 & 16711935 | (n & 16711935) << 8;
    return n >>> 16 & 65535 | (n & 65535) << 16;
  };
  var rbit32 = (n) => {
    n = n >>> 1 & 1431655765 | (n & 1431655765) << 1;
    n = n >>> 2 & 858993459 | (n & 858993459) << 2;
    n = n >>> 4 & 252645135 | (n & 252645135) << 4;
    return bswap32(n);
  };
  var SquareSet = class _SquareSet {
    constructor(lo, hi) {
      this.lo = lo | 0;
      this.hi = hi | 0;
    }
    static fromSquare(square) {
      return square >= 32 ? new _SquareSet(0, 1 << square - 32) : new _SquareSet(1 << square, 0);
    }
    static fromRank(rank) {
      return new _SquareSet(255, 0).shl64(8 * rank);
    }
    static fromFile(file) {
      return new _SquareSet(16843009 << file, 16843009 << file);
    }
    static empty() {
      return new _SquareSet(0, 0);
    }
    static full() {
      return new _SquareSet(4294967295, 4294967295);
    }
    static corners() {
      return new _SquareSet(129, 2164260864);
    }
    static center() {
      return new _SquareSet(402653184, 24);
    }
    static backranks() {
      return new _SquareSet(255, 4278190080);
    }
    static backrank(color) {
      return color === "white" ? new _SquareSet(255, 0) : new _SquareSet(0, 4278190080);
    }
    static lightSquares() {
      return new _SquareSet(1437226410, 1437226410);
    }
    static darkSquares() {
      return new _SquareSet(2857740885, 2857740885);
    }
    complement() {
      return new _SquareSet(~this.lo, ~this.hi);
    }
    xor(other) {
      return new _SquareSet(this.lo ^ other.lo, this.hi ^ other.hi);
    }
    union(other) {
      return new _SquareSet(this.lo | other.lo, this.hi | other.hi);
    }
    intersect(other) {
      return new _SquareSet(this.lo & other.lo, this.hi & other.hi);
    }
    diff(other) {
      return new _SquareSet(this.lo & ~other.lo, this.hi & ~other.hi);
    }
    intersects(other) {
      return this.intersect(other).nonEmpty();
    }
    isDisjoint(other) {
      return this.intersect(other).isEmpty();
    }
    supersetOf(other) {
      return other.diff(this).isEmpty();
    }
    subsetOf(other) {
      return this.diff(other).isEmpty();
    }
    shr64(shift) {
      if (shift >= 64)
        return _SquareSet.empty();
      if (shift >= 32)
        return new _SquareSet(this.hi >>> shift - 32, 0);
      if (shift > 0)
        return new _SquareSet(this.lo >>> shift ^ this.hi << 32 - shift, this.hi >>> shift);
      return this;
    }
    shl64(shift) {
      if (shift >= 64)
        return _SquareSet.empty();
      if (shift >= 32)
        return new _SquareSet(0, this.lo << shift - 32);
      if (shift > 0)
        return new _SquareSet(this.lo << shift, this.hi << shift ^ this.lo >>> 32 - shift);
      return this;
    }
    bswap64() {
      return new _SquareSet(bswap32(this.hi), bswap32(this.lo));
    }
    rbit64() {
      return new _SquareSet(rbit32(this.hi), rbit32(this.lo));
    }
    minus64(other) {
      const lo = this.lo - other.lo;
      const c = (lo & other.lo & 1) + (other.lo >>> 1) + (lo >>> 1) >>> 31;
      return new _SquareSet(lo, this.hi - (other.hi + c));
    }
    equals(other) {
      return this.lo === other.lo && this.hi === other.hi;
    }
    size() {
      return popcnt32(this.lo) + popcnt32(this.hi);
    }
    isEmpty() {
      return this.lo === 0 && this.hi === 0;
    }
    nonEmpty() {
      return this.lo !== 0 || this.hi !== 0;
    }
    has(square) {
      return (square >= 32 ? this.hi & 1 << square - 32 : this.lo & 1 << square) !== 0;
    }
    set(square, on) {
      return on ? this.with(square) : this.without(square);
    }
    with(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi | 1 << square - 32) : new _SquareSet(this.lo | 1 << square, this.hi);
    }
    without(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi & ~(1 << square - 32)) : new _SquareSet(this.lo & ~(1 << square), this.hi);
    }
    toggle(square) {
      return square >= 32 ? new _SquareSet(this.lo, this.hi ^ 1 << square - 32) : new _SquareSet(this.lo ^ 1 << square, this.hi);
    }
    last() {
      if (this.hi !== 0)
        return 63 - Math.clz32(this.hi);
      if (this.lo !== 0)
        return 31 - Math.clz32(this.lo);
      return;
    }
    first() {
      if (this.lo !== 0)
        return 31 - Math.clz32(this.lo & -this.lo);
      if (this.hi !== 0)
        return 63 - Math.clz32(this.hi & -this.hi);
      return;
    }
    withoutFirst() {
      if (this.lo !== 0)
        return new _SquareSet(this.lo & this.lo - 1, this.hi);
      return new _SquareSet(0, this.hi & this.hi - 1);
    }
    moreThanOne() {
      return this.hi !== 0 && this.lo !== 0 || (this.lo & this.lo - 1) !== 0 || (this.hi & this.hi - 1) !== 0;
    }
    singleSquare() {
      return this.moreThanOne() ? void 0 : this.last();
    }
    *[Symbol.iterator]() {
      let lo = this.lo;
      let hi = this.hi;
      while (lo !== 0) {
        const idx = 31 - Math.clz32(lo & -lo);
        lo ^= 1 << idx;
        yield idx;
      }
      while (hi !== 0) {
        const idx = 31 - Math.clz32(hi & -hi);
        hi ^= 1 << idx;
        yield 32 + idx;
      }
    }
    *reversed() {
      let lo = this.lo;
      let hi = this.hi;
      while (hi !== 0) {
        const idx = 31 - Math.clz32(hi);
        hi ^= 1 << idx;
        yield 32 + idx;
      }
      while (lo !== 0) {
        const idx = 31 - Math.clz32(lo);
        lo ^= 1 << idx;
        yield idx;
      }
    }
  };

  // node_modules/chessops/dist/esm/types.js
  var FILE_NAMES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  var RANK_NAMES = ["1", "2", "3", "4", "5", "6", "7", "8"];
  var COLORS = ["white", "black"];
  var ROLES = ["pawn", "knight", "bishop", "rook", "queen", "king"];
  var CASTLING_SIDES = ["a", "h"];
  var isDrop = (v) => "role" in v;

  // node_modules/chessops/dist/esm/util.js
  var defined = (v) => v !== void 0;
  var opposite = (color) => color === "white" ? "black" : "white";
  var squareRank = (square) => square >> 3;
  var squareFile = (square) => square & 7;
  var squareFromCoords = (file, rank) => 0 <= file && file < 8 && 0 <= rank && rank < 8 ? file + 8 * rank : void 0;
  var roleToChar = (role) => {
    switch (role) {
      case "pawn":
        return "p";
      case "knight":
        return "n";
      case "bishop":
        return "b";
      case "rook":
        return "r";
      case "queen":
        return "q";
      case "king":
        return "k";
    }
  };
  function charToRole(ch) {
    switch (ch.toLowerCase()) {
      case "p":
        return "pawn";
      case "n":
        return "knight";
      case "b":
        return "bishop";
      case "r":
        return "rook";
      case "q":
        return "queen";
      case "k":
        return "king";
      default:
        return;
    }
  }
  function parseSquare(str) {
    if (str.length !== 2)
      return;
    return squareFromCoords(str.charCodeAt(0) - "a".charCodeAt(0), str.charCodeAt(1) - "1".charCodeAt(0));
  }
  var makeSquare = (square) => FILE_NAMES[squareFile(square)] + RANK_NAMES[squareRank(square)];
  var parseUci = (str) => {
    if (str[1] === "@" && str.length === 4) {
      const role = charToRole(str[0]);
      const to = parseSquare(str.slice(2));
      if (role && defined(to))
        return { role, to };
    } else if (str.length === 4 || str.length === 5) {
      const from = parseSquare(str.slice(0, 2));
      const to = parseSquare(str.slice(2, 4));
      let promotion;
      if (str.length === 5) {
        promotion = charToRole(str[4]);
        if (!promotion)
          return;
      }
      if (defined(from) && defined(to))
        return { from, to, promotion };
    }
    return;
  };
  var makeUci = (move) => isDrop(move) ? `${roleToChar(move.role).toUpperCase()}@${makeSquare(move.to)}` : makeSquare(move.from) + makeSquare(move.to) + (move.promotion ? roleToChar(move.promotion) : "");
  var kingCastlesTo = (color, side2) => color === "white" ? side2 === "a" ? 2 : 6 : side2 === "a" ? 58 : 62;
  var rookCastlesTo = (color, side2) => color === "white" ? side2 === "a" ? 3 : 5 : side2 === "a" ? 59 : 61;

  // node_modules/chessops/dist/esm/attacks.js
  var computeRange = (square, deltas) => {
    let range = SquareSet.empty();
    for (const delta of deltas) {
      const sq = square + delta;
      if (0 <= sq && sq < 64 && Math.abs(squareFile(square) - squareFile(sq)) <= 2) {
        range = range.with(sq);
      }
    }
    return range;
  };
  var tabulate = (f) => {
    const table = [];
    for (let square = 0; square < 64; square++)
      table[square] = f(square);
    return table;
  };
  var KING_ATTACKS = tabulate((sq) => computeRange(sq, [-9, -8, -7, -1, 1, 7, 8, 9]));
  var KNIGHT_ATTACKS = tabulate((sq) => computeRange(sq, [-17, -15, -10, -6, 6, 10, 15, 17]));
  var PAWN_ATTACKS = {
    white: tabulate((sq) => computeRange(sq, [7, 9])),
    black: tabulate((sq) => computeRange(sq, [-7, -9]))
  };
  var kingAttacks = (square) => KING_ATTACKS[square];
  var knightAttacks = (square) => KNIGHT_ATTACKS[square];
  var pawnAttacks = (color, square) => PAWN_ATTACKS[color][square];
  var FILE_RANGE = tabulate((sq) => SquareSet.fromFile(squareFile(sq)).without(sq));
  var RANK_RANGE = tabulate((sq) => SquareSet.fromRank(squareRank(sq)).without(sq));
  var DIAG_RANGE = tabulate((sq) => {
    const diag = new SquareSet(134480385, 2151686160);
    const shift = 8 * (squareRank(sq) - squareFile(sq));
    return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
  });
  var ANTI_DIAG_RANGE = tabulate((sq) => {
    const diag = new SquareSet(270549120, 16909320);
    const shift = 8 * (squareRank(sq) + squareFile(sq) - 7);
    return (shift >= 0 ? diag.shl64(shift) : diag.shr64(-shift)).without(sq);
  });
  var hyperbola = (bit, range, occupied) => {
    let forward = occupied.intersect(range);
    let reverse = forward.bswap64();
    forward = forward.minus64(bit);
    reverse = reverse.minus64(bit.bswap64());
    return forward.xor(reverse.bswap64()).intersect(range);
  };
  var fileAttacks = (square, occupied) => hyperbola(SquareSet.fromSquare(square), FILE_RANGE[square], occupied);
  var rankAttacks = (square, occupied) => {
    const range = RANK_RANGE[square];
    let forward = occupied.intersect(range);
    let reverse = forward.rbit64();
    forward = forward.minus64(SquareSet.fromSquare(square));
    reverse = reverse.minus64(SquareSet.fromSquare(63 - square));
    return forward.xor(reverse.rbit64()).intersect(range);
  };
  var bishopAttacks = (square, occupied) => {
    const bit = SquareSet.fromSquare(square);
    return hyperbola(bit, DIAG_RANGE[square], occupied).xor(hyperbola(bit, ANTI_DIAG_RANGE[square], occupied));
  };
  var rookAttacks = (square, occupied) => fileAttacks(square, occupied).xor(rankAttacks(square, occupied));
  var queenAttacks = (square, occupied) => bishopAttacks(square, occupied).xor(rookAttacks(square, occupied));
  var attacks = (piece, square, occupied) => {
    switch (piece.role) {
      case "pawn":
        return pawnAttacks(piece.color, square);
      case "knight":
        return knightAttacks(square);
      case "bishop":
        return bishopAttacks(square, occupied);
      case "rook":
        return rookAttacks(square, occupied);
      case "queen":
        return queenAttacks(square, occupied);
      case "king":
        return kingAttacks(square);
    }
  };
  var ray = (a, b) => {
    const other = SquareSet.fromSquare(b);
    if (RANK_RANGE[a].intersects(other))
      return RANK_RANGE[a].with(a);
    if (ANTI_DIAG_RANGE[a].intersects(other))
      return ANTI_DIAG_RANGE[a].with(a);
    if (DIAG_RANGE[a].intersects(other))
      return DIAG_RANGE[a].with(a);
    if (FILE_RANGE[a].intersects(other))
      return FILE_RANGE[a].with(a);
    return SquareSet.empty();
  };
  var between = (a, b) => ray(a, b).intersect(SquareSet.full().shl64(a).xor(SquareSet.full().shl64(b))).withoutFirst();

  // node_modules/chessops/dist/esm/board.js
  var Board = class _Board {
    constructor() {
    }
    static default() {
      const board2 = new _Board();
      board2.reset();
      return board2;
    }
    /**
     * Resets all pieces to the default starting position for standard chess.
     */
    reset() {
      this.occupied = new SquareSet(65535, 4294901760);
      this.promoted = SquareSet.empty();
      this.white = new SquareSet(65535, 0);
      this.black = new SquareSet(0, 4294901760);
      this.pawn = new SquareSet(65280, 16711680);
      this.knight = new SquareSet(66, 1107296256);
      this.bishop = new SquareSet(36, 603979776);
      this.rook = new SquareSet(129, 2164260864);
      this.queen = new SquareSet(8, 134217728);
      this.king = new SquareSet(16, 268435456);
    }
    static empty() {
      const board2 = new _Board();
      board2.clear();
      return board2;
    }
    clear() {
      this.occupied = SquareSet.empty();
      this.promoted = SquareSet.empty();
      for (const color of COLORS)
        this[color] = SquareSet.empty();
      for (const role of ROLES)
        this[role] = SquareSet.empty();
    }
    clone() {
      const board2 = new _Board();
      board2.occupied = this.occupied;
      board2.promoted = this.promoted;
      for (const color of COLORS)
        board2[color] = this[color];
      for (const role of ROLES)
        board2[role] = this[role];
      return board2;
    }
    getColor(square) {
      if (this.white.has(square))
        return "white";
      if (this.black.has(square))
        return "black";
      return;
    }
    getRole(square) {
      for (const role of ROLES) {
        if (this[role].has(square))
          return role;
      }
      return;
    }
    get(square) {
      const color = this.getColor(square);
      if (!color)
        return;
      const role = this.getRole(square);
      const promoted = this.promoted.has(square);
      return { color, role, promoted };
    }
    /**
     * Removes and returns the piece from the given `square`, if any.
     */
    take(square) {
      const piece = this.get(square);
      if (piece) {
        this.occupied = this.occupied.without(square);
        this[piece.color] = this[piece.color].without(square);
        this[piece.role] = this[piece.role].without(square);
        if (piece.promoted)
          this.promoted = this.promoted.without(square);
      }
      return piece;
    }
    /**
     * Put `piece` onto `square`, potentially replacing an existing piece.
     * Returns the existing piece, if any.
     */
    set(square, piece) {
      const old = this.take(square);
      this.occupied = this.occupied.with(square);
      this[piece.color] = this[piece.color].with(square);
      this[piece.role] = this[piece.role].with(square);
      if (piece.promoted)
        this.promoted = this.promoted.with(square);
      return old;
    }
    has(square) {
      return this.occupied.has(square);
    }
    *[Symbol.iterator]() {
      for (const square of this.occupied) {
        yield [square, this.get(square)];
      }
    }
    pieces(color, role) {
      return this[color].intersect(this[role]);
    }
    rooksAndQueens() {
      return this.rook.union(this.queen);
    }
    bishopsAndQueens() {
      return this.bishop.union(this.queen);
    }
    steppers() {
      return this.knight.union(this.pawn).union(this.king);
    }
    sliders() {
      return this.bishop.union(this.rook).union(this.queen);
    }
    /**
     * Finds the unique king of the given `color`, if any.
     */
    kingOf(color) {
      return this.pieces(color, "king").singleSquare();
    }
  };

  // node_modules/chessops/dist/esm/chess.js
  var IllegalSetup;
  (function(IllegalSetup2) {
    IllegalSetup2["Empty"] = "ERR_EMPTY";
    IllegalSetup2["OppositeCheck"] = "ERR_OPPOSITE_CHECK";
    IllegalSetup2["PawnsOnBackrank"] = "ERR_PAWNS_ON_BACKRANK";
    IllegalSetup2["Kings"] = "ERR_KINGS";
    IllegalSetup2["Variant"] = "ERR_VARIANT";
  })(IllegalSetup || (IllegalSetup = {}));
  var PositionError = class extends Error {
  };
  var attacksTo = (square, attacker, board2, occupied) => board2[attacker].intersect(rookAttacks(square, occupied).intersect(board2.rooksAndQueens()).union(bishopAttacks(square, occupied).intersect(board2.bishopsAndQueens())).union(knightAttacks(square).intersect(board2.knight)).union(kingAttacks(square).intersect(board2.king)).union(pawnAttacks(opposite(attacker), square).intersect(board2.pawn)));
  var Castles = class _Castles {
    constructor() {
    }
    static default() {
      const castles = new _Castles();
      castles.castlingRights = SquareSet.corners();
      castles.rook = {
        white: { a: 0, h: 7 },
        black: { a: 56, h: 63 }
      };
      castles.path = {
        white: { a: new SquareSet(14, 0), h: new SquareSet(96, 0) },
        black: { a: new SquareSet(0, 234881024), h: new SquareSet(0, 1610612736) }
      };
      return castles;
    }
    static empty() {
      const castles = new _Castles();
      castles.castlingRights = SquareSet.empty();
      castles.rook = {
        white: { a: void 0, h: void 0 },
        black: { a: void 0, h: void 0 }
      };
      castles.path = {
        white: { a: SquareSet.empty(), h: SquareSet.empty() },
        black: { a: SquareSet.empty(), h: SquareSet.empty() }
      };
      return castles;
    }
    clone() {
      const castles = new _Castles();
      castles.castlingRights = this.castlingRights;
      castles.rook = {
        white: { a: this.rook.white.a, h: this.rook.white.h },
        black: { a: this.rook.black.a, h: this.rook.black.h }
      };
      castles.path = {
        white: { a: this.path.white.a, h: this.path.white.h },
        black: { a: this.path.black.a, h: this.path.black.h }
      };
      return castles;
    }
    add(color, side2, king, rook) {
      const kingTo = kingCastlesTo(color, side2);
      const rookTo = rookCastlesTo(color, side2);
      this.castlingRights = this.castlingRights.with(rook);
      this.rook[color][side2] = rook;
      this.path[color][side2] = between(rook, rookTo).with(rookTo).union(between(king, kingTo).with(kingTo)).without(king).without(rook);
    }
    static fromSetup(setup2) {
      const castles = _Castles.empty();
      const rooks = setup2.castlingRights.intersect(setup2.board.rook);
      for (const color of COLORS) {
        const backrank = SquareSet.backrank(color);
        const king = setup2.board.kingOf(color);
        if (!defined(king) || !backrank.has(king))
          continue;
        const side2 = rooks.intersect(setup2.board[color]).intersect(backrank);
        const aSide = side2.first();
        if (defined(aSide) && aSide < king)
          castles.add(color, "a", king, aSide);
        const hSide = side2.last();
        if (defined(hSide) && king < hSide)
          castles.add(color, "h", king, hSide);
      }
      return castles;
    }
    discardRook(square) {
      if (this.castlingRights.has(square)) {
        this.castlingRights = this.castlingRights.without(square);
        for (const color of COLORS) {
          for (const side2 of CASTLING_SIDES) {
            if (this.rook[color][side2] === square)
              this.rook[color][side2] = void 0;
          }
        }
      }
    }
    discardColor(color) {
      this.castlingRights = this.castlingRights.diff(SquareSet.backrank(color));
      this.rook[color].a = void 0;
      this.rook[color].h = void 0;
    }
  };
  var Position = class {
    constructor(rules) {
      this.rules = rules;
    }
    reset() {
      this.board = Board.default();
      this.pockets = void 0;
      this.turn = "white";
      this.castles = Castles.default();
      this.epSquare = void 0;
      this.remainingChecks = void 0;
      this.halfmoves = 0;
      this.fullmoves = 1;
    }
    setupUnchecked(setup2) {
      this.board = setup2.board.clone();
      this.board.promoted = SquareSet.empty();
      this.pockets = void 0;
      this.turn = setup2.turn;
      this.castles = Castles.fromSetup(setup2);
      this.epSquare = validEpSquare(this, setup2.epSquare);
      this.remainingChecks = void 0;
      this.halfmoves = setup2.halfmoves;
      this.fullmoves = setup2.fullmoves;
    }
    // When subclassing overwrite at least:
    //
    // - static default()
    // - static fromSetup()
    // - static clone()
    //
    // - dests()
    // - isVariantEnd()
    // - variantOutcome()
    // - hasInsufficientMaterial()
    // - isStandardMaterial()
    kingAttackers(square, attacker, occupied) {
      return attacksTo(square, attacker, this.board, occupied);
    }
    playCaptureAt(square, captured) {
      this.halfmoves = 0;
      if (captured.role === "rook")
        this.castles.discardRook(square);
      if (this.pockets)
        this.pockets[opposite(captured.color)][captured.promoted ? "pawn" : captured.role]++;
    }
    ctx() {
      const variantEnd = this.isVariantEnd();
      const king = this.board.kingOf(this.turn);
      if (!defined(king)) {
        return { king, blockers: SquareSet.empty(), checkers: SquareSet.empty(), variantEnd, mustCapture: false };
      }
      const snipers = rookAttacks(king, SquareSet.empty()).intersect(this.board.rooksAndQueens()).union(bishopAttacks(king, SquareSet.empty()).intersect(this.board.bishopsAndQueens())).intersect(this.board[opposite(this.turn)]);
      let blockers = SquareSet.empty();
      for (const sniper of snipers) {
        const b = between(king, sniper).intersect(this.board.occupied);
        if (!b.moreThanOne())
          blockers = blockers.union(b);
      }
      const checkers = this.kingAttackers(king, opposite(this.turn), this.board.occupied);
      return {
        king,
        blockers,
        checkers,
        variantEnd,
        mustCapture: false
      };
    }
    clone() {
      var _a, _b;
      const pos = new this.constructor();
      pos.board = this.board.clone();
      pos.pockets = (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone();
      pos.turn = this.turn;
      pos.castles = this.castles.clone();
      pos.epSquare = this.epSquare;
      pos.remainingChecks = (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone();
      pos.halfmoves = this.halfmoves;
      pos.fullmoves = this.fullmoves;
      return pos;
    }
    validate() {
      if (this.board.occupied.isEmpty())
        return Result.err(new PositionError(IllegalSetup.Empty));
      if (this.board.king.size() !== 2)
        return Result.err(new PositionError(IllegalSetup.Kings));
      if (!defined(this.board.kingOf(this.turn)))
        return Result.err(new PositionError(IllegalSetup.Kings));
      const otherKing = this.board.kingOf(opposite(this.turn));
      if (!defined(otherKing))
        return Result.err(new PositionError(IllegalSetup.Kings));
      if (this.kingAttackers(otherKing, this.turn, this.board.occupied).nonEmpty()) {
        return Result.err(new PositionError(IllegalSetup.OppositeCheck));
      }
      if (SquareSet.backranks().intersects(this.board.pawn)) {
        return Result.err(new PositionError(IllegalSetup.PawnsOnBackrank));
      }
      return Result.ok(void 0);
    }
    dropDests(_ctx) {
      return SquareSet.empty();
    }
    dests(square, ctx) {
      ctx = ctx || this.ctx();
      if (ctx.variantEnd)
        return SquareSet.empty();
      const piece = this.board.get(square);
      if (!piece || piece.color !== this.turn)
        return SquareSet.empty();
      let pseudo, legal;
      if (piece.role === "pawn") {
        pseudo = pawnAttacks(this.turn, square).intersect(this.board[opposite(this.turn)]);
        const delta = this.turn === "white" ? 8 : -8;
        const step = square + delta;
        if (0 <= step && step < 64 && !this.board.occupied.has(step)) {
          pseudo = pseudo.with(step);
          const canDoubleStep = this.turn === "white" ? square < 16 : square >= 64 - 16;
          const doubleStep = step + delta;
          if (canDoubleStep && !this.board.occupied.has(doubleStep)) {
            pseudo = pseudo.with(doubleStep);
          }
        }
        if (defined(this.epSquare) && canCaptureEp(this, square, ctx)) {
          legal = SquareSet.fromSquare(this.epSquare);
        }
      } else if (piece.role === "bishop")
        pseudo = bishopAttacks(square, this.board.occupied);
      else if (piece.role === "knight")
        pseudo = knightAttacks(square);
      else if (piece.role === "rook")
        pseudo = rookAttacks(square, this.board.occupied);
      else if (piece.role === "queen")
        pseudo = queenAttacks(square, this.board.occupied);
      else
        pseudo = kingAttacks(square);
      pseudo = pseudo.diff(this.board[this.turn]);
      if (defined(ctx.king)) {
        if (piece.role === "king") {
          const occ = this.board.occupied.without(square);
          for (const to of pseudo) {
            if (this.kingAttackers(to, opposite(this.turn), occ).nonEmpty())
              pseudo = pseudo.without(to);
          }
          return pseudo.union(castlingDest(this, "a", ctx)).union(castlingDest(this, "h", ctx));
        }
        if (ctx.checkers.nonEmpty()) {
          const checker = ctx.checkers.singleSquare();
          if (!defined(checker))
            return SquareSet.empty();
          pseudo = pseudo.intersect(between(checker, ctx.king).with(checker));
        }
        if (ctx.blockers.has(square))
          pseudo = pseudo.intersect(ray(square, ctx.king));
      }
      if (legal)
        pseudo = pseudo.union(legal);
      return pseudo;
    }
    isVariantEnd() {
      return false;
    }
    variantOutcome(_ctx) {
      return;
    }
    hasInsufficientMaterial(color) {
      if (this.board[color].intersect(this.board.pawn.union(this.board.rooksAndQueens())).nonEmpty())
        return false;
      if (this.board[color].intersects(this.board.knight)) {
        return this.board[color].size() <= 2 && this.board[opposite(color)].diff(this.board.king).diff(this.board.queen).isEmpty();
      }
      if (this.board[color].intersects(this.board.bishop)) {
        const sameColor = !this.board.bishop.intersects(SquareSet.darkSquares()) || !this.board.bishop.intersects(SquareSet.lightSquares());
        return sameColor && this.board.pawn.isEmpty() && this.board.knight.isEmpty();
      }
      return true;
    }
    // The following should be identical in all subclasses
    toSetup() {
      var _a, _b;
      return {
        board: this.board.clone(),
        pockets: (_a = this.pockets) === null || _a === void 0 ? void 0 : _a.clone(),
        turn: this.turn,
        castlingRights: this.castles.castlingRights,
        epSquare: legalEpSquare(this),
        remainingChecks: (_b = this.remainingChecks) === null || _b === void 0 ? void 0 : _b.clone(),
        halfmoves: Math.min(this.halfmoves, 150),
        fullmoves: Math.min(Math.max(this.fullmoves, 1), 9999)
      };
    }
    isInsufficientMaterial() {
      return COLORS.every((color) => this.hasInsufficientMaterial(color));
    }
    hasDests(ctx) {
      ctx = ctx || this.ctx();
      for (const square of this.board[this.turn]) {
        if (this.dests(square, ctx).nonEmpty())
          return true;
      }
      return this.dropDests(ctx).nonEmpty();
    }
    isLegal(move, ctx) {
      if (isDrop(move)) {
        if (!this.pockets || this.pockets[this.turn][move.role] <= 0)
          return false;
        if (move.role === "pawn" && SquareSet.backranks().has(move.to))
          return false;
        return this.dropDests(ctx).has(move.to);
      } else {
        if (move.promotion === "pawn")
          return false;
        if (move.promotion === "king" && this.rules !== "antichess")
          return false;
        if (!!move.promotion !== (this.board.pawn.has(move.from) && SquareSet.backranks().has(move.to)))
          return false;
        const dests = this.dests(move.from, ctx);
        return dests.has(move.to) || dests.has(normalizeMove(this, move).to);
      }
    }
    isCheck() {
      const king = this.board.kingOf(this.turn);
      return defined(king) && this.kingAttackers(king, opposite(this.turn), this.board.occupied).nonEmpty();
    }
    isEnd(ctx) {
      if (ctx ? ctx.variantEnd : this.isVariantEnd())
        return true;
      return this.isInsufficientMaterial() || !this.hasDests(ctx);
    }
    isCheckmate(ctx) {
      ctx = ctx || this.ctx();
      return !ctx.variantEnd && ctx.checkers.nonEmpty() && !this.hasDests(ctx);
    }
    isStalemate(ctx) {
      ctx = ctx || this.ctx();
      return !ctx.variantEnd && ctx.checkers.isEmpty() && !this.hasDests(ctx);
    }
    outcome(ctx) {
      const variantOutcome = this.variantOutcome(ctx);
      if (variantOutcome)
        return variantOutcome;
      ctx = ctx || this.ctx();
      if (this.isCheckmate(ctx))
        return { winner: opposite(this.turn) };
      else if (this.isInsufficientMaterial() || this.isStalemate(ctx))
        return { winner: void 0 };
      else
        return;
    }
    allDests(ctx) {
      ctx = ctx || this.ctx();
      const d = /* @__PURE__ */ new Map();
      if (ctx.variantEnd)
        return d;
      for (const square of this.board[this.turn]) {
        d.set(square, this.dests(square, ctx));
      }
      return d;
    }
    play(move) {
      const turn = this.turn;
      const epSquare = this.epSquare;
      const castling = castlingSide(this, move);
      this.epSquare = void 0;
      this.halfmoves += 1;
      if (turn === "black")
        this.fullmoves += 1;
      this.turn = opposite(turn);
      if (isDrop(move)) {
        this.board.set(move.to, { role: move.role, color: turn });
        if (this.pockets)
          this.pockets[turn][move.role]--;
        if (move.role === "pawn")
          this.halfmoves = 0;
      } else {
        const piece = this.board.take(move.from);
        if (!piece)
          return;
        let epCapture;
        if (piece.role === "pawn") {
          this.halfmoves = 0;
          if (move.to === epSquare) {
            epCapture = this.board.take(move.to + (turn === "white" ? -8 : 8));
          }
          const delta = move.from - move.to;
          if (Math.abs(delta) === 16 && 8 <= move.from && move.from <= 55) {
            this.epSquare = move.from + move.to >> 1;
          }
          if (move.promotion) {
            piece.role = move.promotion;
            piece.promoted = !!this.pockets;
          }
        } else if (piece.role === "rook") {
          this.castles.discardRook(move.from);
        } else if (piece.role === "king") {
          if (castling) {
            const rookFrom = this.castles.rook[turn][castling];
            if (defined(rookFrom)) {
              const rook = this.board.take(rookFrom);
              this.board.set(kingCastlesTo(turn, castling), piece);
              if (rook)
                this.board.set(rookCastlesTo(turn, castling), rook);
            }
          }
          this.castles.discardColor(turn);
        }
        if (!castling) {
          const capture = this.board.set(move.to, piece) || epCapture;
          if (capture)
            this.playCaptureAt(move.to, capture);
        }
      }
      if (this.remainingChecks) {
        if (this.isCheck())
          this.remainingChecks[turn] = Math.max(this.remainingChecks[turn] - 1, 0);
      }
    }
  };
  var Chess = class extends Position {
    constructor() {
      super("chess");
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
  };
  var validEpSquare = (pos, square) => {
    if (!defined(square))
      return;
    const epRank = pos.turn === "white" ? 5 : 2;
    const forward = pos.turn === "white" ? 8 : -8;
    if (squareRank(square) !== epRank)
      return;
    if (pos.board.occupied.has(square + forward))
      return;
    const pawn = square - forward;
    if (!pos.board.pawn.has(pawn) || !pos.board[opposite(pos.turn)].has(pawn))
      return;
    return square;
  };
  var legalEpSquare = (pos) => {
    if (!defined(pos.epSquare))
      return;
    const ctx = pos.ctx();
    const ourPawns = pos.board.pieces(pos.turn, "pawn");
    const candidates = ourPawns.intersect(pawnAttacks(opposite(pos.turn), pos.epSquare));
    for (const candidate of candidates) {
      if (pos.dests(candidate, ctx).has(pos.epSquare))
        return pos.epSquare;
    }
    return;
  };
  var canCaptureEp = (pos, pawnFrom, ctx) => {
    if (!defined(pos.epSquare))
      return false;
    if (!pawnAttacks(pos.turn, pawnFrom).has(pos.epSquare))
      return false;
    if (!defined(ctx.king))
      return true;
    const delta = pos.turn === "white" ? 8 : -8;
    const captured = pos.epSquare - delta;
    return pos.kingAttackers(ctx.king, opposite(pos.turn), pos.board.occupied.toggle(pawnFrom).toggle(captured).with(pos.epSquare)).without(captured).isEmpty();
  };
  var castlingDest = (pos, side2, ctx) => {
    if (!defined(ctx.king) || ctx.checkers.nonEmpty())
      return SquareSet.empty();
    const rook = pos.castles.rook[pos.turn][side2];
    if (!defined(rook))
      return SquareSet.empty();
    if (pos.castles.path[pos.turn][side2].intersects(pos.board.occupied))
      return SquareSet.empty();
    const kingTo = kingCastlesTo(pos.turn, side2);
    const kingPath = between(ctx.king, kingTo);
    const occ = pos.board.occupied.without(ctx.king);
    for (const sq of kingPath) {
      if (pos.kingAttackers(sq, opposite(pos.turn), occ).nonEmpty())
        return SquareSet.empty();
    }
    const rookTo = rookCastlesTo(pos.turn, side2);
    const after = pos.board.occupied.toggle(ctx.king).toggle(rook).toggle(rookTo);
    if (pos.kingAttackers(kingTo, opposite(pos.turn), after).nonEmpty())
      return SquareSet.empty();
    return SquareSet.fromSquare(rook);
  };
  var pseudoDests = (pos, square, ctx) => {
    if (ctx.variantEnd)
      return SquareSet.empty();
    const piece = pos.board.get(square);
    if (!piece || piece.color !== pos.turn)
      return SquareSet.empty();
    let pseudo = attacks(piece, square, pos.board.occupied);
    if (piece.role === "pawn") {
      let captureTargets = pos.board[opposite(pos.turn)];
      if (defined(pos.epSquare))
        captureTargets = captureTargets.with(pos.epSquare);
      pseudo = pseudo.intersect(captureTargets);
      const delta = pos.turn === "white" ? 8 : -8;
      const step = square + delta;
      if (0 <= step && step < 64 && !pos.board.occupied.has(step)) {
        pseudo = pseudo.with(step);
        const canDoubleStep = pos.turn === "white" ? square < 16 : square >= 64 - 16;
        const doubleStep = step + delta;
        if (canDoubleStep && !pos.board.occupied.has(doubleStep)) {
          pseudo = pseudo.with(doubleStep);
        }
      }
      return pseudo;
    } else {
      pseudo = pseudo.diff(pos.board[pos.turn]);
    }
    if (square === ctx.king)
      return pseudo.union(castlingDest(pos, "a", ctx)).union(castlingDest(pos, "h", ctx));
    else
      return pseudo;
  };
  var castlingSide = (pos, move) => {
    if (isDrop(move))
      return;
    const delta = move.to - move.from;
    if (Math.abs(delta) !== 2 && !pos.board[pos.turn].has(move.to))
      return;
    if (!pos.board.king.has(move.from))
      return;
    return delta > 0 ? "h" : "a";
  };
  var normalizeMove = (pos, move) => {
    const side2 = castlingSide(pos, move);
    if (!side2)
      return move;
    const rookFrom = pos.castles.rook[pos.turn][side2];
    return {
      from: move.from,
      to: defined(rookFrom) ? rookFrom : move.to
    };
  };

  // controls.js
  function keyboard(host, enabled, submit) {
    const form = document.createElement("form");
    form.className = "notation";
    form.innerHTML = '<input aria-label="Enter move" placeholder="Type e4, Nf3 or e2e4" maxlength="12" autocomplete="off" autocapitalize="off" spellcheck="false"><button>Move</button><small role="status"></small>';
    const input2 = form.firstChild, status = form.lastChild;
    host.append(form);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!enabled() || !submit(input2.value.trim().replaceAll("0", "O"))) {
        status.textContent = "Check the move";
        input2.select();
        return;
      }
      status.textContent = "";
      input2.value = "";
      input2.blur();
    };
    input2.oninput = () => status.textContent = "";
    const key = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || !enabled() || form.hidden) return;
      if (e.target === input2 && e.key === "Escape") {
        input2.value = "";
        input2.blur();
        status.textContent = "";
        e.stopPropagation();
        return;
      }
      if (e.target.closest("input,textarea,select,[contenteditable]") || document.querySelector("dialog[open]:not(:has(.notation))")) return;
      if (/^[a-hknoqr0]$/i.test(e.key)) {
        e.preventDefault();
        input2.focus({ preventScroll: true });
        input2.value = e.key;
        status.textContent = "";
      }
    };
    document.addEventListener("keydown", key, true);
    return { form, destroy() {
      document.removeEventListener("keydown", key, true);
      form.remove();
    } };
  }
  function promotionIcon(button3, color, key) {
    const name = { Q: "Queen", R: "Rook", B: "Bishop", N: "Knight" }[key];
    button3.setAttribute("aria-label", name);
    button3.title = name + " (" + key + ")";
    button3.dataset.key = key;
    const image = new Image();
    image.src = "insights-art/" + color[0] + key + ".svg";
    image.alt = name;
    button3.replaceChildren(image);
  }
  function centerPicker(panel, board2) {
    const rect = board2.getBoundingClientRect();
    panel.style.left = rect.left + rect.width / 2 + "px";
    panel.style.top = Math.max(panel.offsetHeight / 2, Math.min(innerHeight - panel.offsetHeight / 2, rect.top + rect.height / 2)) + "px";
  }
  function handlePromotion(e, chooser) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const key = e.key.toUpperCase();
    if (!["Q", "R", "B", "N"].includes(key)) return;
    const button3 = chooser.querySelector('[data-key="' + key + '"]');
    if (button3) {
      e.preventDefault();
      e.stopPropagation();
      button3.click();
    }
  }

  // node_modules/chessops/dist/esm/san.js
  var makeSanWithoutSuffix = (pos, move) => {
    let san = "";
    if (isDrop(move)) {
      if (move.role !== "pawn")
        san = roleToChar(move.role).toUpperCase();
      san += "@" + makeSquare(move.to);
    } else {
      const role = pos.board.getRole(move.from);
      if (!role)
        return "--";
      if (role === "king" && (pos.board[pos.turn].has(move.to) || Math.abs(move.to - move.from) === 2)) {
        san = move.to > move.from ? "O-O" : "O-O-O";
      } else {
        const capture = pos.board.occupied.has(move.to) || role === "pawn" && squareFile(move.from) !== squareFile(move.to);
        if (role !== "pawn") {
          san = roleToChar(role).toUpperCase();
          let others;
          if (role === "king")
            others = kingAttacks(move.to).intersect(pos.board.king);
          else if (role === "queen")
            others = queenAttacks(move.to, pos.board.occupied).intersect(pos.board.queen);
          else if (role === "rook")
            others = rookAttacks(move.to, pos.board.occupied).intersect(pos.board.rook);
          else if (role === "bishop")
            others = bishopAttacks(move.to, pos.board.occupied).intersect(pos.board.bishop);
          else
            others = knightAttacks(move.to).intersect(pos.board.knight);
          others = others.intersect(pos.board[pos.turn]).without(move.from);
          if (others.nonEmpty()) {
            const ctx = pos.ctx();
            for (const from of others) {
              if (!pos.dests(from, ctx).has(move.to))
                others = others.without(from);
            }
            if (others.nonEmpty()) {
              let row = false;
              let column = others.intersects(SquareSet.fromRank(squareRank(move.from)));
              if (others.intersects(SquareSet.fromFile(squareFile(move.from))))
                row = true;
              else
                column = true;
              if (column)
                san += FILE_NAMES[squareFile(move.from)];
              if (row)
                san += RANK_NAMES[squareRank(move.from)];
            }
          }
        } else if (capture)
          san = FILE_NAMES[squareFile(move.from)];
        if (capture)
          san += "x";
        san += makeSquare(move.to);
        if (move.promotion)
          san += "=" + roleToChar(move.promotion).toUpperCase();
      }
    }
    return san;
  };
  var makeSanAndPlay = (pos, move) => {
    var _a;
    const san = makeSanWithoutSuffix(pos, move);
    pos.play(move);
    if ((_a = pos.outcome()) === null || _a === void 0 ? void 0 : _a.winner)
      return san + "#";
    if (pos.isCheck())
      return san + "+";
    return san;
  };
  var makeSan = (pos, move) => makeSanAndPlay(pos.clone(), move);
  var parseSan = (pos, san) => {
    const ctx = pos.ctx();
    const match = san.match(/^([NBRQK])?([a-h])?([1-8])?[-x]?([a-h][1-8])(?:=?([nbrqkNBRQK]))?[+#]?$/);
    if (!match) {
      let castlingSide2;
      if (san === "O-O" || san === "O-O+" || san === "O-O#")
        castlingSide2 = "h";
      else if (san === "O-O-O" || san === "O-O-O+" || san === "O-O-O#")
        castlingSide2 = "a";
      if (castlingSide2) {
        const rook = pos.castles.rook[pos.turn][castlingSide2];
        if (!defined(ctx.king) || !defined(rook) || !pos.dests(ctx.king, ctx).has(rook))
          return;
        return {
          from: ctx.king,
          to: rook
        };
      }
      const match2 = san.match(/^([pnbrqkPNBRQK])?@([a-h][1-8])[+#]?$/);
      if (!match2)
        return;
      const move = {
        role: match2[1] ? charToRole(match2[1]) : "pawn",
        to: parseSquare(match2[2])
      };
      return pos.isLegal(move, ctx) ? move : void 0;
    }
    const role = match[1] ? charToRole(match[1]) : "pawn";
    const to = parseSquare(match[4]);
    const promotion = match[5] ? charToRole(match[5]) : void 0;
    if (!!promotion !== (role === "pawn" && SquareSet.backranks().has(to)))
      return;
    if (promotion === "king" && pos.rules !== "antichess")
      return;
    let candidates = pos.board.pieces(pos.turn, role);
    if (role === "pawn" && !match[2])
      candidates = candidates.intersect(SquareSet.fromFile(squareFile(to)));
    else if (match[2])
      candidates = candidates.intersect(SquareSet.fromFile(match[2].charCodeAt(0) - "a".charCodeAt(0)));
    if (match[3])
      candidates = candidates.intersect(SquareSet.fromRank(match[3].charCodeAt(0) - "1".charCodeAt(0)));
    const pawnAdvance = role === "pawn" ? SquareSet.fromFile(squareFile(to)) : SquareSet.empty();
    candidates = candidates.intersect(pawnAdvance.union(attacks({ color: opposite(pos.turn), role }, to, pos.board.occupied)));
    let from;
    for (const candidate of candidates) {
      if (pos.dests(candidate, ctx).has(to)) {
        if (defined(from))
          return;
        from = candidate;
      }
    }
    if (!defined(from))
      return;
    return {
      from,
      to,
      promotion
    };
  };

  // node_modules/chessops/dist/esm/compat.js
  var chessgroundDests = (pos, opts) => {
    const result2 = /* @__PURE__ */ new Map();
    const ctx = pos.ctx();
    for (const [from, squares] of pos.allDests(ctx)) {
      if (squares.nonEmpty()) {
        const d = Array.from(squares, makeSquare);
        if (!(opts === null || opts === void 0 ? void 0 : opts.chess960) && from === ctx.king && squareFile(from) === 4) {
          if (squares.has(0))
            d.push("c1");
          else if (squares.has(56))
            d.push("c8");
          if (squares.has(7))
            d.push("g1");
          else if (squares.has(63))
            d.push("g8");
        }
        result2.set(makeSquare(from), d);
      }
    }
    return result2;
  };

  // node_modules/chessops/dist/esm/setup.js
  var MaterialSide = class _MaterialSide {
    constructor() {
    }
    static empty() {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = 0;
      return m;
    }
    static fromBoard(board2, color) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = board2.pieces(color, role).size();
      return m;
    }
    clone() {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role];
      return m;
    }
    equals(other) {
      return ROLES.every((role) => this[role] === other[role]);
    }
    add(other) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role] + other[role];
      return m;
    }
    subtract(other) {
      const m = new _MaterialSide();
      for (const role of ROLES)
        m[role] = this[role] - other[role];
      return m;
    }
    nonEmpty() {
      return ROLES.some((role) => this[role] > 0);
    }
    isEmpty() {
      return !this.nonEmpty();
    }
    hasPawns() {
      return this.pawn > 0;
    }
    hasNonPawns() {
      return this.knight > 0 || this.bishop > 0 || this.rook > 0 || this.queen > 0 || this.king > 0;
    }
    size() {
      return this.pawn + this.knight + this.bishop + this.rook + this.queen + this.king;
    }
  };
  var Material = class _Material {
    constructor(white, black) {
      this.white = white;
      this.black = black;
    }
    static empty() {
      return new _Material(MaterialSide.empty(), MaterialSide.empty());
    }
    static fromBoard(board2) {
      return new _Material(MaterialSide.fromBoard(board2, "white"), MaterialSide.fromBoard(board2, "black"));
    }
    clone() {
      return new _Material(this.white.clone(), this.black.clone());
    }
    equals(other) {
      return this.white.equals(other.white) && this.black.equals(other.black);
    }
    add(other) {
      return new _Material(this.white.add(other.white), this.black.add(other.black));
    }
    subtract(other) {
      return new _Material(this.white.subtract(other.white), this.black.subtract(other.black));
    }
    count(role) {
      return this.white[role] + this.black[role];
    }
    size() {
      return this.white.size() + this.black.size();
    }
    isEmpty() {
      return this.white.isEmpty() && this.black.isEmpty();
    }
    nonEmpty() {
      return !this.isEmpty();
    }
    hasPawns() {
      return this.white.hasPawns() || this.black.hasPawns();
    }
    hasNonPawns() {
      return this.white.hasNonPawns() || this.black.hasNonPawns();
    }
  };
  var RemainingChecks = class _RemainingChecks {
    constructor(white, black) {
      this.white = white;
      this.black = black;
    }
    static default() {
      return new _RemainingChecks(3, 3);
    }
    clone() {
      return new _RemainingChecks(this.white, this.black);
    }
    equals(other) {
      return this.white === other.white && this.black === other.black;
    }
  };

  // node_modules/chessops/dist/esm/fen.js
  var INITIAL_BOARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  var INITIAL_EPD = INITIAL_BOARD_FEN + " w KQkq -";
  var INITIAL_FEN = INITIAL_EPD + " 0 1";
  var EMPTY_BOARD_FEN = "8/8/8/8/8/8/8/8";
  var EMPTY_EPD = EMPTY_BOARD_FEN + " w - -";
  var EMPTY_FEN = EMPTY_EPD + " 0 1";
  var InvalidFen;
  (function(InvalidFen2) {
    InvalidFen2["Fen"] = "ERR_FEN";
    InvalidFen2["Board"] = "ERR_BOARD";
    InvalidFen2["Pockets"] = "ERR_POCKETS";
    InvalidFen2["Turn"] = "ERR_TURN";
    InvalidFen2["Castling"] = "ERR_CASTLING";
    InvalidFen2["EpSquare"] = "ERR_EP_SQUARE";
    InvalidFen2["RemainingChecks"] = "ERR_REMAINING_CHECKS";
    InvalidFen2["Halfmoves"] = "ERR_HALFMOVES";
    InvalidFen2["Fullmoves"] = "ERR_FULLMOVES";
  })(InvalidFen || (InvalidFen = {}));
  var FenError = class extends Error {
  };
  var nthIndexOf = (haystack, needle, n) => {
    let index = haystack.indexOf(needle);
    while (n-- > 0) {
      if (index === -1)
        break;
      index = haystack.indexOf(needle, index + needle.length);
    }
    return index;
  };
  var parseSmallUint = (str) => /^\d{1,4}$/.test(str) ? parseInt(str, 10) : void 0;
  var charToPiece = (ch) => {
    const role = charToRole(ch);
    return role && { role, color: ch.toLowerCase() === ch ? "black" : "white" };
  };
  var parseBoardFen = (boardPart) => {
    const board2 = Board.empty();
    let rank = 7;
    let file = 0;
    for (let i = 0; i < boardPart.length; i++) {
      const c = boardPart[i];
      if (c === "/" && file === 8) {
        file = 0;
        rank--;
      } else {
        const step = parseInt(c, 10);
        if (step > 0)
          file += step;
        else {
          if (file >= 8 || rank < 0)
            return Result.err(new FenError(InvalidFen.Board));
          const square = file + rank * 8;
          const piece = charToPiece(c);
          if (!piece)
            return Result.err(new FenError(InvalidFen.Board));
          if (boardPart[i + 1] === "~") {
            piece.promoted = true;
            i++;
          }
          board2.set(square, piece);
          file++;
        }
      }
    }
    if (rank !== 0 || file !== 8)
      return Result.err(new FenError(InvalidFen.Board));
    return Result.ok(board2);
  };
  var parsePockets = (pocketPart) => {
    if (pocketPart.length > 64)
      return Result.err(new FenError(InvalidFen.Pockets));
    const pockets = Material.empty();
    for (const c of pocketPart) {
      const piece = charToPiece(c);
      if (!piece)
        return Result.err(new FenError(InvalidFen.Pockets));
      pockets[piece.color][piece.role]++;
    }
    return Result.ok(pockets);
  };
  var parseCastlingFen = (board2, castlingPart) => {
    let castlingRights = SquareSet.empty();
    if (castlingPart === "-")
      return Result.ok(castlingRights);
    for (const c of castlingPart) {
      const lower = c.toLowerCase();
      const color = c === lower ? "black" : "white";
      const rank = color === "white" ? 0 : 7;
      if ("a" <= lower && lower <= "h") {
        castlingRights = castlingRights.with(squareFromCoords(lower.charCodeAt(0) - "a".charCodeAt(0), rank));
      } else if (lower === "k" || lower === "q") {
        const rooksAndKings = board2[color].intersect(SquareSet.backrank(color)).intersect(board2.rook.union(board2.king));
        const candidate = lower === "k" ? rooksAndKings.last() : rooksAndKings.first();
        castlingRights = castlingRights.with(defined(candidate) && board2.rook.has(candidate) ? candidate : squareFromCoords(lower === "k" ? 7 : 0, rank));
      } else
        return Result.err(new FenError(InvalidFen.Castling));
    }
    if (COLORS.some((color) => SquareSet.backrank(color).intersect(castlingRights).size() > 2)) {
      return Result.err(new FenError(InvalidFen.Castling));
    }
    return Result.ok(castlingRights);
  };
  var parseRemainingChecks = (part) => {
    const parts = part.split("+");
    if (parts.length === 3 && parts[0] === "") {
      const white = parseSmallUint(parts[1]);
      const black = parseSmallUint(parts[2]);
      if (!defined(white) || white > 3 || !defined(black) || black > 3) {
        return Result.err(new FenError(InvalidFen.RemainingChecks));
      }
      return Result.ok(new RemainingChecks(3 - white, 3 - black));
    } else if (parts.length === 2) {
      const white = parseSmallUint(parts[0]);
      const black = parseSmallUint(parts[1]);
      if (!defined(white) || white > 3 || !defined(black) || black > 3) {
        return Result.err(new FenError(InvalidFen.RemainingChecks));
      }
      return Result.ok(new RemainingChecks(white, black));
    } else
      return Result.err(new FenError(InvalidFen.RemainingChecks));
  };
  var parseFen = (fen2) => {
    const parts = fen2.split(/[\s_]+/);
    const boardPart = parts.shift();
    let board2;
    let pockets = Result.ok(void 0);
    if (boardPart.endsWith("]")) {
      const pocketStart = boardPart.indexOf("[");
      if (pocketStart === -1)
        return Result.err(new FenError(InvalidFen.Fen));
      board2 = parseBoardFen(boardPart.slice(0, pocketStart));
      pockets = parsePockets(boardPart.slice(pocketStart + 1, -1));
    } else {
      const pocketStart = nthIndexOf(boardPart, "/", 7);
      if (pocketStart === -1)
        board2 = parseBoardFen(boardPart);
      else {
        board2 = parseBoardFen(boardPart.slice(0, pocketStart));
        pockets = parsePockets(boardPart.slice(pocketStart + 1));
      }
    }
    let turn;
    const turnPart = parts.shift();
    if (!defined(turnPart) || turnPart === "w")
      turn = "white";
    else if (turnPart === "b")
      turn = "black";
    else
      return Result.err(new FenError(InvalidFen.Turn));
    return board2.chain((board3) => {
      const castlingPart = parts.shift();
      const castlingRights = defined(castlingPart) ? parseCastlingFen(board3, castlingPart) : Result.ok(SquareSet.empty());
      const epPart = parts.shift();
      let epSquare;
      if (defined(epPart) && epPart !== "-") {
        epSquare = parseSquare(epPart);
        if (!defined(epSquare))
          return Result.err(new FenError(InvalidFen.EpSquare));
      }
      let halfmovePart = parts.shift();
      let earlyRemainingChecks;
      if (defined(halfmovePart) && halfmovePart.includes("+")) {
        earlyRemainingChecks = parseRemainingChecks(halfmovePart);
        halfmovePart = parts.shift();
      }
      const halfmoves = defined(halfmovePart) ? parseSmallUint(halfmovePart) : 0;
      if (!defined(halfmoves))
        return Result.err(new FenError(InvalidFen.Halfmoves));
      const fullmovesPart = parts.shift();
      const fullmoves = defined(fullmovesPart) ? parseSmallUint(fullmovesPart) : 1;
      if (!defined(fullmoves))
        return Result.err(new FenError(InvalidFen.Fullmoves));
      const remainingChecksPart = parts.shift();
      let remainingChecks = Result.ok(void 0);
      if (defined(remainingChecksPart)) {
        if (defined(earlyRemainingChecks))
          return Result.err(new FenError(InvalidFen.RemainingChecks));
        remainingChecks = parseRemainingChecks(remainingChecksPart);
      } else if (defined(earlyRemainingChecks)) {
        remainingChecks = earlyRemainingChecks;
      }
      if (parts.length > 0)
        return Result.err(new FenError(InvalidFen.Fen));
      return pockets.chain((pockets2) => castlingRights.chain((castlingRights2) => remainingChecks.map((remainingChecks2) => {
        return {
          board: board3,
          pockets: pockets2,
          turn,
          castlingRights: castlingRights2,
          remainingChecks: remainingChecks2,
          epSquare,
          halfmoves,
          fullmoves: Math.max(1, fullmoves)
        };
      })));
    });
  };
  var makePiece = (piece) => {
    let r = roleToChar(piece.role);
    if (piece.color === "white")
      r = r.toUpperCase();
    if (piece.promoted)
      r += "~";
    return r;
  };
  var makeBoardFen = (board2) => {
    let fen2 = "";
    let empty = 0;
    for (let rank = 7; rank >= 0; rank--) {
      for (let file = 0; file < 8; file++) {
        const square = file + rank * 8;
        const piece = board2.get(square);
        if (!piece)
          empty++;
        else {
          if (empty > 0) {
            fen2 += empty;
            empty = 0;
          }
          fen2 += makePiece(piece);
        }
        if (file === 7) {
          if (empty > 0) {
            fen2 += empty;
            empty = 0;
          }
          if (rank !== 0)
            fen2 += "/";
        }
      }
    }
    return fen2;
  };
  var makePocket = (material) => ROLES.map((role) => roleToChar(role).repeat(material[role])).join("");
  var makePockets = (pocket) => makePocket(pocket.white).toUpperCase() + makePocket(pocket.black);
  var makeCastlingFen = (board2, castlingRights) => {
    let fen2 = "";
    for (const color of COLORS) {
      const backrank = SquareSet.backrank(color);
      let king = board2.kingOf(color);
      if (defined(king) && !backrank.has(king))
        king = void 0;
      const candidates = board2.pieces(color, "rook").intersect(backrank);
      for (const rook of castlingRights.intersect(backrank).reversed()) {
        if (rook === candidates.first() && defined(king) && rook < king) {
          fen2 += color === "white" ? "Q" : "q";
        } else if (rook === candidates.last() && defined(king) && king < rook) {
          fen2 += color === "white" ? "K" : "k";
        } else {
          const file = FILE_NAMES[squareFile(rook)];
          fen2 += color === "white" ? file.toUpperCase() : file;
        }
      }
    }
    return fen2 || "-";
  };
  var makeRemainingChecks = (checks) => `${checks.white}+${checks.black}`;
  var makeFen = (setup2, opts) => [
    makeBoardFen(setup2.board) + (setup2.pockets ? `[${makePockets(setup2.pockets)}]` : ""),
    setup2.turn[0],
    makeCastlingFen(setup2.board, setup2.castlingRights),
    defined(setup2.epSquare) ? makeSquare(setup2.epSquare) : "-",
    ...setup2.remainingChecks ? [makeRemainingChecks(setup2.remainingChecks)] : [],
    ...(opts === null || opts === void 0 ? void 0 : opts.epd) ? [] : [Math.max(0, Math.min(setup2.halfmoves, 9999)), Math.max(1, Math.min(setup2.fullmoves, 9999))]
  ].join(" ");

  // node_modules/chessops/dist/esm/variant.js
  var Crazyhouse = class extends Position {
    constructor() {
      super("crazyhouse");
    }
    reset() {
      super.reset();
      this.pockets = Material.empty();
    }
    setupUnchecked(setup2) {
      super.setupUnchecked(setup2);
      this.board.promoted = setup2.board.promoted.intersect(setup2.board.occupied).diff(setup2.board.king).diff(setup2.board.pawn);
      this.pockets = setup2.pockets ? setup2.pockets.clone() : Material.empty();
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
    validate() {
      return super.validate().chain((_) => {
        var _a, _b;
        if ((_a = this.pockets) === null || _a === void 0 ? void 0 : _a.count("king")) {
          return Result.err(new PositionError(IllegalSetup.Kings));
        }
        if ((((_b = this.pockets) === null || _b === void 0 ? void 0 : _b.size()) || 0) + this.board.occupied.size() > 64) {
          return Result.err(new PositionError(IllegalSetup.Variant));
        }
        return Result.ok(void 0);
      });
    }
    hasInsufficientMaterial(color) {
      if (!this.pockets)
        return super.hasInsufficientMaterial(color);
      return this.board.occupied.size() + this.pockets.size() <= 3 && this.board.pawn.isEmpty() && this.board.promoted.isEmpty() && this.board.rooksAndQueens().isEmpty() && this.pockets.count("pawn") <= 0 && this.pockets.count("rook") <= 0 && this.pockets.count("queen") <= 0;
    }
    dropDests(ctx) {
      var _a, _b;
      const mask = this.board.occupied.complement().intersect(((_a = this.pockets) === null || _a === void 0 ? void 0 : _a[this.turn].hasNonPawns()) ? SquareSet.full() : ((_b = this.pockets) === null || _b === void 0 ? void 0 : _b[this.turn].hasPawns()) ? SquareSet.backranks().complement() : SquareSet.empty());
      ctx = ctx || this.ctx();
      if (defined(ctx.king) && ctx.checkers.nonEmpty()) {
        const checker = ctx.checkers.singleSquare();
        if (!defined(checker))
          return SquareSet.empty();
        return mask.intersect(between(checker, ctx.king));
      } else
        return mask;
    }
  };
  var Atomic = class extends Position {
    constructor() {
      super("atomic");
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
    validate() {
      if (this.board.occupied.isEmpty())
        return Result.err(new PositionError(IllegalSetup.Empty));
      if (this.board.king.size() > 2)
        return Result.err(new PositionError(IllegalSetup.Kings));
      const otherKing = this.board.kingOf(opposite(this.turn));
      if (!defined(otherKing))
        return Result.err(new PositionError(IllegalSetup.Kings));
      if (this.kingAttackers(otherKing, this.turn, this.board.occupied).nonEmpty()) {
        return Result.err(new PositionError(IllegalSetup.OppositeCheck));
      }
      if (SquareSet.backranks().intersects(this.board.pawn)) {
        return Result.err(new PositionError(IllegalSetup.PawnsOnBackrank));
      }
      return Result.ok(void 0);
    }
    kingAttackers(square, attacker, occupied) {
      const attackerKings = this.board.pieces(attacker, "king");
      if (attackerKings.isEmpty() || kingAttacks(square).intersects(attackerKings)) {
        return SquareSet.empty();
      }
      return super.kingAttackers(square, attacker, occupied);
    }
    playCaptureAt(square, captured) {
      super.playCaptureAt(square, captured);
      this.board.take(square);
      for (const explode of kingAttacks(square).intersect(this.board.occupied).diff(this.board.pawn)) {
        const piece = this.board.take(explode);
        if ((piece === null || piece === void 0 ? void 0 : piece.role) === "rook")
          this.castles.discardRook(explode);
        if ((piece === null || piece === void 0 ? void 0 : piece.role) === "king")
          this.castles.discardColor(piece.color);
      }
    }
    hasInsufficientMaterial(color) {
      if (this.board.pieces(opposite(color), "king").isEmpty())
        return false;
      if (this.board[color].diff(this.board.king).isEmpty())
        return true;
      if (this.board[opposite(color)].diff(this.board.king).nonEmpty()) {
        if (this.board.occupied.equals(this.board.bishop.union(this.board.king))) {
          if (!this.board.bishop.intersect(this.board.white).intersects(SquareSet.darkSquares())) {
            return !this.board.bishop.intersect(this.board.black).intersects(SquareSet.lightSquares());
          }
          if (!this.board.bishop.intersect(this.board.white).intersects(SquareSet.lightSquares())) {
            return !this.board.bishop.intersect(this.board.black).intersects(SquareSet.darkSquares());
          }
        }
        return false;
      }
      if (this.board.queen.nonEmpty() || this.board.pawn.nonEmpty())
        return false;
      if (this.board.knight.union(this.board.bishop).union(this.board.rook).size() === 1)
        return true;
      if (this.board.occupied.equals(this.board.knight.union(this.board.king))) {
        return this.board.knight.size() <= 2;
      }
      return false;
    }
    dests(square, ctx) {
      ctx = ctx || this.ctx();
      let dests = SquareSet.empty();
      for (const to of pseudoDests(this, square, ctx)) {
        const after = this.clone();
        after.play({ from: square, to });
        const ourKing = after.board.kingOf(this.turn);
        if (defined(ourKing) && (!defined(after.board.kingOf(after.turn)) || after.kingAttackers(ourKing, after.turn, after.board.occupied).isEmpty())) {
          dests = dests.with(to);
        }
      }
      return dests;
    }
    isVariantEnd() {
      return !!this.variantOutcome();
    }
    variantOutcome(_ctx) {
      for (const color of COLORS) {
        if (this.board.pieces(color, "king").isEmpty())
          return { winner: opposite(color) };
      }
      return;
    }
  };
  var Antichess = class extends Position {
    constructor() {
      super("antichess");
    }
    reset() {
      super.reset();
      this.castles = Castles.empty();
    }
    setupUnchecked(setup2) {
      super.setupUnchecked(setup2);
      this.castles = Castles.empty();
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
    validate() {
      if (this.board.occupied.isEmpty())
        return Result.err(new PositionError(IllegalSetup.Empty));
      if (SquareSet.backranks().intersects(this.board.pawn)) {
        return Result.err(new PositionError(IllegalSetup.PawnsOnBackrank));
      }
      return Result.ok(void 0);
    }
    kingAttackers(_square, _attacker, _occupied) {
      return SquareSet.empty();
    }
    ctx() {
      const ctx = super.ctx();
      if (defined(this.epSquare) && pawnAttacks(opposite(this.turn), this.epSquare).intersects(this.board.pieces(this.turn, "pawn"))) {
        ctx.mustCapture = true;
        return ctx;
      }
      const enemy = this.board[opposite(this.turn)];
      for (const from of this.board[this.turn]) {
        if (pseudoDests(this, from, ctx).intersects(enemy)) {
          ctx.mustCapture = true;
          return ctx;
        }
      }
      return ctx;
    }
    dests(square, ctx) {
      ctx = ctx || this.ctx();
      const dests = pseudoDests(this, square, ctx);
      const enemy = this.board[opposite(this.turn)];
      return dests.intersect(ctx.mustCapture ? defined(this.epSquare) && this.board.getRole(square) === "pawn" ? enemy.with(this.epSquare) : enemy : SquareSet.full());
    }
    hasInsufficientMaterial(color) {
      if (this.board[color].isEmpty())
        return false;
      if (this.board[opposite(color)].isEmpty())
        return true;
      if (this.board.occupied.equals(this.board.bishop)) {
        const weSomeOnLight = this.board[color].intersects(SquareSet.lightSquares());
        const weSomeOnDark = this.board[color].intersects(SquareSet.darkSquares());
        const theyAllOnDark = this.board[opposite(color)].isDisjoint(SquareSet.lightSquares());
        const theyAllOnLight = this.board[opposite(color)].isDisjoint(SquareSet.darkSquares());
        return weSomeOnLight && theyAllOnDark || weSomeOnDark && theyAllOnLight;
      }
      if (this.board.occupied.equals(this.board.knight) && this.board.occupied.size() === 2) {
        return this.board.white.intersects(SquareSet.lightSquares()) !== this.board.black.intersects(SquareSet.darkSquares()) !== (this.turn === color);
      }
      return false;
    }
    isVariantEnd() {
      return this.board[this.turn].isEmpty();
    }
    variantOutcome(ctx) {
      ctx = ctx || this.ctx();
      if (ctx.variantEnd || this.isStalemate(ctx)) {
        return { winner: this.turn };
      }
      return;
    }
  };
  var KingOfTheHill = class extends Position {
    constructor() {
      super("kingofthehill");
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
    hasInsufficientMaterial(_color) {
      return false;
    }
    isVariantEnd() {
      return this.board.king.intersects(SquareSet.center());
    }
    variantOutcome(_ctx) {
      for (const color of COLORS) {
        if (this.board.pieces(color, "king").intersects(SquareSet.center()))
          return { winner: color };
      }
      return;
    }
  };
  var ThreeCheck = class extends Position {
    constructor() {
      super("3check");
    }
    reset() {
      super.reset();
      this.remainingChecks = RemainingChecks.default();
    }
    setupUnchecked(setup2) {
      var _a;
      super.setupUnchecked(setup2);
      this.remainingChecks = ((_a = setup2.remainingChecks) === null || _a === void 0 ? void 0 : _a.clone()) || RemainingChecks.default();
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
    hasInsufficientMaterial(color) {
      return this.board.pieces(color, "king").equals(this.board[color]);
    }
    isVariantEnd() {
      return !!this.remainingChecks && (this.remainingChecks.white <= 0 || this.remainingChecks.black <= 0);
    }
    variantOutcome(_ctx) {
      if (this.remainingChecks) {
        for (const color of COLORS) {
          if (this.remainingChecks[color] <= 0)
            return { winner: color };
        }
      }
      return;
    }
  };
  var racingKingsBoard = () => {
    const board2 = Board.empty();
    board2.occupied = new SquareSet(65535, 0);
    board2.promoted = SquareSet.empty();
    board2.white = new SquareSet(61680, 0);
    board2.black = new SquareSet(3855, 0);
    board2.pawn = SquareSet.empty();
    board2.knight = new SquareSet(6168, 0);
    board2.bishop = new SquareSet(9252, 0);
    board2.rook = new SquareSet(16962, 0);
    board2.queen = new SquareSet(129, 0);
    board2.king = new SquareSet(33024, 0);
    return board2;
  };
  var RacingKings = class extends Position {
    constructor() {
      super("racingkings");
    }
    reset() {
      this.board = racingKingsBoard();
      this.pockets = void 0;
      this.turn = "white";
      this.castles = Castles.empty();
      this.epSquare = void 0;
      this.remainingChecks = void 0;
      this.halfmoves = 0;
      this.fullmoves = 1;
    }
    setupUnchecked(setup2) {
      super.setupUnchecked(setup2);
      this.castles = Castles.empty();
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
    validate() {
      if (this.isCheck() || this.board.pawn.nonEmpty())
        return Result.err(new PositionError(IllegalSetup.Variant));
      return super.validate();
    }
    dests(square, ctx) {
      ctx = ctx || this.ctx();
      if (square === ctx.king)
        return super.dests(square, ctx);
      let dests = SquareSet.empty();
      for (const to of super.dests(square, ctx)) {
        const move = { from: square, to };
        const after = this.clone();
        after.play(move);
        if (!after.isCheck())
          dests = dests.with(to);
      }
      return dests;
    }
    hasInsufficientMaterial(_color) {
      return false;
    }
    isVariantEnd() {
      const goal = SquareSet.fromRank(7);
      const inGoal = this.board.king.intersect(goal);
      if (inGoal.isEmpty())
        return false;
      if (this.turn === "white" || inGoal.intersects(this.board.black))
        return true;
      const blackKing = this.board.kingOf("black");
      if (defined(blackKing)) {
        const occ = this.board.occupied.without(blackKing);
        for (const target of kingAttacks(blackKing).intersect(goal).diff(this.board.black)) {
          if (this.kingAttackers(target, "white", occ).isEmpty())
            return false;
        }
      }
      return true;
    }
    variantOutcome(ctx) {
      if (ctx ? !ctx.variantEnd : !this.isVariantEnd())
        return;
      const goal = SquareSet.fromRank(7);
      const blackInGoal = this.board.pieces("black", "king").intersects(goal);
      const whiteInGoal = this.board.pieces("white", "king").intersects(goal);
      if (blackInGoal && !whiteInGoal)
        return { winner: "black" };
      if (whiteInGoal && !blackInGoal)
        return { winner: "white" };
      return { winner: void 0 };
    }
  };
  var hordeBoard = () => {
    const board2 = Board.empty();
    board2.occupied = new SquareSet(4294967295, 4294901862);
    board2.promoted = SquareSet.empty();
    board2.white = new SquareSet(4294967295, 102);
    board2.black = new SquareSet(0, 4294901760);
    board2.pawn = new SquareSet(4294967295, 16711782);
    board2.knight = new SquareSet(0, 1107296256);
    board2.bishop = new SquareSet(0, 603979776);
    board2.rook = new SquareSet(0, 2164260864);
    board2.queen = new SquareSet(0, 134217728);
    board2.king = new SquareSet(0, 268435456);
    return board2;
  };
  var Horde = class extends Position {
    constructor() {
      super("horde");
    }
    reset() {
      this.board = hordeBoard();
      this.pockets = void 0;
      this.turn = "white";
      this.castles = Castles.default();
      this.castles.discardColor("white");
      this.epSquare = void 0;
      this.remainingChecks = void 0;
      this.halfmoves = 0;
      this.fullmoves = 1;
    }
    static default() {
      const pos = new this();
      pos.reset();
      return pos;
    }
    static fromSetup(setup2) {
      const pos = new this();
      pos.setupUnchecked(setup2);
      return pos.validate().map((_) => pos);
    }
    clone() {
      return super.clone();
    }
    validate() {
      if (this.board.occupied.isEmpty())
        return Result.err(new PositionError(IllegalSetup.Empty));
      if (this.board.king.size() !== 1)
        return Result.err(new PositionError(IllegalSetup.Kings));
      const otherKing = this.board.kingOf(opposite(this.turn));
      if (defined(otherKing) && this.kingAttackers(otherKing, this.turn, this.board.occupied).nonEmpty()) {
        return Result.err(new PositionError(IllegalSetup.OppositeCheck));
      }
      for (const color of COLORS) {
        const backranks = this.board.pieces(color, "king").isEmpty() ? SquareSet.backrank(opposite(color)) : SquareSet.backranks();
        if (this.board.pieces(color, "pawn").intersects(backranks)) {
          return Result.err(new PositionError(IllegalSetup.PawnsOnBackrank));
        }
      }
      return Result.ok(void 0);
    }
    hasInsufficientMaterial(color) {
      if (this.board.pieces(color, "king").nonEmpty())
        return false;
      const oppositeSquareColor = (squareColor) => squareColor === "light" ? "dark" : "light";
      const coloredSquares = (squareColor) => squareColor === "light" ? SquareSet.lightSquares() : SquareSet.darkSquares();
      const hasBishopPair = (side2) => {
        const bishops = this.board.pieces(side2, "bishop");
        return bishops.intersects(SquareSet.darkSquares()) && bishops.intersects(SquareSet.lightSquares());
      };
      const horde = MaterialSide.fromBoard(this.board, color);
      const hordeBishops = (squareColor) => coloredSquares(squareColor).intersect(this.board.pieces(color, "bishop")).size();
      const hordeBishopColor = hordeBishops("light") >= 1 ? "light" : "dark";
      const hordeNum = horde.pawn + horde.knight + horde.rook + horde.queen + Math.min(hordeBishops("dark"), 2) + Math.min(hordeBishops("light"), 2);
      const pieces = MaterialSide.fromBoard(this.board, opposite(color));
      const piecesBishops = (squareColor) => coloredSquares(squareColor).intersect(this.board.pieces(opposite(color), "bishop")).size();
      const piecesNum = pieces.size();
      const piecesOfRoleNot = (piece) => piecesNum - piece;
      if (hordeNum === 0)
        return true;
      if (hordeNum >= 4) {
        return false;
      }
      if ((horde.pawn >= 1 || horde.queen >= 1) && hordeNum >= 2) {
        return false;
      }
      if (horde.rook >= 1 && hordeNum >= 2) {
        if (!(hordeNum === 2 && horde.rook === 1 && horde.bishop === 1 && piecesOfRoleNot(piecesBishops(hordeBishopColor)) === 1)) {
          return false;
        }
      }
      if (hordeNum === 1) {
        if (piecesNum === 1) {
          return true;
        } else if (horde.queen === 1) {
          return !(pieces.pawn >= 1 || pieces.rook >= 1 || piecesBishops("light") >= 2 || piecesBishops("dark") >= 2);
        } else if (horde.pawn === 1) {
          const pawnSquare = this.board.pieces(color, "pawn").last();
          const promoteToQueen = this.clone();
          promoteToQueen.board.set(pawnSquare, { color, role: "queen" });
          const promoteToKnight = this.clone();
          promoteToKnight.board.set(pawnSquare, { color, role: "knight" });
          return promoteToQueen.hasInsufficientMaterial(color) && promoteToKnight.hasInsufficientMaterial(color);
        } else if (horde.rook === 1) {
          return !(pieces.pawn >= 2 || pieces.rook >= 1 && pieces.pawn >= 1 || pieces.rook >= 1 && pieces.knight >= 1 || pieces.pawn >= 1 && pieces.knight >= 1);
        } else if (horde.bishop === 1) {
          return !// The king can be mated on A1 if there is a pawn/opposite-color-bishop
          // on A2 and an opposite-color-bishop on B1.
          // If black has two or more pawns, white gets the benefit of the doubt;
          // there is an outside chance that white promotes its pawns to
          // opposite-color-bishops and selfmates theirself.
          // Every other case that the king is mated by the bishop requires that
          // black has two pawns or two opposite-color-bishop or a pawn and an
          // opposite-color-bishop.
          // For example a king on A3 can be mated if there is
          // a pawn/opposite-color-bishop on A4, a pawn/opposite-color-bishop on
          // B3, a pawn/bishop/rook/queen on A2 and any other piece on B2.
          (piecesBishops(oppositeSquareColor(hordeBishopColor)) >= 2 || piecesBishops(oppositeSquareColor(hordeBishopColor)) >= 1 && pieces.pawn >= 1 || pieces.pawn >= 2);
        } else if (horde.knight === 1) {
          return !// The king on A1 can be smother mated by a knight on C2 if there is
          // a pawn/knight/bishop on B2, a knight/rook on B1 and any other piece
          // on A2.
          // Moreover, when black has four or more pieces and two of them are
          // pawns, black can promote their pawns and selfmate theirself.
          (piecesNum >= 4 && (pieces.knight >= 2 || pieces.pawn >= 2 || pieces.rook >= 1 && pieces.knight >= 1 || pieces.rook >= 1 && pieces.bishop >= 1 || pieces.knight >= 1 && pieces.bishop >= 1 || pieces.rook >= 1 && pieces.pawn >= 1 || pieces.knight >= 1 && pieces.pawn >= 1 || pieces.bishop >= 1 && pieces.pawn >= 1 || hasBishopPair(opposite(color)) && pieces.pawn >= 1) && (piecesBishops("dark") < 2 || piecesOfRoleNot(piecesBishops("dark")) >= 3) && (piecesBishops("light") < 2 || piecesOfRoleNot(piecesBishops("light")) >= 3));
        }
      } else if (hordeNum === 2) {
        if (piecesNum === 1) {
          return true;
        } else if (horde.knight === 2) {
          return pieces.pawn + pieces.bishop + pieces.knight < 1;
        } else if (hasBishopPair(color)) {
          return !// A king on A1 obstructed by a pawn/bishop on A2 is mated
          // by the bishop pair.
          (pieces.pawn >= 1 || pieces.bishop >= 1 || pieces.knight >= 1 && pieces.rook + pieces.queen >= 1);
        } else if (horde.bishop >= 1 && horde.knight >= 1) {
          return !// A king on A1 obstructed by a pawn/opposite-color-bishop on
          // A2 is mated by a knight on D2 and a bishop on C3.
          (pieces.pawn >= 1 || piecesBishops(oppositeSquareColor(hordeBishopColor)) >= 1 || piecesOfRoleNot(piecesBishops(hordeBishopColor)) >= 3);
        } else {
          return !// A king on A1 obstructed by a pawn/opposite-bishop/knight
          // on A2 and a opposite-bishop/knight on B1 is mated by two
          // bishops on B2 and C3. This position is theoretically
          // achievable even when black has two pawns or when they
          // have a pawn and an opposite color bishop.
          (pieces.pawn >= 1 && piecesBishops(oppositeSquareColor(hordeBishopColor)) >= 1 || pieces.pawn >= 1 && pieces.knight >= 1 || piecesBishops(oppositeSquareColor(hordeBishopColor)) >= 1 && pieces.knight >= 1 || piecesBishops(oppositeSquareColor(hordeBishopColor)) >= 2 || pieces.knight >= 2 || pieces.pawn >= 2);
        }
      } else if (hordeNum === 3) {
        if (horde.knight === 2 && horde.bishop === 1 || horde.knight === 3 || hasBishopPair(color)) {
          return false;
        } else {
          return piecesNum === 1;
        }
      }
      return true;
    }
    isVariantEnd() {
      return this.board.white.isEmpty() || this.board.black.isEmpty();
    }
    variantOutcome(_ctx) {
      if (this.board.white.isEmpty())
        return { winner: "black" };
      if (this.board.black.isEmpty())
        return { winner: "white" };
      return;
    }
  };
  var defaultPosition = (rules) => {
    switch (rules) {
      case "chess":
        return Chess.default();
      case "antichess":
        return Antichess.default();
      case "atomic":
        return Atomic.default();
      case "horde":
        return Horde.default();
      case "racingkings":
        return RacingKings.default();
      case "kingofthehill":
        return KingOfTheHill.default();
      case "3check":
        return ThreeCheck.default();
      case "crazyhouse":
        return Crazyhouse.default();
    }
  };
  var setupPosition = (rules, setup2) => {
    switch (rules) {
      case "chess":
        return Chess.fromSetup(setup2);
      case "antichess":
        return Antichess.fromSetup(setup2);
      case "atomic":
        return Atomic.fromSetup(setup2);
      case "horde":
        return Horde.fromSetup(setup2);
      case "racingkings":
        return RacingKings.fromSetup(setup2);
      case "kingofthehill":
        return KingOfTheHill.fromSetup(setup2);
      case "3check":
        return ThreeCheck.fromSetup(setup2);
      case "crazyhouse":
        return Crazyhouse.fromSetup(setup2);
    }
  };

  // node_modules/chessops/dist/esm/pgn.js
  var defaultGame = (initHeaders = defaultHeaders) => ({
    headers: initHeaders(),
    moves: new Node()
  });
  var Node = class {
    constructor() {
      this.children = [];
    }
    *mainlineNodes() {
      let node2 = this;
      while (node2.children.length) {
        const child = node2.children[0];
        yield child;
        node2 = child;
      }
    }
    *mainline() {
      for (const child of this.mainlineNodes())
        yield child.data;
    }
    end() {
      let node2 = this;
      while (node2.children.length)
        node2 = node2.children[0];
      return node2;
    }
  };
  var ChildNode = class extends Node {
    constructor(data) {
      super();
      this.data = data;
    }
  };
  var makeOutcome = (outcome2) => {
    if (!outcome2)
      return "*";
    else if (outcome2.winner === "white")
      return "1-0";
    else if (outcome2.winner === "black")
      return "0-1";
    else
      return "1/2-1/2";
  };
  var parseOutcome = (s) => {
    if (s === "1-0" || s === "1\u20130" || s === "1\u20140")
      return { winner: "white" };
    else if (s === "0-1" || s === "0\u20131" || s === "0\u20141")
      return { winner: "black" };
    else if (s === "1/2-1/2" || s === "1/2\u20131/2" || s === "1/2\u20141/2")
      return { winner: void 0 };
    else
      return;
  };
  var defaultHeaders = () => /* @__PURE__ */ new Map([
    ["Event", "?"],
    ["Site", "?"],
    ["Date", "????.??.??"],
    ["Round", "?"],
    ["White", "?"],
    ["Black", "?"],
    ["Result", "*"]
  ]);
  var BOM = "\uFEFF";
  var isWhitespace = (line) => /^\s*$/.test(line);
  var isCommentLine = (line) => line.startsWith("%");
  var PgnError = class extends Error {
  };
  var PgnParser = class {
    constructor(emitGame, initHeaders = defaultHeaders, maxBudget = 1e6) {
      this.emitGame = emitGame;
      this.initHeaders = initHeaders;
      this.maxBudget = maxBudget;
      this.lineBuf = [];
      this.resetGame();
      this.state = 0;
    }
    resetGame() {
      this.budget = this.maxBudget;
      this.found = false;
      this.state = 1;
      this.game = defaultGame(this.initHeaders);
      this.stack = [{ parent: this.game.moves, root: true }];
      this.commentBuf = [];
    }
    consumeBudget(cost) {
      this.budget -= cost;
      if (this.budget < 0)
        throw new PgnError("ERR_PGN_BUDGET");
    }
    parse(data, options) {
      if (this.budget < 0)
        return;
      try {
        let idx = 0;
        for (; ; ) {
          const nlIdx = data.indexOf("\n", idx);
          if (nlIdx === -1) {
            break;
          }
          const crIdx = nlIdx > idx && data[nlIdx - 1] === "\r" ? nlIdx - 1 : nlIdx;
          this.consumeBudget(nlIdx - idx);
          this.lineBuf.push(data.slice(idx, crIdx));
          idx = nlIdx + 1;
          this.handleLine();
        }
        this.consumeBudget(data.length - idx);
        this.lineBuf.push(data.slice(idx));
        if (!(options === null || options === void 0 ? void 0 : options.stream)) {
          this.handleLine();
          this.emit(void 0);
        }
      } catch (err) {
        this.emit(err);
      }
    }
    handleLine() {
      let freshLine = true;
      let line = this.lineBuf.join("");
      this.lineBuf = [];
      continuedLine: for (; ; ) {
        switch (this.state) {
          case 0:
            if (line.startsWith(BOM))
              line = line.slice(BOM.length);
            this.state = 1;
          // fall through
          case 1:
            if (isWhitespace(line) || isCommentLine(line))
              return;
            this.found = true;
            this.state = 2;
          // fall through
          case 2: {
            if (isCommentLine(line))
              return;
            let moreHeaders = true;
            while (moreHeaders) {
              moreHeaders = false;
              line = line.replace(/^\s*\[([A-Za-z0-9][A-Za-z0-9_+#=:-]*)\s+"((?:[^"\\]|\\"|\\\\)*)"\]/, (_match, headerName, headerValue) => {
                this.consumeBudget(200);
                this.handleHeader(headerName, headerValue.replace(/\\"/g, '"').replace(/\\\\/g, "\\"));
                moreHeaders = true;
                freshLine = false;
                return "";
              });
            }
            if (isWhitespace(line))
              return;
            this.state = 3;
          }
          case 3: {
            if (freshLine) {
              if (isCommentLine(line))
                return;
              if (isWhitespace(line))
                return this.emit(void 0);
            }
            const tokenRegex = /(?:[NBKRQ]?[a-h]?[1-8]?[-x]?[a-h][1-8](?:=?[nbrqkNBRQK])?|[pnbrqkPNBRQK]?@[a-h][1-8]|[O0o][-–—][O0o](?:[-–—][O0o])?)[+#]?|--|Z0|0000|@@@@|{|;|\$\d{1,4}|[?!]{1,2}|\(|\)|\*|1[-–—]0|0[-–—]1|1\/2[-–—]1\/2/g;
            let match;
            while (match = tokenRegex.exec(line)) {
              const frame = this.stack[this.stack.length - 1];
              let token = match[0];
              if (token === ";")
                return;
              else if (token.startsWith("$"))
                this.handleNag(parseInt(token.slice(1), 10));
              else if (token === "!")
                this.handleNag(1);
              else if (token === "?")
                this.handleNag(2);
              else if (token === "!!")
                this.handleNag(3);
              else if (token === "??")
                this.handleNag(4);
              else if (token === "!?")
                this.handleNag(5);
              else if (token === "?!")
                this.handleNag(6);
              else if (token === "1-0" || token === "1\u20130" || token === "1\u20140" || token === "0-1" || token === "0\u20131" || token === "0\u20141" || token === "1/2-1/2" || token === "1/2\u20131/2" || token === "1/2\u20141/2" || token === "*") {
                if (this.stack.length === 1 && token !== "*")
                  this.handleHeader("Result", token);
              } else if (token === "(") {
                this.consumeBudget(100);
                this.stack.push({ parent: frame.parent, root: false });
              } else if (token === ")") {
                if (this.stack.length > 1)
                  this.stack.pop();
              } else if (token === "{") {
                const openIndex = tokenRegex.lastIndex;
                const beginIndex = line[openIndex] === " " ? openIndex + 1 : openIndex;
                line = line.slice(beginIndex);
                this.state = 4;
                continue continuedLine;
              } else {
                this.consumeBudget(100);
                if (token.startsWith("O") || token.startsWith("0") || token.startsWith("o")) {
                  token = token.replace(/[0o]/g, "O").replace(/[–—]/g, "-");
                } else if (token === "Z0" || token === "0000" || token === "@@@@")
                  token = "--";
                if (frame.node)
                  frame.parent = frame.node;
                frame.node = new ChildNode({
                  san: token,
                  startingComments: frame.startingComments
                });
                frame.startingComments = void 0;
                frame.root = false;
                frame.parent.children.push(frame.node);
              }
            }
            return;
          }
          case 4: {
            const closeIndex = line.indexOf("}");
            if (closeIndex === -1) {
              this.commentBuf.push(line);
              return;
            } else {
              const endIndex = closeIndex > 0 && line[closeIndex - 1] === " " ? closeIndex - 1 : closeIndex;
              this.commentBuf.push(line.slice(0, endIndex));
              this.handleComment();
              line = line.slice(closeIndex);
              this.state = 3;
              freshLine = false;
            }
          }
        }
      }
    }
    handleHeader(name, value) {
      this.game.headers.set(name, name === "Result" ? makeOutcome(parseOutcome(value)) : value);
    }
    handleNag(nag) {
      var _a;
      this.consumeBudget(50);
      const frame = this.stack[this.stack.length - 1];
      if (frame.node) {
        (_a = frame.node.data).nags || (_a.nags = []);
        frame.node.data.nags.push(nag);
      }
    }
    handleComment() {
      var _a, _b;
      this.consumeBudget(100);
      const frame = this.stack[this.stack.length - 1];
      const comment = this.commentBuf.join("\n");
      this.commentBuf = [];
      if (frame.node) {
        (_a = frame.node.data).comments || (_a.comments = []);
        frame.node.data.comments.push(comment);
      } else if (frame.root) {
        (_b = this.game).comments || (_b.comments = []);
        this.game.comments.push(comment);
      } else {
        frame.startingComments || (frame.startingComments = []);
        frame.startingComments.push(comment);
      }
    }
    emit(err) {
      if (this.state === 4)
        this.handleComment();
      if (err)
        return this.emitGame(this.game, err);
      if (this.found)
        this.emitGame(this.game, void 0);
      this.resetGame();
    }
  };
  var parsePgn = (pgn, initHeaders = defaultHeaders) => {
    const games = [];
    new PgnParser((game) => games.push(game), initHeaders, NaN).parse(pgn);
    return games;
  };
  var parseVariant = (variant2) => {
    switch ((variant2 || "chess").toLowerCase()) {
      case "chess":
      case "chess960":
      case "chess 960":
      case "standard":
      case "from position":
      case "classical":
      case "normal":
      case "fischerandom":
      // Cute Chess
      case "fischerrandom":
      case "fischer random":
      case "wild/0":
      case "wild/1":
      case "wild/2":
      case "wild/3":
      case "wild/4":
      case "wild/5":
      case "wild/6":
      case "wild/7":
      case "wild/8":
      case "wild/8a":
        return "chess";
      case "crazyhouse":
      case "crazy house":
      case "house":
      case "zh":
        return "crazyhouse";
      case "king of the hill":
      case "koth":
      case "kingofthehill":
        return "kingofthehill";
      case "three-check":
      case "three check":
      case "threecheck":
      case "three check chess":
      case "3-check":
      case "3 check":
      case "3check":
        return "3check";
      case "antichess":
      case "anti chess":
      case "anti":
        return "antichess";
      case "atomic":
      case "atom":
      case "atomic chess":
        return "atomic";
      case "horde":
      case "horde chess":
        return "horde";
      case "racing kings":
      case "racingkings":
      case "racing":
      case "race":
        return "racingkings";
      default:
        return;
    }
  };
  var startingPosition = (headers) => {
    const rules = parseVariant(headers.get("Variant"));
    if (!rules)
      return Result.err(new PositionError(IllegalSetup.Variant));
    const fen2 = headers.get("FEN");
    if (fen2)
      return parseFen(fen2).chain((setup2) => setupPosition(rules, setup2));
    else
      return Result.ok(defaultPosition(rules));
  };
  function parseCommentShapeColor(str) {
    switch (str) {
      case "G":
        return "green";
      case "R":
        return "red";
      case "Y":
        return "yellow";
      case "B":
        return "blue";
      default:
        return;
    }
  }
  var parseCommentShape = (str) => {
    const color = parseCommentShapeColor(str.slice(0, 1));
    const from = parseSquare(str.slice(1, 3));
    const to = parseSquare(str.slice(3, 5));
    if (!color || !defined(from))
      return;
    if (str.length === 3)
      return { color, from, to: from };
    if (str.length === 5 && defined(to))
      return { color, from, to };
    return;
  };
  var parseComment = (comment) => {
    let emt, clock2, evaluation;
    const shapes = [];
    const text = comment.replace(/\s?\[%(emt|clk)\s(\d{1,5}):(\d{1,2}):(\d{1,2}(?:\.\d{0,3})?)\]\s?/g, (_, annotation, hours, minutes, seconds) => {
      const value = parseInt(hours, 10) * 3600 + parseInt(minutes, 10) * 60 + parseFloat(seconds);
      if (annotation === "emt")
        emt = value;
      else if (annotation === "clk")
        clock2 = value;
      return "  ";
    }).replace(/\s?\[%(?:csl|cal)\s([RGYB][a-h][1-8](?:[a-h][1-8])?(?:,[RGYB][a-h][1-8](?:[a-h][1-8])?)*)\]\s?/g, (_, arrows) => {
      for (const arrow of arrows.split(",")) {
        shapes.push(parseCommentShape(arrow));
      }
      return "  ";
    }).replace(/\s?\[%eval\s(?:#([+-]?\d{1,5})|([+-]?(?:\d{1,5}|\d{0,5}\.\d{1,2})))(?:,(\d{1,5}))?\]\s?/g, (_, mate, pawns, d) => {
      const depth = d && parseInt(d, 10);
      evaluation = mate ? { mate: parseInt(mate, 10), depth } : { pawns: parseFloat(pawns), depth };
      return "  ";
    }).trim();
    return {
      text,
      shapes,
      emt,
      clock: clock2,
      evaluation
    };
  };

  // game.js
  function initial960(id) {
    if (!Number.isInteger(id) || id < 0 || id > 959) throw Error("Choose a position from 0 to 959.");
    const row = Array(8).fill("");
    row[2 * (id % 4) + 1] = "B";
    id = Math.floor(id / 4);
    row[2 * (id % 4)] = "B";
    id = Math.floor(id / 4);
    const empty = () => row.flatMap((p, i) => p ? [] : [i]);
    row[empty()[id % 6]] = "Q";
    id = Math.floor(id / 6);
    const spaces = empty();
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 5; j++) if (id-- === 0) row[spaces[i]] = row[spaces[j]] = "N";
    empty().forEach((file, i) => row[file] = "RKR"[i]);
    const rank = row.join("");
    return position(rank.toLowerCase() + "/pppppppp/8/8/8/8/PPPPPPPP/" + rank + " w KQkq - 0 1");
  }
  var position = (fen2) => Chess.fromSetup(parseFen(fen2).unwrap()).unwrap();
  var fen = (p) => makeFen(p.toSetup());
  function root(pos = Chess.default()) {
    return { pos, children: [], ply: 0 };
  }
  function advance(node2, move, variant2) {
    const p = node2.pos;
    if (!move || !p.isLegal(move)) throw Error("Illegal move");
    const castle = castlingSide(p, move);
    const destination = castle ? kingCastlesTo(p.turn, castle) : move.to;
    const code = makeUci(variant2 === "960" ? normalizeMove(p, move) : { ...move, to: destination });
    const prior = node2.children.find((n) => n.code === code);
    if (prior) return prior;
    const pos = p.clone();
    pos.play(move);
    const child = {
      pos,
      parent: node2,
      children: [],
      code,
      san: makeSan(p, move),
      ply: node2.ply + 1,
      last: [makeSquare(move.from), makeSquare(destination)],
      number: p.fullmoves + (p.turn === "white" ? "." : "...")
    };
    node2.children.push(child);
    return child;
  }
  function load(text, custom) {
    text = text.trim();
    if (!text) throw Error("Enter a FEN or PGN.");
    if (!text.startsWith("[") && text.split(/\s/)[0].split("/").length === 8)
      return { node: root(position(text)), variant: custom ? "960" : "standard" };
    const game = parsePgn(text)[0];
    if (!game) throw Error("No game found.");
    const first = startingPosition(game.headers).unwrap();
    if (first.rules !== "chess") throw Error("Use standard chess or Chess960.");
    const variant2 = custom || /960|fischer/i.test(game.headers.get("Variant") || "") ? "960" : "standard";
    let node2 = root(first);
    for (const { san } of game.moves.mainline()) node2 = advance(node2, parseSan(node2.pos, san), variant2);
    if (!node2.ply) throw Error("No legal moves found.");
    recordEnding(node2, game.headers);
    return { node: node2, variant: variant2 };
  }
  function path(node2) {
    const out = [];
    for (let n = node2; n; n = n.parent) out.push(n);
    return out.reverse();
  }
  function outcome(node2) {
    const pos = node2.pos, result2 = pos.outcome();
    if (result2) return result2.winner ? result2.winner + " wins by checkmate" : "Draw \xB7 " + (pos.isStalemate() ? "stalemate" : "insufficient material");
    if (pos.halfmoves >= 100) return "Draw \xB7 fifty-move rule";
    const key = (n) => fen(n.pos).split(" ").slice(0, 4).join(" ");
    const target = key(node2);
    let count = 0;
    for (let n = node2; n; n = n.parent) if (key(n) === target && ++count === 3) return "Draw \xB7 repetition";
  }
  function premoveDests(p, color, variant2 = "standard") {
    const map = /* @__PURE__ */ new Map();
    for (const from of p.board[color]) {
      const piece = p.board.get(from);
      const options = new Set(attacks(piece, from, p.board.occupied));
      if (piece.role === "pawn") {
        const d = color === "white" ? 8 : -8;
        options.add(from + d);
        if (from >> 3 === (d > 0 ? 1 : 6)) options.add(from + d * 2);
      }
      const dest = [...options].filter((to) => to >= 0 && to < 64 && !p.board.king.has(to) && (!p.board[color].has(to) || piece.role !== "pawn" || from % 8 !== to % 8));
      if (piece.role === "king") for (const side2 of ["a", "h"]) {
        const rook = p.castles.rook[color][side2];
        if (rook == null || !p.board[color].has(rook) || !p.board.rook.has(rook)) continue;
        if (p.castles.path[color][side2].intersects(p.board.occupied)) continue;
        if (!dest.includes(rook)) dest.push(rook);
        if (variant2 !== "960") dest.push(kingCastlesTo(color, side2));
      }
      map.set(makeSquare(from), dest.map(makeSquare));
    }
    return map;
  }
  function projected(pos, queue2, color) {
    const p = pos.clone();
    let valid = 0;
    for (const move of queue2) {
      if (!p.board[color].has(move.from)) break;
      p.turn = color;
      if (p.board[color].has(move.to)) {
        const castle = p.board.king.has(move.from) && Object.values(p.castles.rook[color]).includes(move.to);
        if (!castle) {
          p.castles.discardRook(move.to);
          p.board.take(move.to);
        }
      }
      p.play(move);
      valid++;
    }
    p.turn = opposite(color);
    return { position: p, valid };
  }
  function recordEnding(node2, headers) {
    const score = headers.get("Result");
    if (["1-0", "0-1", "1/2-1/2"].includes(score)) node2.ending = { score, reason: headers.get("Termination") || "" };
  }
  function gameResult(node2) {
    const actual = outcome(node2);
    const declared = node2.ending;
    if (!actual && !declared) return;
    const score = actual ? actual.startsWith("white") ? "1-0" : actual.startsWith("black") ? "0-1" : "1/2-1/2" : declared.score;
    const winner = score === "1-0" ? "white" : score === "0-1" ? "black" : null;
    const reason = actual || declared.reason || "";
    const detail = /checkmate/i.test(reason) ? "Checkmate" : /insufficient/i.test(reason) ? "Insufficient material" : /stalemate/i.test(reason) ? "Stalemate" : /repetition/i.test(reason) ? "Repetition" : /fifty|50.move/i.test(reason) ? "50-move rule" : /resign/i.test(reason) ? "Resignation" : /time|flag/i.test(reason) ? "Time up" : /agreement/i.test(reason) ? "Agreement" : "";
    const title = [score, winner ? winner === "white" ? "White wins" : "Black wins" : "Draw", detail].filter(Boolean).join(" \xB7 ");
    const marks = ["white", "black"].map((side2) => ({
      square: node2.pos.board.kingOf(side2),
      kind: !winner ? "draw" : winner === side2 ? "won" : "lost",
      icon: !winner ? "\xBD" : winner === side2 ? "\u265B" : detail === "Checkmate" ? "#" : detail === "Time up" ? "\u25F7" : "\u2691"
    }));
    return { title, marks, score };
  }

  // engine.js
  var worker;
  var ready = false;
  var current;
  var pending;
  function send(s) {
    worker.postMessage(s);
  }
  function pump() {
    if (!ready || current || !pending) return;
    current = pending;
    pending = null;
    const { fen: fen2, variant: variant2, skill, multi, ms } = current;
    send("setoption name UCI_Chess960 value " + (variant2 === "960"));
    send("setoption name MultiPV value " + multi);
    send("setoption name Skill Level value " + skill);
    send("position fen " + fen2);
    send("go movetime " + ms);
  }
  function init() {
    worker = new Worker("stockfish.js");
    worker.onerror = () => {
      const task = pending || current;
      worker.terminate();
      worker = null;
      ready = false;
      current = pending = null;
      task?.fail(Error("Stockfish failed to load. Reload the page to retry."));
    };
    worker.onmessage = ({ data }) => {
      const s = String(data);
      if (s === "uciok") {
        send("setoption name Hash value 16");
        send("isready");
      }
      if (s === "readyok") {
        ready = true;
        pump();
      }
      if (!current) return;
      if (s.startsWith("bestmove ")) {
        const job = current;
        current = null;
        job.done({ best: s.split(" ")[1], lines: job.lines.filter(Boolean) });
        pump();
        return;
      }
      const m = s.match(/^info depth (\d+).*?multipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)$/);
      if (!m || /bound/.test(s)) return;
      const sign = current.fen.split(" ")[1] === "w" ? 1 : -1;
      current.lines[m[2] - 1] = { depth: +m[1], [m[3]]: sign * Number(m[4]), moves: m[5].trim().split(/\s+/) };
    };
    send("uci");
  }
  function stop() {
    pending?.done(null);
    pending = null;
    if (current) {
      current.done(null);
      send("stop");
    }
  }
  function search(fen2, variant2, { ms = 500, multi = 1, skill = 20 } = {}) {
    stop();
    if (!worker) init();
    return new Promise((done, fail) => {
      pending = { fen: fen2, variant: variant2, ms, multi, skill, done, fail, lines: [] };
      pump();
    });
  }

  // watch.js
  var $ = (id) => document.getElementById(id);
  function el(tag, cls = "", text = "") {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = text;
    return e;
  }
  function button(label, fn, cls = "") {
    const b = el("button", cls, label);
    b.onclick = fn;
    return b;
  }
  function link(label, url) {
    const a = el("a", "", label);
    if (/^https:\/\//.test(url)) {
      a.href = url;
      a.rel = "noopener";
      a.target = "_blank";
    }
    return a;
  }
  function photo(url, credit) {
    const i = el("img");
    i.alt = "";
    i.loading = "lazy";
    i.referrerPolicy = "strict-origin-when-cross-origin";
    if (credit) i.title = "Photo \xA9 " + credit;
    i.onerror = () => i.remove();
    i.src = url;
    return i;
  }
  var date = (t) => t ? new Date(t).toLocaleString(void 0, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Time TBA";
  function player(g, c) {
    const h = g.headers, k = c === "white" ? "White" : "Black";
    return { name: h.get(k) || k, title: h.get(k + "Title"), rating: Number(h.get(k + "Elo")) || 0, id: h.get(k + "FideId") };
  }
  function parse(text) {
    return parsePgn(text).map((g, i) => {
      const white = player(g, "white"), black = player(g, "black");
      return { white, black, board: i + 1, g, result: g.headers.get("Result") || "*", id: g.headers.get("GameURL") || String(i + 1) };
    });
  }
  function decode(game) {
    if (game.nodes) return game.nodes;
    let n = root(startingPosition(game.g.headers).unwrap());
    n.time = {};
    for (const item of game.g.moves.mainline()) {
      const m = parseSan(n.pos, item.san);
      if (!m) return game.nodes = path(n);
      const side2 = n.pos.turn;
      n = advance(n, m, "standard");
      n.time = { ...n.parent.time };
      for (const note of item.comments || []) {
        const { clock: seconds, evaluation } = parseComment(note);
        if (evaluation) n.score = evaluation.mate != null ? { mate: evaluation.mate } : { cp: Math.round(100 * evaluation.pawns) };
        if (seconds != null) n.time[side2] = seconds;
      }
    }
    recordEnding(n, game.g.headers);
    return game.nodes = path(n);
  }
  var themes = ["wood", "green", "blue", "brown", "plum", "slate"];
  function board(n, theme, flip) {
    const view = el("div", "tvBoard " + theme);
    for (const last of n.last || []) square(last, el("i"));
    for (const [sq, p] of n.pos.board) {
      const img = el("img");
      img.alt = "";
      img.src = "insights-art/" + p.color[0] + roleToChar(p.role).toUpperCase() + ".svg";
      square(makeSquare(sq), img);
    }
    const end = gameResult(n);
    if (end) {
      view.title = end.title;
      for (const mark2 of end.marks) if (mark2.square != null) square(makeSquare(mark2.square), el("span", "endMark " + mark2.kind, mark2.icon));
    }
    function square(name, piece) {
      const f = name.charCodeAt(0) - 97, r = Number(name[1]) - 1;
      piece.style.left = (flip ? 7 - f : f) * 12.5 + "%";
      piece.style.top = (flip ? r : 7 - r) * 12.5 + "%";
      view.append(piece);
    }
    return view;
  }
  function clockText(s) {
    s = Math.max(0, Math.ceil(s));
    return (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + String(Math.floor(s / 60) % 60).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }
  function tick() {
    for (const t of document.querySelectorAll("#tv time[data-end],.watchGame #stage time[data-end]")) t.textContent = "\u2248 " + clockText((Number(t.dataset.end) - Date.now()) / 1e3);
  }
  function watch(request2, state, broadcast2) {
    const main = document.querySelector("main");
    state.move = (m) => broadcast2.analyze(m);
    document.querySelector("main").hidden = true;
    const tv = el("article");
    tv.id = "tv";
    document.body.append(tv);
    let birdEval = localStorage.getItem("birdEval") === "on", birdToken = 0, retryAt = 0;
    const birdScores = /* @__PURE__ */ new Map();
    function birdMeter(n, key) {
      const bar = el("span", "birdMeter"), fill = el("i");
      bar.append(fill);
      function paint(score) {
        if (score) birdScores.set(key, score);
        else score = birdScores.get(key);
        const pct = score?.mate != null ? score.mate > 0 ? 100 : 0 : 100 / (1 + Math.exp(-368208e-8 * (score?.cp || 0)));
        fill.style.height = pct + "%";
        bar.title = !score ? "Evaluating\u2026" : score.mate != null ? "M" + score.mate : (score.cp / 100).toFixed(2);
        bar.setAttribute("aria-label", bar.title);
      }
      paint(n.score);
      if (!n.score) bar.run = async () => paint(await broadcast2.score(n));
      return bar;
    }
    async function evaluateBirds(list, token) {
      for (const bar of list.querySelectorAll(".birdMeter")) {
        if (token !== birdToken || !bar.isConnected || current2 || document.hidden) return;
        if (bar.run) try {
          await bar.run();
        } catch {
          bar.title = "Engine unavailable";
        }
      }
    }
    let photos = localStorage.getItem("watchPhotos") !== "off";
    if (location.hostname.endsWith(".github.io") && !localStorage.getItem("watchPhotos")) photos = false;
    let entries = [], chosen, detail, round, games = [], current2, ply = null;
    let tab = "Games", generation = 0, query = "", limit = 6, seed = 0, refreshed = 0, busy = false;
    let theme = localStorage.getItem("watchTheme") || JSON.parse(localStorage.getItem("boardSettings") || "{}").theme || "wood";
    function leaveBoard() {
      if (main.hidden) return;
      broadcast2.reset();
      main.hidden = true;
      document.body.append(tv);
      document.body.classList.remove("watchGame");
      window.scrollTo(0, 0);
    }
    const cache2 = /* @__PURE__ */ new Map(), lastSeen = /* @__PURE__ */ new Map();
    const fetchRound = (id) => request2("broadcast/round/" + encodeURIComponent(id) + ".pgn").then(parse);
    function person(p) {
      const row = el("span", "person"), avatar2 = el("span", "portrait", p.name.charAt(0));
      const pic = detail.photos?.[p.id];
      if (photos && pic?.small) avatar2.append(photo(pic.small, pic.credit));
      row.append(avatar2);
      if (p.title) row.append(el("b", "", p.title));
      row.append(el("strong", "", p.name));
      if (p.rating) row.append(el("small", "", p.rating));
      return row;
    }
    function banner(t) {
      const cover = el("div", "cover");
      const hash = Array.from(t.name).reduce((v, c) => v + c.charCodeAt(0), 0);
      cover.style.setProperty("--hue", String([160, 204, 20, 255, 330, 185][hash % 6]));
      const art = el("div", "poster");
      for (const piece of ["b" + "BRN"[hash % 3], "w" + "NQKR"[hash % 4]]) {
        const image = el("img");
        image.alt = "";
        image.src = "insights-art/" + piece + ".svg";
        art.append(image);
      }
      cover.append(art);
      if (photos && t.image) cover.append(photo(t.image));
      return cover;
    }
    function home() {
      leaveBoard();
      generation++;
      chosen = null;
      busy = false;
      tv.replaceChildren();
      const heading = el("div", "tvRow");
      heading.append(el("h1", "", "Watch chess"), button("Refresh", directory), link("Chess.com Events \u2197", "https://www.chess.com/events"));
      const label = el("label"), toggle = el("input");
      toggle.type = "checkbox";
      toggle.checked = photos;
      toggle.onchange = () => {
        photos = toggle.checked;
        localStorage.setItem("watchPhotos", photos ? "on" : "off");
        paint(search2.value.toLowerCase());
      };
      label.append(toggle, " Event and player photos from Lichess");
      heading.append(label);
      const search2 = el("input");
      search2.type = "search";
      search2.placeholder = "Search events or locations";
      search2.oninput = () => paint(search2.value.toLowerCase());
      const groups = el("div");
      tv.append(heading, search2, groups);
      function paint(term) {
        groups.replaceChildren();
        for (const type of ["Ongoing", "Upcoming", "Completed"]) {
          let more = function() {
            for (const entry of items.slice(index, index + 6)) {
              const t = entry.tour, r = entry.round;
              const card = button("", () => open(entry), "event");
              card.append(banner(t), el("small", "", r.ongoing ? "\u25CF LIVE   \xB7   " + r.name : entry.section === "Ongoing" && !r.finished ? r.name + " \xB7 " + date(r.startsAt) : date(r.startsAt || t.dates?.[0])), el("strong", "", t.name), el("small", "", [t.info?.location, t.info?.tc].filter(Boolean).join("  \xB7  ")));
              grid.append(card);
            }
            index += 6;
            if (index < items.length) {
              const b = button("Show more", () => {
                b.remove();
                more();
              });
              grid.after(b);
            }
          };
          const items = entries.filter((e) => e.section === type && (e.tour.name + " " + (e.tour.info?.location || "")).toLowerCase().includes(term));
          const grid = el("div", "events");
          groups.append(el("h2", "", type + " \xB7 " + items.length), grid);
          if (!items.length) grid.append(el("small", "", "No matching events in the feed."));
          let index = 0;
          more();
        }
      }
      paint("");
    }
    async function directory() {
      const token = ++generation;
      tv.replaceChildren(el("h2", "", "Loading tournaments\u2026"));
      try {
        const data = await request2("broadcast/top");
        if (token !== generation) return;
        entries = ["active", "upcoming", "past"].flatMap((group) => (data[group]?.currentPageResults || data[group] || []).filter((e) => e.round && e.tour).map((e) => ({
          ...e,
          // A grouped championship can be active while its next stage is scheduled.
          section: e.round.ongoing || group === "active" ? "Ongoing" : group === "past" ? "Completed" : "Upcoming"
        })));
        entries.sort((a, b) => a.section === "Upcoming" ? a.round.startsAt - b.round.startsAt : a.section === "Completed" ? (b.round.finishedAt || b.round.startsAt) - (a.round.finishedAt || a.round.startsAt) : (b.tour.tier || 0) - (a.tour.tier || 0) || Number(!!b.round.ongoing) - Number(!!a.round.ongoing) || b.round.startsAt - a.round.startsAt);
        home();
      } catch {
        if (token === generation) tv.replaceChildren(el("p", "", "Broadcasts unavailable."), button("Retry", directory));
      }
    }
    async function open(entry) {
      leaveBoard();
      const token = ++generation;
      chosen = entry;
      busy = false;
      cache2.clear();
      lastSeen.clear();
      birdScores.clear();
      query = "";
      tab = "Games";
      current2 = null;
      games = [];
      refreshed = 0;
      tv.replaceChildren(button("\u2039 Events", home), el("h2", "", entry.tour.name));
      window.scrollTo(0, 0);
      let data;
      try {
        data = await request2("broadcast/" + encodeURIComponent(entry.tour.id));
      } catch {
      }
      if (token !== generation) return;
      if (!data && !entry.round.id) {
        tv.append(el("p", "", "Stage unavailable. Please retry."), button("Retry", () => open(entry)));
        return;
      }
      detail = data || { tour: entry.tour, rounds: [entry.round] };
      const rounds = detail.rounds;
      if (data?.tour) entry = { ...entry, tour: data.tour };
      round = rounds.find((r) => r.ongoing) || rounds.find((r) => r.id === entry.round.id) || rounds.filter((r) => r.finished).at(-1) || rounds.find((r) => r.id === detail.defaultRoundId) || rounds.at(-1) || entry.round;
      if (!round?.id) {
        tv.append(el("p", "", "Rounds have not yet been announced."));
        return;
      }
      const head = el("div", "hero"), info = el("div");
      info.append(el("h1", "", entry.tour.name), el("small", "", [entry.tour.info?.format, entry.tour.info?.tc, entry.tour.info?.location].filter(Boolean).join(" \xB7 ")));
      head.append(banner(entry.tour), info);
      const bar = el("div", "tvRow"), tabs = el("div", "tvRow tabs"), body = el("section"), sync = el("small");
      sync.id = "sync";
      body.id = "tvBody";
      tabs.id = "tabs";
      const select2 = el("select");
      select2.id = "round";
      select2.ariaLabel = "Round";
      for (const r of rounds) select2.add(new Option(r.name + (r.ongoing ? " \xB7 Live" : ""), r.id));
      select2.value = round.id;
      select2.onchange = () => changeRound(rounds.find((r) => r.id === select2.value));
      bar.append(button("\u2039 Events", home));
      const stages = detail.group?.tours;
      if (stages?.length > 1) {
        const picker = el("select");
        picker.id = "stagePicker";
        picker.ariaLabel = "Championship stage";
        for (const stage of stages) picker.add(new Option((stage.live ? "Live \xB7 " : "") + stage.name, stage.id));
        picker.value = entry.tour.id;
        picker.onchange = () => {
          const next = stages.find((t) => t.id === picker.value);
          open({ tour: { id: next.id, name: detail.group.name + " \xB7 " + next.name }, round: {}, section: entry.section });
        };
        bar.append(picker);
      }
      bar.append(select2, button("Refresh", () => refresh(true)), sync);
      if (entry.tour.url) bar.append(link("Broadcast \u2197", entry.tour.url));
      for (const name of ["Games", "Bird\u2019s view", "Standings", "Results", "Schedule"]) tabs.append(button(name, () => {
        current2 = null;
        query = "";
        tab = name;
        render2();
      }));
      tv.replaceChildren(head, bar, tabs, body);
      if (!data) info.append(el("p", "", "Limited schedule \xB7 event details unavailable"));
      render2();
      refresh();
    }
    function changeRound(r) {
      if (!r) return;
      generation++;
      busy = false;
      round = r;
      $("round").value = r.id;
      current2 = null;
      tab = "Games";
      query = "";
      games = cache2.get(r.id) || [];
      refreshed = 0;
      render2();
      refresh();
    }
    async function refresh(force = false) {
      if (!chosen || busy || Date.now() < retryAt) return;
      const token = generation;
      busy = true;
      $("sync").textContent = "Updating\u2026";
      try {
        const fresh = round.finished && cache2.has(round.id) && !force ? cache2.get(round.id) : await fetchRound(round.id);
        if (token !== generation) return;
        const previous = current2 && games.find((g) => g.id === current2);
        const incoming = current2 && fresh.find((g) => g.id === current2);
        if (previous && incoming && ply === null && !broadcast2.analyzing) {
          const before = decode(previous), after = decode(incoming);
          if (after.length > before.length && before.every((n, i) => n.code === after[i].code)) {
            const moves = after.slice(before.length);
            if (moves.length > 4) broadcast2.cue(moves.at(-1).san);
            else moves.forEach((n, i) => setTimeout(() => {
              if (generation === token && current2 === incoming.id && ply === null && !broadcast2.analyzing && !document.hidden) broadcast2.cue(n.san);
            }, i * 190));
          }
        }
        if (previous && !incoming) {
          $("sync").textContent = "Waiting for board update\u2026";
          return;
        }
        games = fresh;
        cache2.set(round.id, games);
        refreshed = Date.now();
        $("sync").textContent = "Updated " + (/* @__PURE__ */ new Date()).toLocaleTimeString();
        if (broadcast2.analyzing) {
          const live = games.find((g) => g.id === current2);
          if (live && $("played")) {
            const latest = decode(live).at(-1);
            $("played").textContent = "Latest \xB7 " + (latest.san ? latest.number + " " + latest.san : "Starting position");
          }
          return;
        }
        if (tab !== "Schedule" && tab !== "Standings") {
          const focused = document.activeElement === $("tvBody").querySelector("input");
          const caret = focused ? document.activeElement.selectionStart : 0;
          render2();
          if (focused) {
            const input2 = $("tvBody").querySelector("input");
            input2?.focus({ preventScroll: true });
            input2?.setSelectionRange(caret, caret);
          }
        } else if (tab === "Standings") standings();
      } catch (err) {
        if (token === generation) {
          if (err.message.includes("429")) retryAt = Date.now() + 6e4;
          $("sync").textContent = "Update failed \xB7 retrying automatically";
        }
      } finally {
        if (token === generation) busy = false;
      }
    }
    function render2() {
      birdToken++;
      if (!current2) leaveBoard();
      for (const b of $("tabs").children) b.setAttribute("aria-pressed", b.textContent === tab);
      const body = $("tvBody");
      body.replaceChildren();
      if (tab === "Schedule") {
        for (const r of detail.rounds) {
          const row = button("", () => changeRound(r), "match");
          row.append(el("strong", "", r.name), el("small", "", date(r.startsAt)), el("span", "", r.ongoing ? "Live" : r.finished ? "Finished" : "Scheduled"));
          body.append(row);
        }
        return;
      }
      if (tab === "Standings") return standings();
      const controls = el("div", "tvRow"), list = el("div");
      list.id = "list";
      body.append(controls, list);
      if (current2) {
        const game = games.find((g) => g.id === current2);
        if (game) return single(game, controls, list);
        current2 = null;
        leaveBoard();
      }
      const filter = el("input");
      filter.type = "search";
      filter.placeholder = "Find a player";
      filter.value = query;
      filter.oninput = () => {
        query = filter.value;
        paint();
      };
      controls.append(filter);
      if (tab === "Bird\u2019s view") {
        const count = el("select");
        count.ariaLabel = "Boards";
        for (const i of [2, 4, 6, 9, 12]) count.add(new Option(i + " boards", i));
        count.value = limit;
        count.onchange = () => {
          limit = +count.value;
          paint();
        };
        controls.append(count);
        palette(controls);
        const label = el("label"), check = el("input");
        check.type = "checkbox";
        check.id = "birdEval";
        check.checked = birdEval;
        check.onchange = () => {
          birdEval = check.checked;
          localStorage.setItem("birdEval", birdEval ? "on" : "off");
          paint();
        };
        label.append(check, "Evaluation bars");
        controls.append(label);
      }
      function paint() {
        const items = games.filter((g) => (tab !== "Results" || g.result !== "*") && (g.white.name + " " + g.black.name).toLowerCase().includes(query.toLowerCase()));
        list.replaceChildren();
        list.className = "";
        if (!items.length) {
          list.append(el("p", "", !refreshed ? "Loading boards\u2026" : query ? "No matching players." : tab === "Results" ? "No finished games in this round." : "Waiting for pairings."));
          return;
        }
        if (tab === "Bird\u2019s view") {
          list.className = "birds";
          items.sort((a, b) => Number(b.result === "*") - Number(a.result === "*") || b.white.rating + b.black.rating - a.white.rating - a.black.rating);
          for (const g of items.slice(0, limit)) {
            const b = button("", () => select(g), "mini");
            b.append(frame(g, null, false));
            list.append(b);
          }
          if (birdEval) evaluateBirds(list, ++birdToken);
        } else for (const g of items) {
          const row = button("", () => select(g), "match");
          row.append(person(g.white), el("b", "", g.result === "*" ? round.ongoing ? "Live" : "vs" : g.result), person(g.black));
          list.append(row);
        }
      }
      paint();
      if (tab === "Bird\u2019s view") body.append(el("small", "", "Highest combined ratings first. \u2248 clocks count down from the last reported move."));
    }
    function select(g) {
      current2 = g.id;
      ply = null;
      render2();
    }
    function palette(controls) {
      const select2 = el("select");
      select2.ariaLabel = "Board color";
      for (const t of [...themes, "random"]) select2.add(new Option(t[0].toUpperCase() + t.slice(1), t));
      select2.value = theme;
      select2.onchange = () => {
        theme = select2.value;
        localStorage.setItem("watchTheme", theme);
        render2();
      };
      controls.append(select2, button("Shuffle colors", () => {
        seed += 1 + Math.floor(Math.random() * 5);
        theme = "random";
        localStorage.setItem("watchTheme", theme);
        render2();
      }));
    }
    function frame(g, index, flip, individual = false) {
      const box = el("div", "frame");
      let nodes;
      try {
        nodes = decode(g);
      } catch {
        box.textContent = "Position unavailable";
        return box;
      }
      const n = nodes[Math.min(index ?? Infinity, nodes.length - 1)];
      const color = theme === "random" ? themes[(seed + g.board * 5) % themes.length] : theme;
      const live = index === null && g.result === "*" && round.ongoing;
      if (live && lastSeen.get(g.id)?.ply !== n.ply) lastSeen.set(g.id, { ply: n.ply, at: refreshed });
      function strip(side2) {
        const row = el("div", "tvRow strip"), time = el("time");
        const value = n.time[side2];
        time.textContent = value != null ? clockText(value) : "\u2014";
        if (live && side2 === n.pos.turn && value != null) {
          time.dataset.end = lastSeen.get(g.id).at + value * 1e3;
          time.className = "running";
          time.textContent = "\u2248 " + clockText((Number(time.dataset.end) - Date.now()) / 1e3);
        }
        row.append(person(g[side2]), time);
        return row;
      }
      if (individual) {
        const following = index === null;
        const status = following ? g.result === "*" ? "Following" : g.result : "Replay";
        const follow = () => {
          broadcast2.reset(true);
          ply = null;
          render2();
          if (!round.finished) refresh(true);
        };
        const players = (orientation2) => {
          for (const [id, side2] of [["top", orientation2 === "white" ? "black" : "white"], ["bottom", orientation2]]) {
            const row = strip(side2);
            if (broadcast2.analyzing) row.querySelector("time").remove();
            $(id).replaceChildren(...row.childNodes);
          }
          for (const t of themes) $("board").classList.toggle(t, t === color);
        };
        broadcast2.attach({ id: g.id, node: n, players, follow, following, status });
        return follow;
      }
      const surface = el("div", "birdSurface");
      surface.append(board(n, color, flip));
      if (birdEval) surface.append(birdMeter(n, round.id + ":" + g.id));
      box.append(strip(flip ? "white" : "black"), surface, strip(flip ? "black" : "white"));
      const played = el("small", "", gameResult(n)?.title || (n.san ? n.number + " " + n.san : "Starting position") + " \xB7 " + (index !== null ? "Replay" : g.result === "*" ? "Following" : g.result));
      if (current2) played.id = "played";
      box.append(played);
      return box;
    }
    function single(g, controls, list) {
      controls.append(button("\u2039 Back to boards", () => {
        current2 = null;
        render2();
      }));
      palette(controls);
      try {
        decode(g);
      } catch {
        leaveBoard();
        list.textContent = "Position unavailable";
        return;
      }
      if (main.hidden) {
        document.body.classList.add("watchGame");
        $("extra").hidden = true;
        document.querySelector("main aside").append(tv);
        main.hidden = false;
      }
      const follow = frame(g, ply, false, true);
      const end = g.nodes.length - 1;
      const at = Math.min(ply ?? end, end), n = g.nodes[at];
      const played = el("strong", "", (n.san ? n.number + " " + n.san : "Starting position") + " \xB7 " + (ply !== null ? "Replay" : g.result === "*" ? "Following" : g.result));
      played.id = "played";
      const tools = el("div", "tvRow watchSteps");
      function seek(index) {
        if (index !== at) broadcast2.cue(g.nodes[index === at - 1 ? at : index].san || g.nodes[at].san);
        ply = index;
        render2();
      }
      function step(text, id, index) {
        const b = button(text, () => seek(index));
        b.id = id;
        b.disabled = index === at;
        tools.append(b);
      }
      step("\u2039 Back", "prevMove", Math.max(0, at - 1));
      step("Next \u203A", "step", Math.min(end, at + 1));
      const latest = button("Follow", () => {
        if (at !== end) broadcast2.cue(g.nodes[end].san);
        follow();
      });
      latest.id = "follow";
      tools.append(latest, button("Analyze", () => broadcast2.analyze()));
      const moves = el("div", "relayMoves");
      g.nodes.slice(1).forEach((m, i) => {
        const b = button((i % 2 === 0 ? m.number + " " : "") + m.san, () => seek(i + 1));
        b.setAttribute("aria-pressed", i + 1 === at);
        moves.append(b);
      });
      list.append(played, tools, moves, el("small", "relayInfo", "Move a piece to explore a variation. \u2248 Clocks are estimates from the broadcast."));
      const selected = moves.querySelector("[aria-pressed=true]");
      if (selected) moves.scrollTop = selected.offsetTop - moves.clientHeight / 2;
    }
    function standings() {
      const body = $("tvBody");
      body.replaceChildren();
      const points = /* @__PURE__ */ new Map();
      for (const all of cache2.values()) for (const g of all) {
        if (!["1-0", "0-1", "1/2-1/2"].includes(g.result)) continue;
        for (const side2 of ["white", "black"]) {
          const p = g[side2], key = p.id || p.name;
          const row = points.get(key) || { p, score: 0, count: 0 };
          row.count++;
          row.score += g.result === "1/2-1/2" ? 0.5 : Number(g.result === (side2 === "white" ? "1-0" : "0-1"));
          points.set(key, row);
        }
      }
      const rounds = detail.rounds.filter((r) => r.finished || r.ongoing || r.id === round.id);
      const missing = rounds.filter((r) => !cache2.has(r.id));
      const tools = el("div", "tvRow");
      body.append(tools);
      tools.append(el("small", "", cache2.size + " rounds loaded \xB7 Broadcast points only. Byes, tie-breaks and unbroadcast games excluded."));
      const official = detail.tour.info?.standings;
      if (official) tools.append(link("Official standings \u2197", official));
      if (missing.length) tools.append(button(busy ? "Loading rounds\u2026" : "Include all played rounds", async () => {
        if (busy) return;
        busy = true;
        const token = generation;
        let failed = false;
        try {
          for (const r of missing) {
            if (token !== generation || tab !== "Standings") break;
            $("sync").textContent = "Loading " + r.name;
            const rows = await fetchRound(r.id);
            if (token !== generation) return;
            cache2.set(r.id, rows);
            if (r.id === round.id) {
              games = rows;
              refreshed = Date.now();
            }
            if (tab === "Standings") standings();
          }
        } catch {
          failed = true;
        } finally {
          if (token === generation) {
            busy = false;
            $("sync").textContent = failed ? "Some rounds unavailable" : "Updated";
            if (tab === "Standings") standings();
          }
        }
      }));
      for (const row of [...points.values()].sort((a, b) => b.score - a.score || b.p.rating - a.p.rating)) {
        const line = el("div", "match");
        line.append(person(row.p), el("small", "", row.count + " games"), el("strong", "", row.score + " pts"));
        body.append(line);
      }
      if (!points.size) body.append(el("p", "", "No completed games loaded."));
    }
    document.addEventListener("keydown", (event) => {
      if (!current2 || broadcast2.analyzing || event.target.closest("input,textarea,select,[contenteditable]") || document.querySelector("dialog[open]")) return;
      if (event.key === "ArrowLeft") $("prevMove")?.click();
      if (event.key === "ArrowRight") $("step")?.click();
    });
    directory();
    setInterval(tick, 500);
    function autoRefresh() {
      if (!chosen || !$("sync") || document.hidden || !round || tab === "Schedule" || tab === "Standings") return;
      if (!round.finished || games.some((g) => g.result === "*")) refresh(true);
    }
    setInterval(autoRefresh, 6e3);
    document.addEventListener("visibilitychange", autoRefresh);
    window.addEventListener("pageshow", autoRefresh);
  }

  // extra.js
  var $2 = (id) => document.getElementById(id);
  function el2(tag, text, click) {
    const e = document.createElement(tag);
    e.textContent = text;
    if (click) e.onclick = click;
    return e;
  }
  var button2 = (s, f) => el2("button", s, f);
  function library({ current: current2, open }) {
    const read = () => JSON.parse(localStorage.getItem("studyBook") || "[]");
    const write = (items) => localStorage.setItem("studyBook", JSON.stringify(items));
    const notes = $2("notes"), area = notes.querySelector("textarea");
    let active;
    function render2(n, analysis) {
      notes.hidden = !analysis || !active;
      if (!notes.hidden) {
        notes.firstElementChild.textContent = active.name + " / " + active.chapter;
        area.value = n.note || "";
      }
    }
    area.oninput = () => current2().node.note = area.value;
    function save(id, name, chapter) {
      const { node: node2, variant: variant2, orientation: orientation2 } = current2(), first = path(node2)[0];
      const encode = (n) => ({ move: n.code, ending: n.ending, note: n.note, here: n === node2, preferred: n.preferred?.code, children: n.children.map(encode) });
      const item = { id, name, chapter, variant: variant2, orientation: orientation2, start: fen(first.pos), tree: encode(first) };
      try {
        write([item, ...read().filter((x) => x.id !== id)]);
      } catch {
        alert("Storage full. Chapter could not be saved.");
        return;
      }
      active = item;
      render2(node2, true);
      $2("library").close();
    }
    notes.lastElementChild.onclick = () => {
      save(active.id, active.name, active.chapter);
      notes.lastElementChild.textContent = "Saved";
      setTimeout(() => notes.lastElementChild.textContent = "Save chapter", 1100);
    };
    function restore(item) {
      let selected;
      function walk(n, data) {
        if (data.here) selected = n;
        n.note = data.note;
        n.ending = data.ending;
        for (const c of data.children) {
          const child = advance(n, parseUci(c.move), item.variant);
          if (c.move === data.preferred) n.preferred = child;
          walk(child, c);
        }
      }
      walk(root(position(item.start)), item.tree);
      active = item;
      $2("library").close();
      open(selected, item.variant, item.orientation);
    }
    $2("saveStudy").onclick = () => save(Date.now(), $2("studyName").value.trim() || "My study", $2("chapter").value.trim() || "Chapter " + (read().length + 1));
    $2("dismiss").onclick = () => $2("library").close();
    function list() {
      const shelf = $2("shelf");
      shelf.replaceChildren();
      const items = read().sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
      if (!items.length) shelf.append(el2("small", "No chapters yet. Save this position or close and build a line first."));
      let last;
      for (const item of items) {
        if (last !== item.name) shelf.append(el2("strong", last = item.name));
        const row = el2("div", "");
        row.className = "spread";
        row.append(button2(item.chapter, () => restore(item)), button2("Delete", () => {
          if (confirm("Delete this chapter?")) {
            write(read().filter((i) => i.id !== item.id));
            if (active?.id === item.id) {
              active = null;
              notes.hidden = true;
            }
            list();
          }
        }));
        shelf.append(row);
      }
    }
    $2("studies").onclick = () => {
      list();
      $2("studyName").value = active?.name || "";
      $2("chapter").value = "";
      $2("library").showModal();
    };
    return { render: render2, clear() {
      active = null;
      notes.hidden = true;
    } };
  }
  async function request(route) {
    const response = await fetch("https://lichess.org/api/" + route, { cache: route.startsWith("broadcast/") ? "no-store" : "default", signal: AbortSignal.timeout(15e3) });
    if (!response.ok) throw Error("Feed returned " + response.status);
    return route.endsWith(".pgn") ? response.text() : response.json();
  }
  function activities(section2, show, cue2, broadcast2) {
    const state = { names: { white: "White", black: "Black" }, ready: false };
    const panel = $2("extra");
    document.title = "Chess Insights \xB7 " + (section2 === "watch" ? "Watch" : "Puzzles");
    if (section2 === "watch") state.start = () => watch(request, state, broadcast2);
    else puzzles(panel, state, show, cue2, broadcast2);
    return state;
  }
  function puzzles(panel, state, show, cue2, review2) {
    let puzzleId, reviewing = false, finished = false;
    const badge = el2("div", "");
    badge.id = "puzzleResult";
    badge.hidden = true;
    badge.setAttribute("role", "status");
    $2("stage").insertBefore(badge, $2("stage").querySelector(".tools"));
    function feedback(correct, text) {
      review2.effect(correct ? "success" : "wrong");
      const mark2 = correct ? "\u2713" : "\u2715";
      badge.className = correct ? "correct" : "wrong";
      badge.hidden = false;
      badge.textContent = mark2 + " " + text;
      const stamp = el2("span", mark2);
      stamp.className = badge.className;
      stamp.title = text;
      $2("attempts").append(stamp);
      $2("attempts").scrollLeft = $2("attempts").scrollWidth;
    }
    function clear() {
      if (reviewing) {
        review2.puzzle(null);
        reviewing = false;
      }
      badge.hidden = true;
    }
    let version = 0, deck = [], kind, score, misses, end, interval, n, steps, index, seen;
    function menu() {
      clear();
      version++;
      clearInterval(interval);
      state.ready = false;
      state.names = { white: "White", black: "Black" };
      show(root(), "white");
      panel.innerHTML = '<p class="eyebrow">TRAINING</p><h1>Play puzzles</h1>';
      for (const [key, title] of [["daily", "Daily puzzle"], ["rush3", "Puzzle Rush \xB7 3 min"], ["rush5", "Puzzle Rush \xB7 5 min"], ["streak", "Puzzle Streak"], ["practice", "Practice \xB7 unlimited"]]) {
        const record = localStorage.getItem("record-" + key);
        panel.append(button2(title + (record ? "  \xB7  Best " + record : ""), () => start(key)));
      }
      panel.append(el2("small", "Rush ends after three misses or when time runs out. Streak ends on the first miss. Puzzles by Lichess."));
    }
    state.start = menu;
    function start(key) {
      clear();
      finished = false;
      kind = key;
      score = misses = end = 0;
      deck = [];
      seen = /* @__PURE__ */ new Set();
      panel.innerHTML = '<p class="eyebrow">TRAINING</p><h2></h2><div id="runScore"></div><div id="attempts" aria-label="Attempt history"></div><strong id="status"></strong><div class="choices" id="actions"></div><small id="credit"></small>';
      panel.querySelector("h2").textContent = key === "daily" ? "Daily puzzle" : key === "streak" ? "Puzzle Streak" : key === "practice" ? "Practice" : "Puzzle Rush";
      panel.append(button2("All modes", menu));
      next();
    }
    function finish(reason) {
      if (finished) return;
      finished = true;
      const expired = Date.now() >= end;
      if (expired) review2.effect("timeout");
      $2("runScore").classList.add("rushComplete");
      badge.hidden = false;
      badge.className = "rushComplete";
      badge.textContent = "Rush complete \xB7 " + score + " solved";
      ++version;
      clearInterval(interval);
      state.ready = false;
      if (n) show(n);
      $2("actions").hidden = false;
      $2("promote").close();
      $2("status").textContent = expired ? "Time is up." : reason;
      $2("actions").replaceChildren(button2("Play again", () => start(kind)));
    }
    function update() {
      if (finished) return false;
      const secs = Math.max(0, Math.ceil((end - Date.now()) / 1e3));
      $2("runScore").textContent = score + " solved" + (end ? " \xB7 " + misses + "/3 misses \xB7 " + Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : "");
      if (end && !secs) {
        finish("Time is up.");
        return false;
      }
      return true;
    }
    async function next() {
      const id = ++version;
      state.ready = false;
      $2("actions").replaceChildren();
      $2("status").textContent = "Loading puzzle\u2026";
      $2("credit").textContent = "";
      try {
        if (!deck.length) {
          const data = await request(kind === "daily" ? "puzzle/daily" : "puzzle/batch/mix?nb=30");
          if (version !== id) return;
          deck = (data.puzzles || [data]).map((d) => ({ ...d.puzzle, pgn: d.game?.pgn })).filter((p2) => (p2.fen || p2.pgn) && p2.solution?.length && !seen.has(p2.id)).sort((a, b) => a.rating - b.rating);
        }
        const p = deck.shift();
        seen.add(p.id);
        puzzleId = p.id;
        badge.hidden = true;
        n = p.fen ? root(position(p.fen)) : load(p.pgn, false).node;
        steps = p.solution;
        if (!n.pos.isLegal(parseUci(steps[0]))) throw Error("Invalid puzzle position");
        index = 0;
        if (p.lastMove) n.last = [p.lastMove.slice(0, 2), p.lastMove.slice(2)];
        state.names = { [n.pos.turn]: "You \xB7 " + n.pos.turn, [n.pos.turn === "white" ? "black" : "white"]: "Opponent" };
        state.ready = true;
        show(n, n.pos.turn);
        $2("status").textContent = (n.pos.turn === "white" ? "White" : "Black") + " to move";
        $2("credit").textContent = "Lichess #" + p.id + " \xB7 " + p.rating + (kind === "daily" && localStorage.getItem("solvedDaily") === p.id ? " \xB7 \u2713 Completed" : "");
        if (!end && kind.startsWith("rush")) {
          end = Date.now() + Number(kind.at(-1)) * 6e4;
          interval = setInterval(update, 200);
        }
        update();
        if (kind === "practice" || kind === "daily") $2("actions").append(button2("Show solution", () => {
          state.ready = false;
          const line = [];
          for (const code of steps.slice(index)) {
            n = advance(n, parseUci(code), "standard");
            line.push(n.san);
          }
          show(n);
          $2("status").textContent = line.join(" ");
          $2("actions").replaceChildren(button2(kind === "daily" ? "Retry" : "Next puzzle", kind === "daily" ? () => start(kind) : next));
        }));
      } catch {
        if (id !== version) return;
        state.ready = false;
        clearInterval(interval);
        $2("status").textContent = "Puzzle feed unavailable. Check your connection and try again later.";
        $2("actions").replaceChildren(button2("Restart", () => start(kind)));
      }
    }
    state.move = (m) => {
      if (!state.ready || !update()) return show(n);
      const played = advance(n, m, "standard");
      if (played.code !== steps[index] && !played.pos.isCheckmate()) {
        misses++;
        feedback(false, kind === "streak" ? "Wrong move \xB7 Streak ended" : "Wrong move");
        if (kind === "daily" || kind === "streak") {
          version++;
          state.ready = false;
          reviewing = true;
          $2("status").textContent = played.san + " was incorrect. Explore the position or step back to try another line.";
          $2("actions").replaceChildren(button2("Before mistake", () => review2.puzzle(n)), button2(kind === "daily" ? "Retry puzzle" : "New streak", () => start(kind)));
          review2.puzzle(played);
          return;
        }
        show(n);
        if (misses === 3 && end) {
          update();
          finish("Three misses. The move was " + makeSan(n.pos, parseUci(steps[index])));
          return;
        }
        $2("status").textContent = end ? "Miss \xB7 next puzzle" : "Try another move.";
        if (end) {
          state.ready = false;
          update();
          const id2 = version;
          setTimeout(() => {
            if (id2 === version) next();
          }, 850);
        }
        return;
      }
      n = played;
      index++;
      state.ready = false;
      show(n);
      const id = version;
      if (index >= steps.length || n.pos.isCheckmate()) {
        score++;
        if (!update()) return;
        feedback(true, "Puzzle completed");
        if (kind === "daily") localStorage.setItem("solvedDaily", puzzleId);
        $2("status").textContent = "Solved!";
        $2("actions").replaceChildren();
        if (end || kind === "streak") {
          const k = "record-" + kind;
          localStorage.setItem(k, Math.max(score, Number(localStorage.getItem(k))));
          setTimeout(() => {
            if (id === version) next();
          }, 850);
        } else $2("actions").append(button2("Next puzzle", kind === "daily" ? () => start("practice") : next));
      } else {
        cue2(n.san);
        $2("actions").hidden = true;
        setTimeout(() => {
          if (id !== version) return;
          n = advance(n, parseUci(steps[index++]), "standard");
          cue2(n.san);
          state.ready = true;
          show(n);
          $2("actions").hidden = false;
          $2("status").textContent = "Keep going";
        }, 340);
      }
    };
  }

  // app.js
  var clock = null;
  var activity;
  var study;
  var broadcastGame;
  var puzzleReview = false;
  var $3 = (id) => document.getElementById(id);
  var bots = [
    ["Pip", "\u{1F423}", "#f3d292", 1, "Learning the basics"],
    ["Fern", "\u{1F98A}", "#edac88", 4, "Plays a lively game"],
    ["Sage", "\u{1F989}", "#a6d3c1", 7, "A patient opponent"],
    ["Engine", "\u265C", "#b2bce6", 10, "Stockfish at full strength"]
  ];
  var prefs = { theme: "wood", coords: true, legal: true, premoves: true, sounds: true, animation: "normal", inputMode: "both", lastMove: true, check: true, drawing: true, ghost: true, grades: true, evalBar: true, bestArrow: false, threats: false, queen: false, multi: "3", duration: "1500", ...JSON.parse(localStorage.getItem("boardSettings") || "{}") };
  if (typeof prefs.animation === "boolean") prefs.animation = prefs.animation ? "normal" : "off";
  var animated;
  var cap = (s) => s[0].toUpperCase() + s.slice(1);
  var review = createMoveReview(ReviewChess);
  var { TAG_LABEL, TAG_COLOR, glyphHtml } = reviewBadges;
  var node = root();
  var mode = "setup";
  var variant = "standard";
  var side = "white";
  var mine = "white";
  var orientation = "white";
  var opponent = 1;
  var level = 4;
  var queue = [];
  var result = "";
  var epoch = 0;
  var choice;
  var gameStart = null;
  var resume = null;
  var shown;
  var cache = /* @__PURE__ */ new Map();
  var batchToken = 0;
  var effect = boardEffects(() => prefs.sounds && section === "puzzles");
  var queueSound = premoveSound(() => prefs.sounds);
  var audio = Object.fromEntries(["Move", "Capture", "Castle", "Check", "Checkmate"].map((name) => [name, new Audio("insights-sounds/" + name + ".mp3")]));
  function cue(san) {
    if (!prefs.sounds) return;
    const a = audio[san.endsWith("#") ? "Checkmate" : san.endsWith("+") ? "Check" : san.startsWith("O-O") ? "Castle" : san.includes("x") ? "Capture" : "Move"];
    a.currentTime = 0;
    a.play().catch(() => {
    });
  }
  var cg = PracticeBoard.Chessground($3("board"), {
    fen: fen(node.pos),
    movable: { free: false, events: { after: onMove } },
    premovable: { enabled: false },
    disableContextMenu: true,
    blockTouchScroll: true,
    autoCastle: false,
    events: { select: () => {
    } },
    drawable: { enabled: true }
  });
  function settings() {
    const board2 = $3("board");
    for (const theme of ["wood", "green", "brown", "blue"]) board2.classList.toggle(theme, prefs.theme === theme);
    $3("sound").textContent = prefs.sounds ? "Sound on" : "Muted";
    for (const k in prefs) {
      if (typeof prefs[k] === "boolean") $3(k).checked = prefs[k];
      else $3(k).value = prefs[k];
    }
    if (!prefs.premoves) queue = [];
    cg.set({
      coordinates: prefs.coords,
      highlight: { lastMove: prefs.lastMove, check: prefs.check },
      selectable: { enabled: prefs.inputMode !== "drag" },
      draggable: { enabled: prefs.inputMode !== "click", showGhost: prefs.ghost },
      drawable: { enabled: prefs.drawing },
      animation: { enabled: prefs.animation !== "off", duration: { fast: 110, normal: 210, slow: 460, arcade: 240 }[prefs.animation] || 0 },
      movable: { showDests: prefs.legal }
    });
    if (!prefs.drawing) cg.setShapes([]);
    cg.redrawAll();
  }
  for (const k in prefs) $3(k).onchange = () => {
    prefs[k] = typeof prefs[k] === "boolean" ? $3(k).checked : $3(k).value;
    localStorage.setItem("boardSettings", JSON.stringify(prefs));
    settings();
    render();
    if (k === "evalBar" && prefs.evalBar && (mode === "setup" || broadcastGame && mode === "extra")) {
      const target = node;
      quickScore(target).then(() => {
        if (target === node) meter(target.score);
      }).catch((e) => $3("error").textContent = e.message);
    }
    if (mode === "analysis" && ["multi", "duration", "threats", "bestArrow"].includes(k)) think();
  };
  $3("settings").onclick = () => $3("preferences").showModal();
  $3("sound").onclick = () => {
    $3("sounds").click();
    if (prefs.sounds) cue("e4");
  };
  $3("flip").onclick = () => {
    orientation = opposite(orientation);
    render();
    if (mode === "analysis") meter(node.score);
  };
  function avatar(i) {
    const [, icon, color] = bots[i] || ["", "\u2659", "#c9d6d2"];
    return '<span class="avatar" style="background:' + color + '">' + icon + "</span>";
  }
  function pickBot(i) {
    opponent = i;
    [...$3("bots").children].forEach((el3, j) => el3.setAttribute("aria-pressed", i === j));
    $3("skill").value = bots[i][3];
    $3("skill").oninput();
  }
  $3("skill").oninput = () => {
    $3("strength").textContent = "Level " + $3("skill").value + " / 10";
    if (mode === "setup") render();
  };
  bots.forEach(([name, , , strength, description], i) => {
    const el3 = document.createElement("button");
    el3.innerHTML = avatar(i) + name;
    el3.title = description + " \xB7 Level " + strength;
    el3.onclick = () => {
      pickBot(i);
      render();
    };
    $3("bots").append(el3);
  });
  function mark(key, value) {
    for (const b of document.querySelectorAll("[data-" + key + "]")) b.setAttribute("aria-pressed", b.dataset[key] === value);
  }
  function preview() {
    try {
      node = root(variant === "960" ? initial960(Number($3("seed").value)) : Chess.default());
      gameStart = null;
      $3("error").textContent = "";
      render();
      think();
    } catch (e) {
      $3("error").textContent = e.message;
    }
  }
  $3("shuffle").onclick = () => {
    $3("seed").value = Math.floor(Math.random() * 960);
    preview();
  };
  $3("seed").onchange = preview;
  for (const el3 of document.querySelectorAll("[data-variant]")) el3.onclick = () => {
    variant = el3.dataset.variant;
    mark("variant", variant);
    $3("seedRow").hidden = variant !== "960";
    if (variant === "960") $3("shuffle").click();
    else preview();
  };
  for (const el3 of document.querySelectorAll("[data-side]")) el3.onclick = () => {
    side = el3.dataset.side;
    mark("side", side);
    orientation = side === "random" ? "white" : side;
    render();
  };
  function cancel() {
    queue = [];
    cg.cancelMove();
    draw();
  }
  $3("cancel").onclick = cancel;
  $3("board").addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (queue.length) cancel();
  });
  function pieceMark(sq, type, label) {
    const el3 = document.createElement("span");
    el3.className = type;
    const i = parseSquare(sq), x = i % 8, y = 7 - (i >> 3);
    el3.style.left = (orientation === "white" ? x : 7 - x) * 12.5 + (type === "badge" ? 7.4 : 0) + "%";
    el3.style.top = (orientation === "white" ? y : 7 - y) * 12.5 + "%";
    el3.textContent = label;
    $3("board").append(el3);
    return el3;
  }
  var keys = keyboard($3("stage"), () => mode !== "setup" && !result && (mode !== "extra" || activity?.ready) && !$3("promote").open && !document.querySelector("main").hidden, (code) => {
    const waiting = mode === "play" && node.pos.turn !== mine;
    if (waiting && !prefs.premoves) return false;
    const p = waiting ? shown.clone() : shown;
    if (waiting) {
      p.turn = mine;
      p.epSquare = void 0;
      const capture = code.match(/x([a-h][1-8])/i);
      if (capture) {
        const square = parseSquare(capture[1].toLowerCase());
        if (p.board[mine].has(square) && !p.board.king.has(square)) p.board.set(square, { color: opposite(mine), role: "pawn" });
      }
    }
    const m = parseUci(code.toLowerCase()) || parseSan(p, code) || parseSan(p, code.replace(/^[kqrbn]/, (c) => c.toUpperCase()));
    if (!m || m.from == null || p.board.get(m.from)?.color !== p.turn) return false;
    const from = makeSquare(m.from), to = makeSquare(m.to);
    if (waiting ? !premoveDests(shown, mine, variant).get(from)?.includes(to) : !p.isLegal(m) && !(p.board.get(m.from).role === "pawn" && p.isLegal({ ...m, promotion: "queen" }))) return false;
    if (m.promotion && (!["queen", "knight", "bishop", "rook"].includes(m.promotion) || p.board.get(m.from).role !== "pawn" || m.to >= 8 && m.to < 56)) return false;
    onMove(from, to, m.promotion);
    return true;
  });
  function drawResult() {
    const status = $3("gameResult");
    const end = mode === "setup" || mode === "extra" && !broadcastGame ? null : gameResult(node);
    status.hidden = !end;
    status.textContent = end?.title || "";
    $3("variant").hidden = !!end;
    if (!end) return;
    for (const mark2 of end.marks) {
      if (mark2.square == null) continue;
      pieceMark(makeSquare(mark2.square), "endMark " + mark2.kind, mark2.icon).title = end.title;
    }
  }
  function draw() {
    keys.form.hidden = mode === "setup" || !!result || mode === "extra" && !activity?.ready;
    const board2 = $3("board"), p = node.pos, waiting = mode === "play" && p.turn !== mine;
    const enabled = mode === "extra" ? activity.ready : mode !== "setup" && !result && (!waiting || prefs.premoves);
    shown = p;
    if (waiting && queue.length) {
      const preview2 = projected(p, queue, mine);
      shown = preview2.position;
      queue.length = preview2.valid;
    }
    const turn = waiting ? mine : p.turn;
    cg.set({
      fen: fen(shown),
      orientation,
      turnColor: turn,
      lastMove: node.last,
      check: !queue.length && p.isCheck() ? p.turn : false,
      movable: { free: false, color: enabled ? turn : void 0, dests: !enabled ? /* @__PURE__ */ new Map() : waiting ? premoveDests(shown, mine, variant) : chessgroundDests(p, { chess960: variant === "960" }) }
    });
    if (animated !== node && prefs.animation === "arcade" && node.last) {
      const burst = pieceMark(node.last[1], "pulse", "");
      burst.onanimationend = () => burst.remove();
    }
    animated = node;
    board2.querySelectorAll(".queued,.origin,.badge,.endMark").forEach((el3) => el3.remove());
    drawResult();
    const highlights = /* @__PURE__ */ new Map();
    for (const m of queue) {
      if (!highlights.has(m.from)) highlights.set(m.from, "origin");
      highlights.set(m.to, "queued");
    }
    for (const [square, type] of highlights) pieceMark(makeSquare(square), type, "");
    $3("queue").hidden = !queue.length;
    $3("queue").firstElementChild.textContent = queue.length + " queued \xB7 " + queue.map((m) => makeSquare(m.to)).join(" \u2192 ");
    if (mode === "analysis" && prefs.grades && node.tag && node.last) {
      const icon = pieceMark(node.last[1], "badge", "");
      icon.style.backgroundColor = TAG_COLOR[node.tag];
      icon.innerHTML = glyphHtml(node.tag, "70%");
    }
  }
  function onMove(from, to, promote) {
    if (mode === "setup" || result) return draw();
    const m = { from: parseSquare(from), to: parseSquare(to) };
    const piece = shown.board.get(m.from);
    if (!piece) return draw();
    const queued = mode === "play" && node.pos.turn !== mine;
    const submit = (promotion) => {
      if (promotion) m.promotion = promotion;
      if (queued) {
        if (prefs.premoves && queue.length < 10 && piece.color === mine) {
          const castle = piece.role === "king" && Object.values(shown.castles.rook[mine]).includes(m.to);
          if (!castle && shown.board[mine].has(m.to)) m.recapture = true;
          queue.push(m);
          queueSound();
        }
        draw();
      } else if (node.pos.isLegal(m)) play(m);
      else draw();
    };
    if (piece.role === "pawn" && (m.to < 8 || m.to >= 56)) {
      if (typeof promote === "string") return submit(promote);
      if (prefs.queen) return submit("queen");
      for (const b of $3("promote").querySelectorAll("button")) promotionIcon(b, piece.color, b.dataset.key);
      choice = submit;
      $3("promote").showModal();
      placePicker();
    } else submit();
  }
  for (const role of ["queen", "rook", "bishop", "knight"]) {
    const btn2 = document.createElement("button");
    btn2.dataset.key = role === "knight" ? "N" : role[0].toUpperCase();
    btn2.onclick = () => {
      $3("promote").close();
      choice(role);
    };
    $3("promote").querySelector("div").append(btn2);
  }
  function placePicker() {
    if ($3("promote").open) centerPicker($3("promote"), $3("board"));
  }
  window.addEventListener("resize", placePicker);
  window.addEventListener("scroll", placePicker, true);
  $3("promote").onkeydown = (e) => handlePromotion(e, $3("promote"));
  $3("promote").oncancel = () => draw();
  function nextNode(n) {
    return n.preferred || n.children[0];
  }
  function jump(n) {
    if (!n || mode !== "analysis") return;
    if (n !== node) cue(n === node.parent ? node.san : n.san || node.san);
    node = n;
    render();
    think();
  }
  function btn(label, click) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = click;
    return b;
  }
  function showHistory() {
    const box = $3("history");
    box.replaceChildren();
    $3("branches").replaceChildren();
    const route = path(node);
    let n = node;
    if (mode === "analysis") while (nextNode(n)) {
      n = nextNode(n);
      route.push(n);
    }
    box.hidden = route.length < 2;
    for (const child of route.slice(1)) {
      const white = child.parent.pos.turn === "white";
      if (white || child.ply === 1) {
        const num = document.createElement("small");
        num.textContent = child.number;
        box.append(num);
        if (!white) box.append(document.createElement("span"));
      }
      const b = btn(child.san, () => jump(child));
      b.disabled = mode !== "analysis";
      b.setAttribute("aria-pressed", child === node);
      if (prefs.grades && child.tag) {
        b.style.color = TAG_COLOR[child.tag];
        b.title = TAG_LABEL[child.tag];
        const icon = document.createElement("span");
        icon.className = "moveGlyph";
        icon.style.background = TAG_COLOR[child.tag];
        icon.innerHTML = glyphHtml(child.tag, "72%");
        b.append(icon);
      }
      box.append(b);
    }
    const sel = box.querySelector("[aria-pressed=true]");
    if (sel) box.scrollTop = sel.offsetTop - box.offsetTop - box.clientHeight / 2;
    if (mode === "analysis" && node.children.length > 1) for (const c of node.children)
      $3("branches").append(btn("\u21B3 " + c.san, () => {
        node.preferred = c;
        jump(c);
      }));
    $3("first").disabled = $3("back").disabled = !node.parent;
    $3("last").disabled = $3("next").disabled = !nextNode(node);
  }
  function render() {
    document.body.classList.toggle("exploring", mode === "analysis" && (puzzleReview || !!broadcastGame));
    if (mode === "extra") {
      $3("meter").hidden = !broadcastGame || !prefs.evalBar;
      if (broadcastGame) {
        broadcastGame.players(orientation);
        meter(node.score);
        draw();
        return;
      }
      if (!activity.names) return;
      for (const [id, c] of [["top", opposite(orientation)], ["bottom", orientation]]) $3(id).textContent = activity.names[c];
      draw();
      return;
    }
    study?.render(node, mode === "analysis");
    const analysis = mode === "analysis", setup2 = mode === "setup";
    document.title = "Chess Insights \xB7 " + (analysis ? "Analyze" : "Play");
    $3("playTab").classList.toggle("active", !analysis);
    $3("analysisTab").classList.toggle("active", analysis && !broadcastGame);
    $3("setup").hidden = !setup2;
    $3("workspace").hidden = setup2;
    $3("engine").hidden = $3("analysisTools").hidden = $3("arrows").hidden = $3("meter").hidden = !analysis;
    $3("meter").hidden = !puzzleReview && (!prefs.evalBar || mode === "play" && !result);
    if (!analysis && !$3("meter").hidden) meter(node.score);
    $3("gameTools").hidden = analysis;
    $3("resume").hidden = !resume;
    $3("from").disabled = node.pos.isEnd();
    $3("start").textContent = gameStart ? "Start from position" : "Start game";
    $3("resign").disabled = !!result;
    $3("undo").disabled = !!clock || !node.parent || !!result || node.ply === 1 && mine === "black";
    $3("variant").textContent = variant === "960" ? "Chess960" : "Standard";
    for (const [id, c] of [["top", opposite(orientation)], ["bottom", orientation]]) {
      const isBot = !analysis && c !== (setup2 ? side === "random" ? "white" : side : mine);
      const name = analysis ? cap(c) : isBot ? bots[opponent][0] : "You";
      $3(id).innerHTML = avatar(isBot ? opponent : -1) + "<span>" + name + "</span><small>" + (analysis ? !node.ending && !node.pos.isEnd() && node.pos.turn === c ? "To move" : "" : (isBot ? "Level " + (setup2 ? $3("skill").value : level) + " \xB7 " : "") + cap(c)) + "</small>";
    }
    $3("context").textContent = analysis ? "POSITION ANALYSIS" : "COMPUTER GAME";
    $3("turn").textContent = mode === "play" && result ? cap(result) : gameResult(node)?.title || (analysis ? cap(node.pos.turn) + " to move" : node.pos.turn === mine ? "Your move" : bots[opponent][0] + " is thinking\u2026");
    $3("tip").textContent = variant === "960" ? "Castle by moving your king onto its rook." : analysis ? "Play a line or select an engine move. Step back to try a variation." : prefs.premoves ? "Queue moves while the computer thinks. Right-click or tap Clear to cancel." : "Premoves are off.";
    $3("reviewLine").hidden = variant === "960" || !node.parent && !node.children.length;
    $3("comparison").textContent = analysis ? node.comparison || "" : "";
    $3("grade").textContent = analysis && prefs.grades && node.tag ? node.san + " \xB7 " + TAG_LABEL[node.tag] : "";
    if (analysis) $3("grade").title = prefs.grades ? node.explanation || "" : "";
    if (broadcastGame) {
      broadcastGame.players(orientation);
      $3("variant").textContent = "Variation";
      $3("context").textContent = "BROADCAST ANALYSIS";
    }
    if (puzzleReview) {
      $3("context").textContent = "PUZZLE ANALYSIS";
      $3("variant").textContent = "Analysis";
      $3("analysisTab").classList.remove("active");
    }
    draw();
    showHistory();
    if (mode === "play" && clock) paintClock();
  }
  function play(move, executing = false) {
    if (mode === "extra") return activity.move(move);
    if (mode === "play" && clock) {
      if (tick2()) return;
      clock[node.pos.turn] += clock.inc;
      clock.at = Date.now();
    }
    if (mode === "play") node.children = [];
    const parent = node;
    node = advance(node, move, variant);
    parent.preferred = node;
    if (executing) {
      const played = node;
      setTimeout(() => {
        if (mode === "play" && node === played) cue(played.san);
      }, 85);
    } else cue(node.san);
    if (mode === "play") {
      result = outcome(node) || "";
      if (result) queue = [];
      if (node.pos.turn === mine && queue.length) {
        const next = queue.shift();
        const targetReady = !next.recapture || node.pos.board[opposite(mine)].has(next.to);
        if (targetReady && node.pos.isLegal(next)) return play(next, true);
        queue = [];
        cg.cancelMove();
        remember();
        render();
        $3("tip").textContent = "Queue cleared. The next move became illegal.";
        return;
      }
      remember();
    }
    render();
    think();
  }
  function scoreText(s) {
    if (!s) return "\u2014";
    return s.mate != null ? (s.mate < 0 ? "\u2212" : "") + "M" + Math.abs(s.mate) : (s.cp > 0 ? "+" : "") + (s.cp / 100).toFixed(2);
  }
  var lastScore;
  function meter(s) {
    const pending2 = s?.cp == null && s?.mate == null;
    if (pending2) s = lastScore;
    else lastScore = s;
    $3("meter").setAttribute("aria-busy", String(pending2));
    const bar = $3("meter"), label = bar.lastElementChild;
    const white = s?.mate != null ? s.mate > 0 ? 1 : 0 : 1 / (1 + Math.exp(-368208e-8 * (s?.cp || 0)));
    bar.firstElementChild.style.height = 100 * white + "%";
    bar.firstElementChild.style.bottom = orientation === "white" ? "0" : "auto";
    bar.firstElementChild.style.top = orientation === "black" ? "0" : "auto";
    label.textContent = scoreText(s).replace("+", "").replace("-", "").replace("\u2212", "").replace(/(\.\d)\d$/, "$1");
    label.style.color = white >= 0.5 ? "#171b18" : "#fff";
    const top = orientation === "black" === white >= 0.5;
    label.style.top = top ? "3px" : "auto";
    label.style.bottom = top ? "auto" : "3px";
  }
  function lines(rows) {
    $3("lines").replaceChildren();
    if (rows[0]) {
      meter(rows[0]);
      node.score = rows[0];
    }
    for (const row of rows) {
      const copy = node.pos.clone(), moves = [];
      for (const code of row.moves.slice(0, 10)) {
        const m = parseUci(code);
        if (!m || !copy.isLegal(m)) break;
        moves.push(makeSan(copy, m));
        copy.play(m);
      }
      if (!moves.length) continue;
      const b = btn(scoreText(row) + "   " + moves.join("  "), () => play(parseUci(row.moves[0])));
      b.title = moves.join(" ");
      $3("lines").append(b);
    }
    $3("depth").textContent = rows[0] ? "Depth " + rows[0].depth : "Game over";
  }
  async function evaluate(p) {
    const f = fen(p), key = [f, variant, prefs.multi, prefs.duration].join("|");
    if (cache.has(key)) return cache.get(key);
    const res = await search(f, variant, { ms: +prefs.duration, multi: +prefs.multi });
    if (res?.lines.length) {
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      cache.set(key, res.lines);
    }
    return res?.lines;
  }
  async function analyze(token) {
    const p = node.pos;
    $3("lines").replaceChildren();
    $3("depth").textContent = "Analyzing\u2026";
    meter(node.score);
    const over = p.outcome();
    const rows = over ? [] : await evaluate(p);
    if (epoch !== token || !rows) return;
    lines(rows);
    if (over) {
      meter(over.winner ? { mate: over.winner === "white" ? 1 : -1 } : { cp: 0 });
      if (over.winner) $3("meter").lastElementChild.textContent = "#";
    }
    const arrows = [];
    function arrow(code, brush) {
      if (code) arrows.push({ orig: code.slice(0, 2), dest: code.slice(2, 4), brush });
      cg.setAutoShapes(arrows.slice());
    }
    if (prefs.bestArrow) arrow(rows[0]?.moves[0], "green");
    if (prefs.threats && !over) {
      if (p.isCheck()) $3("danger").textContent = "In check \xB7 respond to the check first";
      else {
        const pass = p.clone();
        pass.turn = opposite(p.turn);
        pass.epSquare = void 0;
        const threat = await evaluate(pass);
        if (epoch !== token) return;
        const code = threat?.[0]?.moves[0], m = code && parseUci(code);
        if (m && pass.isLegal(m)) {
          arrow(code, "red");
          $3("danger").textContent = "If you pass \xB7 " + makeSan(pass, m);
        }
      }
    }
    if (!node.parent || variant === "960") return;
    const parent = node.parent;
    const prior = await evaluate(parent.pos);
    if (epoch !== token || !prior?.length) return;
    classify(node, node.verified?.prior === prior ? node.verified.lines : prior, rows);
    render();
  }
  function classify(current2, prior, rows) {
    const p = current2.pos, parent = current2.parent;
    const before = prior[0], played = prior.find((r) => r.moves[0] === current2.code);
    const positionAfter = rows[0] || (p.isCheckmate() ? { mate: 0 } : { cp: 0 });
    const after = played ? { ...played, moves: played.moves.slice(1) } : positionAfter;
    const decision = review({
      before,
      after,
      positionAfter,
      lines: prior,
      played: current2.code,
      fenBefore: fen(parent.pos),
      fenAfter: fen(p),
      previousFen: parent.parent && fen(parent.parent.pos),
      twoBack: parent.parent?.parent && { fen: fen(parent.parent.parent.pos), played: parent.parent.code, score: parent.parent.parent.score },
      previousBefore: parent.parent?.score,
      previousPlayed: parent.code,
      previousTo: parent.last?.[1]
    });
    current2.tag = current2.ply <= 30 && reviewBadges.positive.includes(decision.tag) && reviewOpenings.has(fen(p).split(" ").slice(0, 4).join(" ")) ? "book" : decision.tag;
    if (!TAG_LABEL[current2.tag]) current2.tag = null;
    const best = parseUci(before.moves[0]);
    current2.comparison = best && parent.pos.isLegal(best) ? "Played " + current2.san + "  \xB7  Best " + makeSan(parent.pos, best) + "  " + scoreText(before) : "";
    current2.explanation = decision.explanation || "";
  }
  function clearBatch() {
    batchToken = 0;
    $3("reviewLine").textContent = "Review line";
  }
  $3("reviewLine").onclick = async () => {
    if (batchToken) {
      think();
      return;
    }
    const token = ++epoch;
    batchToken = token;
    stop();
    const route = path(node);
    while (nextNode(route.at(-1))) route.push(nextNode(route.at(-1)));
    try {
      let prior = await evaluate(route[0].pos);
      for (const [index, current2] of route.slice(1).entries()) {
        if (epoch !== token || !prior?.length) return;
        $3("reviewLine").textContent = "Stop review \xB7 " + (index + 1) + " / " + (route.length - 1);
        const p = current2.pos;
        const rows = p.isEnd() ? [] : await evaluate(p);
        if (epoch !== token || !rows) return;
        current2.parent.score = prior[0];
        current2.score = rows[0];
        const move = new ReviewChess(fen(current2.parent.pos)).move(current2.code);
        const verified = await review.verifyOffers(move, { ...prior[0], lines: prior }, async (f) => {
          if (epoch !== token) return;
          const replies = await evaluate(position(f));
          return replies?.[0];
        });
        if (epoch !== token) return;
        current2.verified = { prior, lines: verified.lines };
        classify(current2, verified.lines, rows);
        prior = rows;
        showHistory();
        if (current2 === node) draw();
      }
      render();
    } catch (e) {
      if (epoch === token) $3("error").textContent = e.message;
    } finally {
      if (epoch === token) think();
    }
  };
  async function think() {
    clearBatch();
    cg.setAutoShapes([]);
    $3("danger").textContent = "";
    const token = ++epoch;
    stop();
    try {
      if (mode === "analysis") return await analyze(token);
      if (mode === "setup" || mode === "play" && result) {
        const target = node;
        if (prefs.evalBar) await quickScore(target);
        if (token === epoch && node === target) meter(target.score);
        return;
      }
      if (mode !== "play" || result) return;
      if (node.pos.turn === mine) return;
      const start = performance.now();
      const answer = await search(fen(node.pos), variant, { ms: 70 + level * level * 6, skill: Math.round((level - 1) * 20 / 9), multi: level <= 4 ? 4 : 1 });
      await new Promise((r) => setTimeout(r, Math.max(0, (queue.length ? 260 : 1150) - (performance.now() - start))));
      if (token !== epoch || !answer) return;
      while ($3("promote").open && epoch === token) await new Promise((r) => setTimeout(r, 50));
      if (token !== epoch) return;
      const code = level <= 3 && Math.random() < (4 - level) * 0.23 ? answer.lines.at(-1)?.moves[0] || answer.best : answer.best;
      const m = parseUci(code);
      if (!m || !node.pos.isLegal(m)) throw Error("No legal engine reply. Try taking back a move.");
      play(m);
    } catch (e) {
      if (token === epoch) $3("error").textContent = e.message;
    }
  }
  function remember() {
    node.game = { mine, bot: bots[opponent][0], result: result ? result.startsWith("white") ? "1-0" : result.startsWith("black") ? "0-1" : "1/2-1/2" : "*" };
    node.ending = result ? { score: node.game.result, reason: result } : void 0;
    resume = { start: fen(path(node)[0].pos), moves: path(node).slice(1).map((n) => n.code), variant, mine, opponent, level, result, clock };
    localStorage.setItem("recentGame", JSON.stringify(resume));
  }
  function enter(next, position2, kind) {
    if (path(node)[0] !== path(position2)[0]) lastScore = void 0;
    clearBatch();
    epoch++;
    stop();
    queue = [];
    mode = next;
    node = position2;
    variant = kind;
    result = "";
    $3("error").textContent = "";
    if (next !== "analysis") study.clear();
    history.replaceState(null, "", location.pathname + (next === "analysis" ? "#analysis" : "#play"));
    cg.setShapes([]);
    render();
    think();
  }
  function setup() {
    orientation = side === "black" ? "black" : "white";
    gameStart = null;
    mark("variant", "standard");
    $3("seedRow").hidden = true;
    enter("setup", root(), "standard");
  }
  $3("resume").onclick = () => {
    let p = root(load(resume.start, false).node.pos);
    for (const code of resume.moves) p = advance(p, parseUci(code), resume.variant);
    mine = orientation = resume.mine;
    level = resume.level;
    opponent = resume.opponent;
    pickBot(opponent);
    $3("skill").value = level;
    $3("skill").oninput();
    clock = resume.clock || null;
    enter("play", p, resume.variant);
    if (!resume.result) tick2();
    if (resume.result) {
      result = resume.result;
      remember();
      epoch++;
      stop();
      render();
    }
    remember();
  };
  $3("start").onclick = () => {
    if (gameStart) node = root(gameStart.clone());
    if (!gameStart && variant === "960" && (!$3("seed").value || !$3("seed").checkValidity())) {
      $3("error").textContent = "Choose a number from 0 to 959.";
      return;
    }
    mine = orientation = side === "random" ? Math.random() < 0.5 ? "white" : "black" : side;
    level = +$3("skill").value;
    const [minutes, inc] = $3("clock").value.split("+").map(Number);
    clock = minutes ? { white: minutes * 6e4, black: minutes * 6e4, inc: inc * 1e3, at: Date.now() } : null;
    enter("play", root(node.pos.clone()), variant);
    result = outcome(node) || "";
    remember();
    render();
  };
  $3("analyze").onclick = () => enter("analysis", node, variant);
  $3("analysisTab").onclick = (e) => {
    e.preventDefault();
    if (mode !== "analysis") enter("analysis", node, variant);
  };
  $3("playTab").onclick = (e) => {
    e.preventDefault();
    if (mode !== "play") setup();
  };
  $3("new").onclick = setup;
  $3("from").onclick = () => {
    if (node.pos.isEnd()) return;
    gameStart = node.pos.clone();
    side = orientation = gameStart.turn;
    mark("side", side);
    mark("variant", variant);
    $3("seedRow").hidden = true;
    enter("setup", root(gameStart), variant);
  };
  $3("reset").onclick = () => {
    study.clear();
    orientation = "white";
    enter("analysis", root(), "standard");
  };
  $3("resign").onclick = () => {
    if (!confirm("Resign this game?")) return;
    result = opposite(mine) + " wins by resignation";
    queue = [];
    epoch++;
    stop();
    remember();
    render();
  };
  $3("undo").onclick = () => {
    if (!node.parent || clock) return;
    node = node.parent;
    if (node.pos.turn !== mine && node.parent) node = node.parent;
    node.children = [];
    node.preferred = null;
    queue = [];
    remember();
    render();
    think();
  };
  $3("first").onclick = () => jump(path(node)[0]);
  $3("back").onclick = () => jump(node.parent);
  $3("next").onclick = () => jump(nextNode(node));
  $3("last").onclick = () => {
    let n = node;
    while (nextNode(n)) n = nextNode(n);
    jump(n);
  };
  window.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || e.target.matches("input,textarea,select")) return;
    if (e.key === "Escape" && mode === "play") cancel();
    if (mode === "analysis" && e.key === "ArrowLeft") $3("back").click();
    if (mode === "analysis" && e.key === "ArrowRight") $3("next").click();
  });
  function input(fenOnly) {
    $3("inputTitle").textContent = fenOnly ? "Current position" : "Load FEN or PGN";
    $3("text").value = fenOnly ? fen(node.pos) : "";
    $3("text").readOnly = fenOnly;
    $3("custom").checked = variant === "960";
    $3("is960").hidden = fenOnly;
    $3("message").textContent = fenOnly ? "Select the position text to copy it." : "PGN opens at the last move of the main line.";
    $3("apply").hidden = fenOnly;
    $3("input").showModal();
    if (fenOnly) $3("text").select();
  }
  $3("load").onclick = () => input(false);
  $3("fen").onclick = () => input(true);
  $3("close").onclick = () => $3("input").close();
  $3("apply").onclick = () => {
    try {
      const data = load($3("text").value, $3("custom").checked);
      study.clear();
      $3("input").close();
      enter("analysis", data.node, data.variant);
    } catch (e) {
      $3("message").textContent = "Could not load position. Check the FEN or main line. " + e.message;
    }
  };
  $3("export").onclick = () => {
    const nodes = path(node), initial = fen(nodes[0].pos), end = node.pos.outcome();
    const outcome2 = node.ending?.score || node.game?.result || (end ? end.winner === "white" ? "1-0" : end.winner === "black" ? "0-1" : "1/2-1/2" : "*");
    const tags = ['[Event "Chess Insights"]', '[Result "' + outcome2 + '"]'];
    if (node.game) {
      const profile = JSON.parse(localStorage.getItem("chess-insights:insightsUser-lichess") || "null") || JSON.parse(localStorage.getItem("chess-insights:insightsUser-chesscom") || "null") || "You";
      const player2 = profile.replace(/[^a-zA-Z0-9_-]/g, "") || "You";
      for (const c of ["white", "black"]) tags.push("[" + cap(c) + ' "' + (c === node.game.mine ? player2 : node.game.bot) + '"]');
      tags.push('[Date "' + (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replaceAll("-", ".") + '"]');
    }
    if (variant === "960") tags.push('[Variant "Chess960"]');
    if (initial !== fen(Chess.default()) || variant === "960") tags.push('[SetUp "1"]', '[FEN "' + initial + '"]');
    const text = tags.join("\n") + "\n\n" + nodes.slice(1).map((n, i) => (!i || n.parent.pos.turn === "white" ? n.number + " " : "") + n.san).join(" ") + " " + outcome2;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
    a.download = "chess-insights.pgn";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3e4);
  };
  resume = JSON.parse(localStorage.getItem("recentGame") || "null");
  pickBot(1);
  settings();
  study = library({ current: () => ({ node, variant, orientation }), open: (n, v, o) => {
    orientation = o;
    enter("analysis", n, v);
  } });
  var quickCache = /* @__PURE__ */ new Map();
  async function quickScore(target) {
    if (target.score) return target.score;
    const end = target.pos.outcome();
    if (end) return target.score = end.winner ? { mate: end.winner === "white" ? 1 : -1 } : { cp: 0 };
    const key = fen(target.pos);
    if (!quickCache.has(key)) {
      const answer = await search(key, variant, { ms: 180, multi: 1 });
      if (!answer?.lines[0]) return;
      if (quickCache.size > 250) quickCache.clear();
      quickCache.set(key, answer.lines[0]);
    }
    return target.score = quickCache.get(key);
  }
  var broadcast = {
    effect,
    cue,
    async score(target) {
      if (mode !== "extra") return;
      const score = await quickScore(target);
      if (score && mode === "extra" && broadcastGame && node === target) meter(score);
      return score;
    },
    puzzle(n) {
      puzzleReview = !!n;
      document.body.classList.toggle("puzzleReview", puzzleReview);
      if (n) {
        mode = "analysis";
        node = n;
        render();
        think();
      } else {
        epoch++;
        stop();
        clearBatch();
        cg.setAutoShapes([]);
        cg.setShapes([]);
        $3("workspace").hidden = true;
        $3("variant").textContent = "Puzzles";
        document.title = "Chess Insights \xB7 Puzzles";
        mode = "extra";
      }
    },
    get analyzing() {
      return !!broadcastGame && mode === "analysis";
    },
    attach(game) {
      const changed = broadcastGame?.id !== game.id;
      broadcastGame = game;
      if (changed) {
        lastScore = void 0;
        orientation = "white";
        window.scrollTo(0, 0);
        cg.redrawAll();
      }
      if (mode === "analysis") return;
      if (node !== game.node && $3("promote").open && fen(node.pos) !== fen(game.node.pos)) $3("promote").close();
      node = game.node;
      activity.ready = true;
      $3("variant").textContent = game.status;
      $3("returnLive").hidden = game.following;
      $3("returnLive").onclick = game.follow;
      if (prefs.evalBar && !node.score) this.score(node).catch((e) => $3("error").textContent = e.message);
      render();
    },
    analyze(move) {
      if (!broadcastGame || mode !== "extra") return;
      const line = path(node);
      node = root(line[0].pos.clone());
      node.score = line[0].score;
      for (const n of line.slice(1)) {
        node = advance(node, parseUci(n.code), "standard");
        node.score = n.score;
        node.ending = n.ending;
      }
      mode = "analysis";
      $3("returnLive").hidden = false;
      document.querySelector("main aside").scrollTop = 0;
      if (move) play(move);
      else {
        render();
        think();
      }
    },
    reset(keepBoard = false) {
      if (!broadcastGame) return;
      epoch++;
      stop();
      clearBatch();
      cg.setAutoShapes([]);
      cg.setShapes([]);
      cg.cancelMove();
      if ($3("promote").open) $3("promote").close();
      $3("workspace").hidden = $3("meter").hidden = $3("returnLive").hidden = true;
      $3("error").textContent = "";
      $3("danger").textContent = "";
      mode = "extra";
      activity.ready = false;
      if (!keepBoard) broadcastGame = null;
      document.querySelector("main aside").scrollTop = 0;
      document.body.classList.remove("exploring");
      document.title = "Chess Insights \xB7 Watch";
    }
  };
  var section = new URLSearchParams(location.search).get("mode");
  if (["puzzles", "watch"].includes(section)) {
    if (section === "watch") document.body.classList.add("watchPage");
    mode = "extra";
    $3("setup").hidden = true;
    $3("extra").hidden = false;
    for (const id of ["playTab", "analysisTab"]) {
      $3(id).classList.remove("active");
      $3(id).onclick = null;
      $3(id).href = "./" + (id === "playTab" ? "" : "#analysis");
    }
    document.querySelector('a[href="?mode=' + section + '"]').classList.add("active");
    $3("variant").textContent = cap(section);
    activity = activities(section, (n, o) => {
      node = n;
      if (o) orientation = o;
      render();
    }, cue, broadcast);
    activity.start();
  } else if (section === "studies") {
    enter("analysis", root(), "standard");
    $3("studies").click();
  } else if (location.hash === "#analysis") {
    const saved = sessionStorage.getItem("reviewGame");
    sessionStorage.removeItem("reviewGame");
    try {
      const data = saved ? JSON.parse(saved) : null;
      let n = data ? load(data.start, false).node : root();
      if (data) {
        orientation = data.mine;
        for (const [code, tag] of data.moves) {
          n = advance(n, parseUci(code), "standard");
          n.tag = tag;
        }
        const winner = data.result === "Win" ? data.mine : data.result === "Loss" ? opposite(data.mine) : null;
        if (winner || data.result === "Draw") n.ending = { score: winner ? winner === "white" ? "1-0" : "0-1" : "1/2-1/2" };
        n = path(n)[data.ply];
      }
      enter("analysis", n, "standard");
    } catch {
      enter("analysis", root(), "standard");
      $3("error").textContent = "This game could not be opened.";
    }
  } else setup();
  function paintClock() {
    for (const [id, c] of [["top", opposite(orientation)], ["bottom", orientation]]) {
      const el3 = $3(id);
      let t = el3.querySelector("time");
      if (!t) {
        t = document.createElement("time");
        el3.append(t);
      }
      const running = !result && node.pos.turn === c;
      const ms = Math.max(0, clock[c] - (running ? Math.max(0, Date.now() - clock.at) : 0));
      const secs = Math.ceil(ms / 1e3);
      t.textContent = ms < 1e4 ? (ms / 1e3).toFixed(1) : Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
      t.classList.toggle("active", running);
    }
  }
  function tick2() {
    if (mode !== "play" || !clock || result) return;
    const c = node.pos.turn, now = Date.now();
    clock[c] -= Math.max(0, now - clock.at);
    clock.at = now;
    if (clock[c] > 0) {
      paintClock();
      return false;
    }
    clock[c] = 0;
    result = node.pos.hasInsufficientMaterial(opposite(c)) ? "Draw \xB7 timeout against insufficient material" : opposite(c) + " wins on time";
    queue = [];
    epoch++;
    stop();
    $3("promote").close();
    remember();
    render();
    return true;
  }
  setInterval(tick2, 100);
})();
