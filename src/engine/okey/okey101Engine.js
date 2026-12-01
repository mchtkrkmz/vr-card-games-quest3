import { createOkeyDeck, arrangeHandTilesOnIstaka } from './tiles.js';
import { antiCheat } from '../security/antiCheat.js';

export class Okey101GameEngine {
  constructor(totalHands = 3) {
    this.totalHands = totalHands;
    this.currentHand = 0;

    // 4 Players: [{ id, name, isBot, hand: [], hasOpened: false, openedType: null ('SERI'|'CIFT'), openedPers: [], totalPenalty: 0, handPenalty: 0 }]
    this.players = [];
    this.deck = [];
    this.drawStack = [];
    this.gostergeTile = null;
    this.okeyTileInfo = null;
    this.currentTurn = 0;
    this.turnPhase = 'DRAW'; // 'DRAW' or 'DISCARD'
    this.discardPiles = [[], [], [], []];
    this.tableOpenedPers = []; // [{ playerIndex, perType: 'RUN'|'GROUP'|'PAIR', tiles: [] }]
    
    this.gameState = 'IDLE'; // 'IDLE', 'PLAYING', 'HAND_OVER', 'GAME_OVER'
    this.eventListeners = [];
    this.gameLog = [];
  }

  onEvent(callback) {
    this.eventListeners.push(callback);
  }

  emit(event, data) {
    this.eventListeners.forEach(cb => cb(event, data));
  }

  log(message) {
    this.gameLog.unshift(message);
    if (this.gameLog.length > 25) this.gameLog.pop();
    this.emit('log', { message, log: this.gameLog });
  }

  initPlayers(customNames = []) {
    this.players = [];
    for (let i = 0; i < 4; i++) {
      const cfg = customNames[i];
      const isObj = cfg && typeof cfg === 'object';
      const isBot = isObj ? Boolean(cfg.isBot) : i !== 0;
      const defaultName = !isBot ? (i === 0 ? 'Oyuncu (Siz)' : `Oyuncu ${i + 1}`) : `Bot ${i}`;
      this.players.push({
        id: i,
        name: (isObj ? cfg.name : cfg) || defaultName,
        isBot,
        avatarId: isObj ? cfg.avatarId || null : null,
        clientId: isObj ? cfg.clientId || null : null,
        hand: [],
        hasOpened: false,
        openedType: null,
        openedPers: [],
        handPenalty: 0,
        extraPenalty: 0,
        totalPenalty: 0
      });
    }
  }

