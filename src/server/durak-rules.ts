import 'server-only';
import { randomInt } from 'node:crypto';
import { suits, type Card, type GameView, type LegalMoves, type Move, type Pair, type Suit, type Turn } from '@/game/types';

export type Game = {
  seats: string[]; hands: Map<string, Card[]>; stock: Card[]; trump: Suit; table: Pair[]; discard: Card[];
  attacker: string; defender: string; actor: string; turn: Turn; cap: number; taking: boolean;
  passes: Set<string>; throwAfter: string; loser: string | null; skipped: string | null; version: number;
};

export function createGame(seats: string[], version: number): Game {
  const stock = suits.flatMap(suit => Array.from({ length: 9 }, (_, i): Card => ({ id: `${suit}-${i + 6}`, suit, rank: i + 6 })));
  for (let i = stock.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [stock[i], stock[j]] = [stock[j], stock[i]];
  }
  const trump = stock[stock.length - 1].suit;
  const hands = new Map(seats.map(id => [id, [] as Card[]]));
  for (let round = 0; round < 6; round++) {
    for (const id of seats) hands.get(id)!.push(stock.shift()!);
  }
  let attacker = seats[0];
  let lowestTrump = Infinity;
  for (const [id, hand] of hands) {
    for (const card of hand) if (card.suit === trump && card.rank < lowestTrump) {
      attacker = id;
      lowestTrump = card.rank;
    }
  }
  const defender = seats[(seats.indexOf(attacker) + 1) % seats.length];
  return { seats, hands, stock, trump, table: [], discard: [], attacker, defender, actor: attacker, turn: 'lead',
    cap: 6, taking: false, passes: new Set(), throwAfter: attacker, loser: null, skipped: null, version };
}

function handOf(game: Game, id: string) { return game.hands.get(id) ?? []; }

// The clockwise order starts immediately after the supplied seat and includes that seat last.
function clockwise(game: Game, after: string) {
  const start = game.seats.indexOf(after) + 1;
  return [...game.seats.slice(start), ...game.seats.slice(0, start)];
}

function beats(card: Card, target: Card, trump: Suit) {
  if (card.suit === target.suit) return card.rank > target.rank;
  return card.suit === trump;
}

export function legalMoves(game: Game, id: string): LegalMoves {
  const empty = { cards: [], pass: false, take: false };
  if (game.actor !== id || game.turn === 'finished') return empty;
  const hand = handOf(game, id);
  if (game.turn === 'lead') return { ...empty, cards: hand.map(card => card.id) };
  if (game.turn === 'defend') {
    const target = game.table[game.table.length - 1].attack;
    return { ...empty, cards: hand.filter(card => beats(card, target, game.trump)).map(card => card.id), take: true };
  }
  const ranksOnTable = new Set(game.table.flatMap(pair => [pair.attack.rank, pair.defense?.rank]));
  return { ...empty, cards: hand.filter(card => ranksOnTable.has(card.rank)).map(card => card.id), pass: true };
}

function finishTrick(game: Game) {
  const cards = game.table.flatMap(pair => pair.defense ? [pair.attack, pair.defense] : [pair.attack]);
  if (game.taking) handOf(game, game.defender).push(...cards);
  else game.discard.push(...cards);

  const drawOrder = [game.attacker, ...clockwise(game, game.attacker).filter(id => id !== game.attacker && id !== game.defender), game.defender];
  for (const id of drawOrder) {
    const hand = handOf(game, id);
    while (hand.length < 6 && game.stock.length > 0) hand.push(game.stock.shift()!);
  }
  game.table = [];
  const remaining = game.seats.filter(id => handOf(game, id).length > 0);
  if (remaining.length <= 1) {
    game.turn = 'finished';
    game.loser = remaining[0] ?? null;
    return;
  }
  const oldDefender = game.defender;
  const order = clockwise(game, oldDefender);
  game.skipped = game.taking ? oldDefender : null;
  game.attacker = !game.taking && remaining.includes(oldDefender) ? oldDefender : order.find(id => remaining.includes(id))!;
  game.defender = clockwise(game, game.attacker).find(id => remaining.includes(id))!;
  game.actor = game.attacker;
  game.turn = 'lead';
  game.cap = Math.min(6, handOf(game, game.defender).length);
  game.taking = false;
  game.passes.clear();
  game.throwAfter = game.attacker;
}

function offerThrow(game: Game) {
  const next = game.table.length < game.cap && clockwise(game, game.throwAfter).find(id => id !== game.defender && !game.passes.has(id) && handOf(game, id).length > 0);
  if (!next) {
    finishTrick(game);
    return;
  }
  game.actor = next;
  game.turn = 'throw';
}

export function applyMove(game: Game, id: string, move: Move): boolean {
  const legal = legalMoves(game, id);
  if (move.kind === 'pass') {
    if (!legal.pass) return false;
    game.passes.add(id);
    game.throwAfter = id;
    offerThrow(game);
  } else if (move.kind === 'take') {
    if (!legal.take) return false;
    game.taking = true;
    offerThrow(game);
  } else {
    if (!legal.cards.includes(move.cardId)) return false;
    const hand = handOf(game, id);
    const [card] = hand.splice(hand.findIndex(item => item.id === move.cardId), 1);
    if (game.turn === 'defend') {
      game.table[game.table.length - 1].defense = card;
      offerThrow(game);
    } else {
      game.table.push({ attack: card });
      if (game.turn === 'throw') game.throwAfter = id;
      game.passes.clear();
      if (game.taking) offerThrow(game);
      else {
        game.turn = 'defend';
        game.actor = game.defender;
      }
    }
  }
  game.version++;
  return true;
}

export function gameView(game: Game, id: string): GameView {
  return {
    version: game.version, turn: game.turn, actor: game.actor, attacker: game.attacker, defender: game.defender,
    taking: game.taking, hand: [...handOf(game, id)].sort((a, b) => Number(a.suit === game.trump) - Number(b.suit === game.trump) || suits.indexOf(a.suit) - suits.indexOf(b.suit) || a.rank - b.rank),
    stock: game.stock.length, trump: game.trump, trumpCard: game.stock.at(-1) ?? null,
    table: game.table, discard: game.discard, moves: legalMoves(game, id), loser: game.loser, skipped: game.skipped,
  };
}