  getSnapshot() {
    return {
      gameType: 'OKEY101',
      totalHands: this.totalHands,
      currentHand: this.currentHand,
      drawStackCount: this.drawStack.length,
      gostergeTile: this.gostergeTile,
      okeyTileInfo: this.okeyTileInfo,
      currentTurn: this.currentTurn,
      turnPhase: this.turnPhase,
      discardPiles: this.discardPiles,
      tableOpenedPers: this.tableOpenedPers,
      gameState: this.gameState,
      players: this.players.map(p => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        avatarId: p.avatarId || null,
        clientId: p.clientId || null,
        hand: p.hand,
        hasOpened: p.hasOpened,
        openedType: p.openedType,
        openedPers: p.openedPers,
        handPenalty: p.handPenalty,
        extraPenalty: p.extraPenalty || 0,
        totalPenalty: p.totalPenalty
      })),
      gameLog: this.gameLog.slice(0, 8)
    };
  }

  applySnapshot(snap) {
    if (!snap) return;
    this.totalHands = snap.totalHands ?? this.totalHands;
    this.currentHand = snap.currentHand ?? this.currentHand;
    this.drawStack = new Array(snap.drawStackCount ?? 0).fill(null);
    this.gostergeTile = snap.gostergeTile || null;
    this.okeyTileInfo = snap.okeyTileInfo || null;
    this.currentTurn = snap.currentTurn ?? 0;
    this.turnPhase = snap.turnPhase ?? 'DRAW';
    this.discardPiles = snap.discardPiles || [[], [], [], []];
    this.tableOpenedPers = snap.tableOpenedPers || [];
    this.gameState = snap.gameState ?? this.gameState;
    this.players = (snap.players || []).map(p => ({
      ...p,
      extraPenalty: p.extraPenalty || 0,
      hand: [...(p.hand || [])],
      openedPers: [...(p.openedPers || [])]
    }));
    if (Array.isArray(snap.gameLog)) this.gameLog = [...snap.gameLog];
  }

  startNewMatch() {
    this.currentHand = 0;
    this.players.forEach(p => {
      p.totalPenalty = 0;
      p.handPenalty = 0;
      p.extraPenalty = 0;
    });
    this.startNewRound();
  }

  startNewRound() {
    this.currentHand++;
    this.deck = antiCheat.secureShuffle(createOkeyDeck());
    this.drawStack = [...this.deck];
    this.discardPiles = [[], [], [], []];
    this.tableOpenedPers = [];

    // 1. Gösterge & Okey Tile
    let gostergeIdx = this.drawStack.findIndex(t => !t.isFakeOkey);
    this.gostergeTile = this.drawStack.splice(gostergeIdx, 1)[0];

    const okeyNumber = this.gostergeTile.number === 13 ? 1 : this.gostergeTile.number + 1;
    this.okeyTileInfo = {
      colorKey: this.gostergeTile.colorKey,
      colorName: this.gostergeTile.colorName,
      colorHex: this.gostergeTile.colorHex,
      number: okeyNumber
    };

    this.drawStack.forEach(tile => {
      if (!tile.isFakeOkey && tile.colorKey === this.okeyTileInfo.colorKey && tile.number === this.okeyTileInfo.number) {
        tile.isRealOkey = true;
      }
      if (tile.isFakeOkey) {
        tile.virtualColorKey = this.okeyTileInfo.colorKey;
        tile.virtualNumber = this.okeyTileInfo.number;
      }
    });

    // 2. Deal 22 tiles to starter, 21 to others
    this.players.forEach((p, idx) => {
      p.hand = [];
      p.hasOpened = false;
      p.openedType = null;
      p.openedPers = [];
      p.handPenalty = 0;
      p.extraPenalty = 0;

      const count = idx === 0 ? 22 : 21;
      for (let i = 0; i < count; i++) {
        if (this.drawStack.length > 0) {
          p.hand.push(this.drawStack.pop());
        }
      }
      if (p.isBot) {
        this.sortPlayerHand(p);
      } else {
        arrangeHandTilesOnIstaka(p.hand, true);
      }
    });

    this.currentTurn = 0;
    this.turnPhase = 'DISCARD'; // Starter has 22 tiles, goes directly to discard
    this.gameState = 'PLAYING';

    this.log(`--- 101 OKEY ${this.currentHand}. EL BAŞLADI ---`);
    this.log(`🎲 Gösterge: ${this.gostergeTile.colorName} ${this.gostergeTile.number} | ⭐ OKEY: ${this.okeyTileInfo.colorName} ${this.okeyTileInfo.number}`);
    this.log(`El açma barajı: 101 Puan veya 5 Çift.`);

    this.emit('deal_complete', {
      gosterge: this.gostergeTile,
      okeyInfo: this.okeyTileInfo,
      players: this.players,
      currentTurn: this.currentTurn,
      turnPhase: this.turnPhase,
      drawStackCount: this.drawStack.length
    });

    this.checkTurnAction();
  }

  sortPlayerHand(player) {
    const colorOrder = { 'RED': 0, 'BLACK': 1, 'BLUE': 2, 'YELLOW': 3, 'FAKE': 4 };
    player.hand.sort((a, b) => {
      if (a.isRealOkey) return -1;
      if (b.isRealOkey) return 1;
      const cA = colorOrder[a.colorKey] ?? 0;
      const cB = colorOrder[b.colorKey] ?? 0;
      if (cA !== cB) return cA - cB;
      return a.number - b.number;
    });
  }

  // Draw tile
  drawFromStack(playerIndex) {
    if (this.gameState !== 'PLAYING' || this.currentTurn !== playerIndex || this.turnPhase !== 'DRAW') return false;
    if (this.drawStack.length === 0) {
      this.log(`Ortada taş kalmadı! El berabere bitti.`);
      this.endRound(null, false);
      return false;
    }

    const tile = this.drawStack.pop();
    const player = this.players[playerIndex];
    player.hand.push(tile);
    this.turnPhase = 'DISCARD';

    this.log(`${player.name} ortadan taş çekti.`);
    this.emit('tile_drawn', {
      playerIndex,
      source: 'STACK',
      tile: playerIndex === 0 ? tile : null,
      drawStackCount: this.drawStack.length,
      turnPhase: this.turnPhase
    });

    this.checkTurnAction();
    return true;
  }

  drawFromDiscard(playerIndex) {
    if (this.gameState !== 'PLAYING' || this.currentTurn !== playerIndex || this.turnPhase !== 'DRAW') return false;
    const leftPlayerIndex = (playerIndex + 3) % 4;
    const leftDiscard = this.discardPiles[leftPlayerIndex];
    if (leftDiscard.length === 0) return false;

    const tile = leftDiscard.pop();
    const player = this.players[playerIndex];
    player.hand.push(tile);
    this.turnPhase = 'DISCARD';

    this.log(`${player.name} yandan atılan ${tile.colorName} ${tile.number || 'Sahte'} taşını aldı.`);
    this.emit('tile_drawn', {
      playerIndex,
      source: 'DISCARD',
      tile,
      leftPlayerIndex,
      turnPhase: this.turnPhase
    });

    this.checkTurnAction();
    return true;
  }

  _resolveTileIdentity(tile) {
    if (!tile) return { colorKey: '', number: 0, isWild: false };
    if (tile.isRealOkey) {
      return {
        colorKey: this.okeyTileInfo?.colorKey || tile.colorKey || '',
        number: Number(this.okeyTileInfo?.number || tile.number || 0),
        isWild: true
      };
    }
    if (tile.isFakeOkey) {
      return {
        colorKey: tile.virtualColorKey || this.okeyTileInfo?.colorKey || '',
        number: Number(tile.virtualNumber || this.okeyTileInfo?.number || 0),
        isWild: false
      };
    }
    return {
      colorKey: tile.colorKey || '',
      number: Number(tile.number || 0),
      isWild: false
    };
  }

  _getTilePointInPer(per, idx) {
    if (!per || !Array.isArray(per.tiles) || !per.tiles[idx]) return 0;
    const t = per.tiles[idx];
    const id = this._resolveTileIdentity(t);
    if (!id.isWild) return id.number || 0;

    const perKind = per.perType || per.type;
    const nonWilds = per.tiles
      .map((pt, pIdx) => ({ id: this._resolveTileIdentity(pt), idx: pIdx }))
      .filter(x => !x.id.isWild && x.id.number > 0);
    if (nonWilds.length === 0) return Number(this.okeyTileInfo?.number || 0);

    if (perKind === 'GROUP' || perKind === 'PAIR') {
      return nonWilds[0].id.number;
    }

    // RUN (including 12-13-1 wrap-around)
    const anchor = nonWilds.find(x => !(x.id.number === 1 && x.idx > 0 && nonWilds[0].id.number >= 11)) || nonWilds[0];
    const effNum = anchor.id.number + (idx - anchor.idx);
    if (effNum === 14) return 1;
    if (effNum >= 1 && effNum <= 13) return effNum;
    return Number(this.okeyTileInfo?.number || 0);
  }

  _buildRunsFromHand(hand, wildPool, initialUsed) {
    const pers = [];
    const usedIds = new Set(initialUsed);
    const colorGroups = { RED: [], BLACK: [], BLUE: [], YELLOW: [] };

    (hand || []).forEach(t => {
      if (t.isRealOkey || usedIds.has(t.id)) return;
      const id = this._resolveTileIdentity(t);
      if (colorGroups[id.colorKey] && id.number > 0) {
        colorGroups[id.colorKey].push({ tile: t, num: id.number });
      }
    });

    for (const color of Object.keys(colorGroups)) {
      const byNum = new Map();
      colorGroups[color].forEach(item => {
        if (!usedIds.has(item.tile.id) && !byNum.has(item.num)) {
          byNum.set(item.num, item.tile);
        }
      });

      // Natural runs 1..13 + 12-13-1 wrap
      let start = 1;
      while (start <= 13) {
        if (!byNum.has(start) || usedIds.has(byNum.get(start).id)) {
          start++;
          continue;
        }
        const runTiles = [];
        let cur = start;
        while (cur <= 13 && byNum.has(cur) && !usedIds.has(byNum.get(cur).id)) {
          runTiles.push(byNum.get(cur));
          cur++;
        }
        // Check 12-13-1 wrap
        if (cur === 14 && byNum.has(1) && !usedIds.has(byNum.get(1).id) && !runTiles.some(rt => rt.id === byNum.get(1).id)) {
          runTiles.push(byNum.get(1));
        }
        if (runTiles.length >= 3) {
          pers.push({ type: 'RUN', tiles: runTiles });
          runTiles.forEach(rt => usedIds.add(rt.id));
        }
        start = Math.max(cur, start + 1);
      }

      // Bridge 1-tile gaps or 2-tile sequences (prefer higher numbers first) with available real Okey wilds
      if (wildPool.length > 0) {
        for (let hi = 13; hi >= 2 && wildPool.length > 0; hi--) {
          const prev = hi - 1;
          const prev2 = hi - 2;
          // Pattern: [hi-2, ★, hi]
          if (prev2 >= 1 && byNum.has(prev2) && byNum.has(hi) && !usedIds.has(byNum.get(prev2).id) && !usedIds.has(byNum.get(hi).id) && !byNum.has(prev)) {
            const wild = wildPool.shift();
            const runTiles = [byNum.get(prev2), wild, byNum.get(hi)];
            pers.push({ type: 'RUN', tiles: runTiles });
            runTiles.forEach(rt => usedIds.add(rt.id));
            continue;
          }
          // Pattern: [hi-1, hi, ★] (if hi===13 put wild before 12 -> [★(11), 12, 13] for 36 pts instead of [12, 13, ★(1)])
          if (byNum.has(prev) && byNum.has(hi) && !usedIds.has(byNum.get(prev).id) && !usedIds.has(byNum.get(hi).id)) {
            const wild = wildPool.shift();
            const runTiles = hi === 13
              ? [wild, byNum.get(prev), byNum.get(hi)]
              : [byNum.get(prev), byNum.get(hi), wild];
            pers.push({ type: 'RUN', tiles: runTiles });
            runTiles.forEach(rt => usedIds.add(rt.id));
          }
        }
      }
    }
    return { pers, usedIds };
  }

  _buildGroupsFromHand(hand, wildPool, initialUsed) {
    const pers = [];
    const usedIds = new Set(initialUsed);
    const numGroups = {};

    (hand || []).forEach(t => {
      if (t.isRealOkey || usedIds.has(t.id)) return;
      const id = this._resolveTileIdentity(t);
      if (id.number > 0 && id.colorKey) {
        if (!numGroups[id.number]) numGroups[id.number] = [];
        if (!numGroups[id.number].some(x => this._resolveTileIdentity(x).colorKey === id.colorKey)) {
          numGroups[id.number].push(t);
        }
      }
    });

    const numsDesc = Object.keys(numGroups).map(Number).sort((a, b) => b - a);
    for (const num of numsDesc) {
      const grp = numGroups[num].filter(t => !usedIds.has(t.id));
      if (grp.length >= 3) {
        pers.push({ type: 'GROUP', tiles: grp });
        grp.forEach(t => usedIds.add(t.id));
      } else if (grp.length === 2 && wildPool.length > 0) {
        const wild = wildPool.shift();
        const combined = [...grp, wild];
        pers.push({ type: 'GROUP', tiles: combined });
        combined.forEach(t => usedIds.add(t.id));
      }
    }
    return { pers, usedIds };
  }

  _scorePersList(pers) {
    let pts = 0;
    pers.forEach(per => {
      per.tiles.forEach((_, idx) => {
        pts += this._getTilePointInPer(per, idx);
      });
    });
    return pts;
  }

  // Calculate maximum valid per points in hand
  calculateHandPerPoints(player) {
    const validPers = this.findBestPersInHand(player.hand);
    const totalPoints = this._scorePersList(validPers);
    return { totalPoints, pers: validPers };
  }

  findBestPersInHand(hand) {
    const safeHand = Array.isArray(hand) ? hand : [];
    const allWilds = safeHand.filter(t => t && t.isRealOkey);

    // Strategy A: Runs first, then Groups
    const wildsA = [...allWilds];
    const rA = this._buildRunsFromHand(safeHand, wildsA, new Set());
    const gA = this._buildGroupsFromHand(safeHand, wildsA, rA.usedIds);
    const persA = [...rA.pers, ...gA.pers];
    const ptsA = this._scorePersList(persA);

    // Strategy B: Groups first (high numbers first), then Runs
    const wildsB = [...allWilds];
    const gB = this._buildGroupsFromHand(safeHand, wildsB, new Set());
    const rB = this._buildRunsFromHand(safeHand, wildsB, gB.usedIds);
    const persB = [...gB.pers, ...rB.pers];
    const ptsB = this._scorePersList(persB);

    return ptsB > ptsA ? persB : persA;
  }

  findPairsInHand(hand) {
    const safeHand = Array.isArray(hand) ? hand : [];
    const pairs = [];
    const usedIds = new Set();
    const wilds = safeHand.filter(t => t && t.isRealOkey);
    const buckets = new Map();

    safeHand.forEach(t => {
      if (!t || t.isRealOkey) return;
      const id = this._resolveTileIdentity(t);
      if (!id.colorKey || id.number <= 0) return;
      const key = `${id.colorKey}_${id.number}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(t);
    });

    const singles = [];
    buckets.forEach((list) => {
      for (let i = 0; i + 1 < list.length; i += 2) {
        pairs.push({ type: 'PAIR', tiles: [list[i], list[i + 1]] });
        usedIds.add(list[i].id);
        usedIds.add(list[i + 1].id);
      }
      if (list.length % 2 === 1) {
        singles.push(list[list.length - 1]);
      }
    });

    // Pair remaining wilds with highest-value singles (or wild + wild)
    const availableWilds = wilds.filter(w => !usedIds.has(w.id));
    singles.sort((a, b) => this._resolveTileIdentity(b).number - this._resolveTileIdentity(a).number);
    while (availableWilds.length > 0 && singles.length > 0) {
      const s = singles.shift();
      const w = availableWilds.shift();
      pairs.push({ type: 'PAIR', tiles: [s, w] });
      usedIds.add(s.id);
      usedIds.add(w.id);
    }
    while (availableWilds.length >= 2) {
      const w1 = availableWilds.shift();
      const w2 = availableWilds.shift();
      pairs.push({ type: 'PAIR', tiles: [w1, w2] });
      usedIds.add(w1.id);
      usedIds.add(w2.id);
    }

    return pairs;
  }

  getOpeningOptions(playerIndex) {
    const player = this.players[playerIndex];
    if (!player || player.hasOpened) {
      return {
        alreadyOpened: !!player?.hasOpened,
        totalPoints: 0,
        pers: [],
        canOpenSeri: false,
        pairs: [],
        pairCount: 0,
        canOpenPairs: false,
        minPairsNeeded: 5
      };
    }
    const { totalPoints, pers } = this.calculateHandPerPoints(player);
    const pairs = this.findPairsInHand(player.hand);
    return {
      alreadyOpened: false,
      totalPoints,
      pers,
      canOpenSeri: totalPoints >= 101,
      pairs,
      pairCount: pairs.length,
      canOpenPairs: pairs.length >= 5,
      minPairsNeeded: 5
    };
  }

  findPerTileIds(playerIndex) {
    const player = this.players[playerIndex];
    const ids = new Set();
    if (!player || !Array.isArray(player.hand)) return ids;
    const pers = this.findBestPersInHand(player.hand);
    pers.forEach((per) => {
      per.tiles.forEach((t) => ids.add(t.id));
    });
    return ids;
  }

  canMeldTileToPer(tile, per) {
    if (!tile || !per || !Array.isArray(per.tiles) || per.tiles.length === 0) {
      return { ok: false };
    }
    const perKind = per.perType || per.type;
    const nonWilds = per.tiles
      .map((t, idx) => ({ id: this._resolveTileIdentity(t), idx }))
      .filter(x => !x.id.isWild && x.id.number > 0);
    if (nonWilds.length === 0) return { ok: false };

    if (perKind === 'RUN') {
      if (tile.isRealOkey) {
        return per.tiles.length < 13 ? { ok: true, position: 'END' } : { ok: false };
      }
      const runColor = nonWilds[0].id.colorKey;
      const id = this._resolveTileIdentity(tile);
      if (id.colorKey !== runColor || id.number <= 0) return { ok: false };

      const anchor = nonWilds.find(x => !(x.id.number === 1 && x.idx > 0 && nonWilds[0].id.number >= 11)) || nonWilds[0];
      const firstNum = anchor.id.number - anchor.idx;
      const lastNum = firstNum + per.tiles.length - 1;
      const hasWrapOne = nonWilds.some(x => x.id.number === 1 && x.idx > anchor.idx && anchor.id.number >= 11);

      if (firstNum > 1 && id.number === firstNum - 1) {
        return { ok: true, position: 'START' };
      }
      if (!hasWrapOne && lastNum < 13 && id.number === lastNum + 1) {
        return { ok: true, position: 'END' };
      }
      if (!hasWrapOne && lastNum === 13 && id.number === 1 && !nonWilds.some(x => x.id.number === 1)) {
        return { ok: true, position: 'END' };
      }
      return { ok: false };
    }

    if (perKind === 'PAIR') {
      if (per.tiles.length >= 4) return { ok: false };
      if (tile.isRealOkey) return { ok: true, position: 'END' };
      const pairRef = nonWilds[0].id;
      const id = this._resolveTileIdentity(tile);
      if (id.colorKey === pairRef.colorKey && id.number === pairRef.number) {
        return { ok: true, position: 'END' };
      }
      return { ok: false };
    }

    if (perKind === 'GROUP') {
      if (per.tiles.length >= 4) return { ok: false };
      if (tile.isRealOkey) {
        return { ok: true, position: 'END' };
      }
      const groupNum = nonWilds[0].id.number;
      const existingColors = new Set(nonWilds.map(x => x.id.colorKey));
      const id = this._resolveTileIdentity(tile);
      if (id.number === groupNum && id.colorKey && !existingColors.has(id.colorKey)) {
        return { ok: true, position: 'END' };
      }
      return { ok: false };
    }

    return { ok: false };
  }

  findMeldTargetsForTile(tile) {
    if (!tile || !Array.isArray(this.tableOpenedPers)) return [];
    const targets = [];
    this.tableOpenedPers.forEach((per, perIndex) => {
      const check = this.canMeldTileToPer(tile, per);
      if (check.ok) {
        targets.push({ perIndex, per, position: check.position });
      }
    });
    return targets;
  }

  findMeldableTiles(playerIndex) {
    const player = this.players[playerIndex];
    if (!player || !player.hasOpened) return [];
    const results = [];
    for (const tile of player.hand) {
      const targets = this.findMeldTargetsForTile(tile);
      if (targets.length > 0) {
        results.push({ tile, targets });
      }
    }
    return results;
  }

  meldTile(playerIndex, tileId, targetPerIndex = null) {
    if (this.gameState !== 'PLAYING' || this.currentTurn !== playerIndex || this.turnPhase !== 'DISCARD') {
      return false;
    }
    const player = this.players[playerIndex];
    if (!player || !player.hasOpened) {
      this.log('⚠️ Taş işlemek için önce elinizi (101+) açmış olmalısınız.');
      return false;
    }
    const tileIdx = player.hand.findIndex(t => t.id === tileId);
    if (tileIdx === -1) return false;
    const tile = player.hand[tileIdx];

    let chosenTarget = null;
    if (targetPerIndex !== null && targetPerIndex !== undefined && this.tableOpenedPers[targetPerIndex]) {
      const per = this.tableOpenedPers[targetPerIndex];
      const check = this.canMeldTileToPer(tile, per);
      if (check.ok) {
        chosenTarget = { perIndex: targetPerIndex, per, position: check.position };
      }
    }
    if (!chosenTarget) {
      const allTargets = this.findMeldTargetsForTile(tile);
      chosenTarget = allTargets[0] || null;
    }
    if (!chosenTarget) return false;

    player.hand.splice(tileIdx, 1);
    if (chosenTarget.position === 'START') {
      chosenTarget.per.tiles.unshift(tile);
    } else {
      chosenTarget.per.tiles.push(tile);
    }

    const tileText = `${tile.colorName || ''} ${tile.isFakeOkey ? 'Sahte Okey' : tile.number}`.trim();
    this.log(`✨ ${player.name}, ${tileText} taşını masadaki pere işledi!`);
    this.emit('tile_melded', {
      playerIndex,
      tile,
      perIndex: chosenTarget.perIndex,
      remainingHandCount: player.hand.length
    });

    if (player.hand.length === 0) {
      this.log(`👑 ${player.name} TÜM TAŞLARINI İŞLEYEREK BİTİRDİ (-101 Puan)!`);
      this.endRound(player, false);
    }
    return true;
  }

  meldAllPossible(playerIndex) {
    let count = 0;
    for (let step = 0; step < 22; step++) {
      const player = this.players[playerIndex];
      if (!player || !player.hasOpened || player.hand.length === 0) break;
      const meldable = this.findMeldableTiles(playerIndex);
      if (meldable.length === 0) break;
      const item = meldable[0];
      const ok = this.meldTile(playerIndex, item.tile.id, item.targets[0]?.perIndex);
      if (!ok) break;
      count++;
      if (this.gameState !== 'PLAYING') break;
    }
    return count;
  }

  // Find table Okey tiles that can be replaced (stolen) by a matching tile in player's hand
  findReplaceableOkeyTargets(playerIndex) {
    const player = this.players[playerIndex];
    if (!player || !player.hasOpened || !Array.isArray(this.tableOpenedPers)) return [];
    const results = [];
    const ALL_COLORS = ['RED', 'BLACK', 'BLUE', 'YELLOW'];

    this.tableOpenedPers.forEach((per, perIndex) => {
      if (!per || !Array.isArray(per.tiles)) return;
      const perKind = per.perType || per.type;
      const nonWilds = per.tiles
        .map((t, idx) => ({ id: this._resolveTileIdentity(t), idx }))
        .filter(x => !x.id.isWild && x.id.number > 0);
      if (nonWilds.length === 0) return;

      per.tiles.forEach((t, slotIdx) => {
        if (!t || !t.isRealOkey) return;
        let matchingTile = null;

        if (perKind === 'RUN') {
          const anchor = nonWilds.find(x => !(x.id.number === 1 && x.idx > 0 && nonWilds[0].id.number >= 11)) || nonWilds[0];
          const rawNum = anchor.id.number + (slotIdx - anchor.idx);
          const neededNum = rawNum === 14 ? 1 : (rawNum >= 1 && rawNum <= 13 ? rawNum : 0);
          const neededColor = anchor.id.colorKey;
          if (neededNum > 0 && neededColor) {
            matchingTile = player.hand.find(ht => {
              if (ht.isRealOkey) return false;
              const hid = this._resolveTileIdentity(ht);
              return hid.colorKey === neededColor && hid.number === neededNum;
            });
          }
        } else if (perKind === 'GROUP') {
          const neededNum = nonWilds[0].id.number;
          const usedColors = new Set(nonWilds.map(x => x.id.colorKey));
          const allowedColors = ALL_COLORS.filter(c => !usedColors.has(c));
          matchingTile = player.hand.find(ht => {
            if (ht.isRealOkey) return false;
            const hid = this._resolveTileIdentity(ht);
            return hid.number === neededNum && allowedColors.includes(hid.colorKey);
          });
        } else if (perKind === 'PAIR') {
          const ref = nonWilds[0].id;
          matchingTile = player.hand.find(ht => {
            if (ht.isRealOkey) return false;
            const hid = this._resolveTileIdentity(ht);
            return hid.colorKey === ref.colorKey && hid.number === ref.number;
          });
        }

        if (matchingTile) {
          results.push({ perIndex, slotIdx, okeyTile: t, replacementTile: matchingTile });
        }
      });
    });
    return results;
  }

  replaceOkeyInTablePer(playerIndex, perIndex = null, handTileId = null) {
    if (this.gameState !== 'PLAYING' || this.currentTurn !== playerIndex || this.turnPhase !== 'DISCARD') {
      return false;
    }
    const player = this.players[playerIndex];
    if (!player || !player.hasOpened) {
      this.log('⚠️ Yerdeki Okeyi almak için önce elinizi açmış olmalısınız.');
      return false;
    }
    const targets = this.findReplaceableOkeyTargets(playerIndex);
    const chosen = (perIndex !== null && perIndex !== undefined)
      ? targets.find(t => t.perIndex === perIndex && (!handTileId || t.replacementTile.id === handTileId))
      : (handTileId ? targets.find(t => t.replacementTile.id === handTileId) : targets[0]);

    if (!chosen) return false;

    const handIdx = player.hand.findIndex(t => t.id === chosen.replacementTile.id);
    if (handIdx === -1) return false;

    const per = this.tableOpenedPers[chosen.perIndex];
    const stolenOkey = per.tiles[chosen.slotIdx];
    const replacement = player.hand.splice(handIdx, 1)[0];
    per.tiles[chosen.slotIdx] = replacement;
    player.hand.push(stolenOkey);

    const tileText = `${replacement.colorName || ''} ${replacement.isFakeOkey ? 'Sahte Okey' : replacement.number}`.trim();
    this.log(`🌟 ${player.name}, ${tileText} taşını koyarak yerdeki OKEY'i aldı!`);
    this.emit('okey_stolen', {
      playerIndex,
      perIndex: chosen.perIndex,
      replacementTile: replacement,
      stolenOkey
    });
    return true;
  }

  getDiscardPenaltyInfo(playerIndex, tile) {
    const player = this.players[playerIndex];
    if (!player || !tile || player.hand.length <= 1) {
      return { willPenalize: false, penaltyPoints: 0, reason: null, targetPerIndex: null };
    }
    if (tile.isRealOkey) {
      return {
        willPenalize: true,
        penaltyPoints: 101,
        reason: 'Yere Okey atmak +101 ceza puanı kazandırır!',
        targetPerIndex: null
      };
    }
    const targets = this.findMeldTargetsForTile(tile);
    if (targets.length > 0) {
      return {
        willPenalize: true,
        penaltyPoints: 101,
        reason: 'İşlek taş! Masadaki açılmış pere işleyen taşı atmak +101 ceza puanı kazandırır!',
        targetPerIndex: targets[0].perIndex
      };
    }
    return { willPenalize: false, penaltyPoints: 0, reason: null, targetPerIndex: null };
  }

  // Open Hand to Table (El Açma: 101+ Puan Seri veya 5+ Çift)
  openHand(playerIndex, mode = 'AUTO') {
    const player = this.players[playerIndex];
    if (!player || player.hasOpened) return false;
    if (this.gameState !== 'PLAYING' || this.currentTurn !== playerIndex || this.turnPhase !== 'DISCARD') {
      return false;
    }

    const opts = this.getOpeningOptions(playerIndex);
    let chosenType = null;
    let chosenPers = null;

    if (mode === 'CIFT') {
      if (!opts.canOpenPairs) {
        this.log(`⚠️ Çift açılamaz: Elde ${opts.pairCount} çift var (En az 5 çift gerekli).`);
        return false;
      }
      chosenType = 'CIFT';
      chosenPers = opts.pairs;
    } else if (mode === 'SERI') {
      if (!opts.canOpenSeri) {
        this.log(`⚠️ Seri açılamaz: Toplam ${opts.totalPoints} puan (En az 101 gerekli).`);
        return false;
      }
      chosenType = 'SERI';
      chosenPers = opts.pers;
    } else {
      if (opts.canOpenSeri) {
        chosenType = 'SERI';
        chosenPers = opts.pers;
      } else if (opts.canOpenPairs) {
        chosenType = 'CIFT';
        chosenPers = opts.pairs;
      } else {
        this.log(`⚠️ El açılamaz: ${opts.totalPoints} puan (101 gerekli) ve ${opts.pairCount} çift (5 çift gerekli).`);
        return false;
      }
    }

    player.hasOpened = true;
    player.openedType = chosenType;
    player.openedPers = chosenPers;

    // Remove opened tiles from hand
    chosenPers.forEach(per => {
      this.tableOpenedPers.push({ playerIndex, perType: per.type, tiles: per.tiles });
      per.tiles.forEach(ot => {
        const idx = player.hand.findIndex(t => t.id === ot.id);
        if (idx !== -1) player.hand.splice(idx, 1);
      });
    });

    const summaryLabel = chosenType === 'CIFT'
      ? `${chosenPers.length} ÇİFT İLE ELİNİ AÇTI!`
      : `ELİNİ AÇTI! Toplam: ${opts.totalPoints} Puan (${chosenPers.length} Per).`;
    this.log(`🎉 ${player.name} ${summaryLabel}`);
    this.emit('hand_opened', {
      playerIndex,
      mode: chosenType,
      totalPoints: chosenType === 'CIFT' ? 0 : opts.totalPoints,
      pers: chosenPers,
      remainingCount: player.hand.length
    });

    if (player.hand.length === 0) {
      this.log(`👑 ${player.name} ELİNİ AÇARAK TÜM TAŞLARINI BİTİRDİ!`);
      this.endRound(player, false);
    }
    return true;
  }

  // Lay down additional complete pers/pairs from hand after already having opened
  layDownNewPers(playerIndex) {
    if (this.gameState !== 'PLAYING' || this.currentTurn !== playerIndex || this.turnPhase !== 'DISCARD') {
      return 0;
    }
    const player = this.players[playerIndex];
    if (!player || !player.hasOpened) {
      this.log('⚠️ Yeni per açmak için önce elinizi açmış olmalısınız.');
      return 0;
    }

    const newPers = player.openedType === 'CIFT'
      ? this.findPairsInHand(player.hand)
      : this.findBestPersInHand(player.hand);

    if (!newPers || newPers.length === 0) return 0;

    newPers.forEach(per => {
      this.tableOpenedPers.push({ playerIndex, perType: per.type, tiles: per.tiles });
      per.tiles.forEach(ot => {
        const idx = player.hand.findIndex(t => t.id === ot.id);
        if (idx !== -1) player.hand.splice(idx, 1);
      });
    });

    this.log(`✨ ${player.name}, masaya ${newPers.length} yeni ${player.openedType === 'CIFT' ? 'çift' : 'per'} indirdi!`);
    this.emit('pers_laid_down', {
      playerIndex,
      pers: newPers,
      remainingCount: player.hand.length
    });

    if (player.hand.length === 0) {
      this.log(`👑 ${player.name} TÜM TAŞLARINI İNDİREREK BİTİRDİ!`);
      this.endRound(player, false);
    }
    return newPers.length;
  }

  // Discard tile
  discardTile(playerIndex, tileId) {
    if (this.gameState !== 'PLAYING' || this.currentTurn !== playerIndex || this.turnPhase !== 'DISCARD') {
      return false;
    }

    const player = this.players[playerIndex];
    const tileIdx = player.hand.findIndex(t => t.id === tileId);
    if (tileIdx === -1) return false;

    const candidateTile = player.hand[tileIdx];
    const penaltyInfo = this.getDiscardPenaltyInfo(playerIndex, candidateTile);

    const tile = player.hand.splice(tileIdx, 1)[0];
    this.discardPiles[playerIndex].push(tile);

    this.log(`${player.name}: ${tile.colorName} ${tile.isFakeOkey ? 'Sahte Okey' : tile.number} attı.`);

    if (penaltyInfo.willPenalize) {
      player.extraPenalty = (player.extraPenalty || 0) + penaltyInfo.penaltyPoints;
      player.totalPenalty += penaltyInfo.penaltyPoints;
      this.log(`🚨 CEZA (+${penaltyInfo.penaltyPoints} Puan): ${player.name} — ${penaltyInfo.reason}`);
      this.emit('penalty_incurred', {
        playerIndex,
        points: penaltyInfo.penaltyPoints,
        reason: penaltyInfo.reason,
        tile
      });
    }

    // Check if player has 0 tiles left -> FINISH!
    if (player.hand.length === 0) {
      const isOkeyFinish = tile.isRealOkey;
      this.log(`👑 ${player.name} ${isOkeyFinish ? '🌟 OKEY ATARAK BİTTİ (-202 Puan)!' : '101 ELİNİ BİTİRDİ (-101 Puan)!'}`);
      this.endRound(player, isOkeyFinish);
      return true;
    }

    this.emit('tile_discarded', {
      playerIndex,
      tile,
      remainingHandCount: player.hand.length
    });

    this.currentTurn = (this.currentTurn + 1) % 4;
    this.turnPhase = 'DRAW';

    this.emit('turn_changed', {
      currentTurn: this.currentTurn,
      turnPhase: this.turnPhase
    });

    this.checkTurnAction();
    return true;
  }

  checkTurnAction() {
    if (this.gameState !== 'PLAYING') return;
    const activePlayer = this.players[this.currentTurn];
    if (!activePlayer || !activePlayer.isBot) return;

    if (this.turnPhase === 'DRAW') {
      setTimeout(() => {
        if (this.currentTurn === activePlayer.id && this.turnPhase === 'DRAW') {
          this.drawFromStack(activePlayer.id);
        }
      }, 700 + Math.random() * 400);
    } else if (this.turnPhase === 'DISCARD') {
      setTimeout(() => {
        if (this.currentTurn === activePlayer.id && this.turnPhase === 'DISCARD') {
          // If bot can open hand (101+ SERI or 5+ CIFT), do it!
          if (!activePlayer.hasOpened) {
            const opts = this.getOpeningOptions(activePlayer.id);
            if (opts.canOpenSeri) {
              this.openHand(activePlayer.id, 'SERI');
            } else if (opts.canOpenPairs) {
              this.openHand(activePlayer.id, 'CIFT');
            }
          }

          // After opening: steal replaceable table Okeys, lay down new pers, and meld fitting tiles
          if (activePlayer.hasOpened && this.gameState === 'PLAYING' && activePlayer.hand.length > 1) {
            if (this.findReplaceableOkeyTargets(activePlayer.id).length > 0) {
              this.replaceOkeyInTablePer(activePlayer.id);
            }
            if (activePlayer.hand.length > 3) {
              this.layDownNewPers(activePlayer.id);
            }
            if (this.gameState === 'PLAYING' && activePlayer.hand.length > 1) {
              this.meldAllPossible(activePlayer.id);
            }
          }
          if (this.gameState !== 'PLAYING' || this.currentTurn !== activePlayer.id) return;

          // Prefer discarding a safe tile that does not trigger +101 işlek/okey penalty
          const safeTile = [...activePlayer.hand]
            .reverse()
            .find(t => !this.getDiscardPenaltyInfo(activePlayer.id, t).willPenalize);
          const chosen = safeTile || activePlayer.hand[activePlayer.hand.length - 1] || activePlayer.hand[0];
          if (chosen) {
            this.discardTile(activePlayer.id, chosen.id);
          }
        }
      }, 800 + Math.random() * 500);
    }
  }

  endRound(winner, isOkeyFinish) {
    this.gameState = 'HAND_OVER';
    const multiplier = isOkeyFinish ? 2 : 1;

    this.players.forEach(p => {
      if (winner && p.id === winner.id) {
        p.handPenalty = isOkeyFinish ? -202 : -101;
      } else if (!p.hasOpened) {
        p.handPenalty = 202 * multiplier; // Unopened penalty: 202 (404 if winner finished with Okey)
      } else {
        // Sum remaining tiles in hand (unplayed real Okey counts +101)
        let remainingSum = 0;
        p.hand.forEach(t => {
          remainingSum += t.isRealOkey ? 101 : (t.number || 0);
        });
        const pairMult = p.openedType === 'CIFT' ? 2 : 1;
        p.handPenalty = remainingSum * Math.max(multiplier, pairMult);
      }
      p.totalPenalty += p.handPenalty;
    });

    this.log(`101 Eli Tamamlandı! Cezalar hesaplandı${isOkeyFinish ? ' (Okeyle Bitiş 2x)' : ''}.`);

    if (this.currentHand >= this.totalHands) {
      this.gameState = 'GAME_OVER';
      // Winner is player with LOWEST penalty points
      const sorted = [...this.players].sort((a, b) => a.totalPenalty - b.totalPenalty);
      const champion = sorted[0];
      this.log(`🏆 101 OKEY ŞAMPİYONU: ${champion.name} (${champion.totalPenalty} Ceza Puanı)`);
      this.emit('match_winner', { winner: champion, players: this.players });
    } else {
      this.emit('round_ended', {
        hand: this.currentHand,
        totalHands: this.totalHands,
        players: this.players
      });
    }
  }
}
