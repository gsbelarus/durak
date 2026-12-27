import 'server-only';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { avatars, type Player, type RoomSummary, type RoomView, type Snapshot, type Speech } from '@/game/types';
import { applyMove, createGame, gameView, type Game } from './durak-rules';
import { botLine, botNames, chooseMove } from './durak-bots';

const text = (limit: number) => z.string().trim().normalize('NFC').min(1).max(limit).regex(/[^\p{C}\s]/u).regex(/^[^\p{C}]*$/u);
const roomId = z.string().uuid();
const move = z.discriminatedUnion('kind', [z.object({ kind: z.literal('play'), cardId: z.string().max(16) }), z.object({ kind: z.literal('pass') }), z.object({ kind: z.literal('take') })]);
export const action = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('register'), name: text(24), avatar: z.number().int().min(0).max(avatars.length - 1) }),
  z.object({ kind: z.literal('signout') }),
  z.object({ kind: z.literal('create'), name: text(40), capacity: z.number().int().min(2).max(6) }),
  z.object({ kind: z.literal('join'), roomId }),
  z.object({ kind: z.literal('leave'), roomId }),
  z.object({ kind: z.literal('delete'), roomId }),
  z.object({ kind: z.literal('add-bot'), roomId }),
  z.object({ kind: z.literal('remove-bot'), roomId, playerId: z.string().uuid() }),
  z.object({ kind: z.literal('start'), roomId }),
  z.object({ kind: z.literal('speak'), roomId, text: text(120) }),
  z.object({ kind: z.literal('move'), roomId, version: z.number().int().nonnegative(), move }),
]);
type Action = z.infer<typeof action>;
type Session = { player: Player; roomId: string | null; seen: number; notice: string | null };
type Room = { id: string; name: string; capacity: number; owner: Player; seats: Player[]; expiresAt: number;
  game: Game | null; speech: Map<string, Speech>; nextBotMove: number; nextBotSpeech: number; };
type Store = { sessions: Map<string, Session>; people: Map<string, Session>; rooms: Map<string, Room>; version: number; botNumber: number };
const globalStore = globalThis as typeof globalThis & { durakStore?: Store };
const roomAge = 2 * 60 * 60 * 1000;
const absence = 2 * 60 * 1000;
const roomLimit = 100;
const utterance = 8000;

function store(): Store {
  if (globalStore.durakStore) return globalStore.durakStore;
  const state: Store = { sessions: new Map(), people: new Map(), rooms: new Map(), version: 0, botNumber: 0 };
  globalStore.durakStore = state;
  setInterval(() => tick(state, Date.now()), 400).unref();
  return state;
}

const nameKey = (name: string) => name.replace(/\s+/gu, ' ').normalize('NFKC').toLowerCase();
function nameTaken(state: Store, name: string) {
  const key = nameKey(name);
  return [...state.people.values()].some(session => nameKey(session.player.name) === key) ||
    [...state.rooms.values()].some(room => room.seats.some(player => player.bot && nameKey(player.name) === key));
}
const playing = (room: Room) => room.game !== null && room.game.turn !== 'finished';

function closeRoom(state: Store, room: Room, message: string) {
  state.rooms.delete(room.id);
  for (const player of room.seats) {
    const session = state.people.get(player.id);
    if (session) { session.roomId = null; session.notice = message; }
  }
}

function leaveRoom(state: Store, room: Room, session: Session) {
  if (room.owner.id === session.player.id) {
    closeRoom(state, room, 'Уладальнік выйшаў. Пакой закрыты.');
    return;
  }
  room.seats = room.seats.filter(player => player.id !== session.player.id);
  room.speech.delete(session.player.id);
  session.roomId = null;
}

function removeSession(state: Store, token: string, session: Session) {
  const room = session.roomId ? state.rooms.get(session.roomId) : undefined;
  if (room) leaveRoom(state, room, session);
  state.people.delete(session.player.id);
  state.sessions.delete(token);
}

function tick(state: Store, now: number) {
  for (const room of state.rooms.values()) {
    if (room.expiresAt <= now) closeRoom(state, room, 'Час пакоя скончыўся. Пакой закрыты.');
  }
  for (const [token, session] of state.sessions) {
    const room = session.roomId ? state.rooms.get(session.roomId) : undefined;
    if (now - session.seen >= absence && (!room || !playing(room))) removeSession(state, token, session);
  }
  for (const room of state.rooms.values()) {
    const game = room.game;
    const bot = room.seats.find(player => player.id === game?.actor && player.bot);
    if (game && game.turn !== 'finished' && bot && room.nextBotMove <= now) {
      const { move, situation } = chooseMove(gameView(game, bot.id));
      applyMove(game, bot.id, move);
      room.nextBotMove = now + 1000;
      if (randomInt(3) === 0 && room.nextBotSpeech - now < 9000) {
        room.speech.set(bot.id, { text: botLine(situation), until: now + utterance });
        room.nextBotSpeech = now + 11000;
      }
    }
    if (room.nextBotSpeech <= now) {
      const bots = room.seats.filter(player => player.bot);
      if (bots.length > 0) {
        const speaker = bots[randomInt(bots.length)];
        const situation = !game ? 'waiting' : game.turn === 'finished' ? 'finished' : 'observing';
        room.speech.set(speaker.id, { text: botLine(situation), until: now + utterance });
      }
      room.nextBotSpeech = now + 12000;
    }
  }
}

function summary(room: Room): RoomSummary {
  return { id: room.id, name: room.name, capacity: room.capacity, size: room.seats.length, owner: room.owner.name,
    state: !room.game ? 'waiting' : playing(room) ? 'playing' : 'finished' };
}

export function snapshot(token?: string): Snapshot {
  const state = store();
  const now = Date.now();
  const session = token ? state.sessions.get(token) : undefined;
  if (session) session.seen = now;
  tick(state, now);
  const room = session?.roomId ? state.rooms.get(session.roomId) : undefined;
  let view: RoomView | null = null;
  if (room && session) {
    view = { ...summary(room), ownerId: room.owner.id, expiresAt: room.expiresAt,
      game: room.game ? gameView(room.game, session.player.id) : null,
      seats: room.seats.map(player => {
        const speech = room.speech.get(player.id);
        return { ...player, count: room.game?.hands.get(player.id)?.length ?? 0,
          online: player.bot || now - (state.people.get(player.id)?.seen ?? 0) < 10000,
          speech: speech && speech.until > now ? speech : undefined };
      }),
    };
  }
  return { now, me: session?.player ?? null, rooms: session ? Array.from(state.rooms.values(), summary) : [], room: view, notice: session?.notice ?? null };
}

class RuleError extends Error {}
function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message);
}
export function ruleMessage(error: unknown) { return error instanceof RuleError ? error.message : null; }

export function dispatch(token: string | undefined, input: Action): string | undefined {
  const state = store();
  const now = Date.now();
  tick(state, now);
  const session = token ? state.sessions.get(token) : undefined;
  if (input.kind === 'register') {
    if (session) return token;
    requireRule(!nameTaken(state, input.name), 'Гэтае імя ўжо занятае. Абярыце іншае.');
    requireRule(state.sessions.size < 1200, 'Зараз зашмат гульцоў. Паспрабуйце крыху пазней.');
    const player = { id: randomUUID(), name: input.name, avatar: input.avatar, bot: false };
    const visitor = { player, roomId: null, seen: now, notice: null };
    const newToken = randomUUID();
    state.sessions.set(newToken, visitor);
    state.people.set(player.id, visitor);
    return newToken;
  }
  requireRule(token && session, 'Спачатку ўвайдзіце пад сваім імем.');
  session.seen = now;
  const player = session.player;
  const room = session.roomId ? state.rooms.get(session.roomId) : undefined;
  if (input.kind === 'signout') {
    requireRule(!room || !playing(room), 'Нельга выйсці, пакуль ідзе партыя.');
    removeSession(state, token, session);
    return undefined;
  }
  if (input.kind === 'create') {
    requireRule(!room, 'Спачатку выйдзіце з бягучага пакоя.');
    requireRule(![...state.rooms.values()].some(item => nameKey(item.name) === nameKey(input.name)), 'Пакой з такой назвай ужо існуе. Абярыце іншую назву.');
    requireRule(state.rooms.size < roomLimit, 'Дасягнута мяжа ў 100 пакояў. Паспрабуйце пазней.');
    const id = randomUUID();
    state.rooms.set(id, { id, name: input.name, capacity: input.capacity, owner: player, seats: [player], expiresAt: now + roomAge,
      game: null, speech: new Map(), nextBotMove: now, nextBotSpeech: now + 10000 });
    session.roomId = id;
    session.notice = null;
    return token;
  }
  if (input.kind === 'join') {
    requireRule(!room, 'Спачатку выйдзіце з бягучага пакоя.');
    const target = state.rooms.get(input.roomId);
    requireRule(target, 'Гэты пакой ужо закрыты.');
    requireRule(!target.game, 'Гульня ў гэтым пакоі ўжо пачалася.');
    requireRule(target.seats.length < target.capacity, 'У гэтым пакоі няма вольных месцаў.');
    target.seats.push(player);
    session.roomId = target.id;
    session.notice = null;
    return token;
  }
  requireRule(room && room.id === input.roomId, 'Вы больш не ў гэтым пакоі.');
  switch (input.kind) {
    case 'leave':
      requireRule(!playing(room), 'Нельга пакінуць пакой, пакуль ідзе партыя.');
      leaveRoom(state, room, session);
      break;
    case 'delete':
      requireRule(room.owner.id === player.id, 'Толькі ўладальнік можа закрыць пакой.');
      closeRoom(state, room, 'Уладальнік закрыў пакой.');
      break;
    case 'add-bot': {
      requireRule(room.owner.id === player.id && !room.game, 'Толькі ўладальнік можа дадаць бота да пачатку гульні.');
      requireRule(room.seats.length < room.capacity, 'У пакоі няма вольных месцаў.');
      const avatar = randomInt(avatars.length);
      const base = botNames[avatar < 5 ? randomInt(7) : 7 + randomInt(7)];
      let name = base;
      while (nameTaken(state, name)) name = `${base} · ${++state.botNumber}`;
      const id = randomUUID();
      room.seats.push({ id, name, avatar, bot: true });
      room.speech.set(id, { text: botLine('waiting'), until: now + utterance });
      break;
    }
    case 'remove-bot':
      requireRule(room.owner.id === player.id && !room.game, 'Толькі ўладальнік можа прыбраць бота да пачатку гульні.');
      requireRule(room.seats.some(seat => seat.id === input.playerId && seat.bot), 'Гэтага бота няма ў пакоі.');
      room.seats = room.seats.filter(seat => seat.id !== input.playerId);
      room.speech.delete(input.playerId);
      break;
    case 'start':
      requireRule(room.owner.id === player.id && !playing(room), 'Толькі ўладальнік можа пачаць новую партыю.');
      requireRule(room.seats.length >= 2, 'Патрэбна прынамсі два гульцы.');
      state.version += 1;
      room.game = createGame(room.seats.map(seat => seat.id), Math.max(state.version, (room.game?.version ?? 0) + 1));
      room.nextBotMove = now + 1200;
      break;
    case 'speak':
      room.speech.set(player.id, { text: input.text, until: now + utterance });
      break;
    case 'move':
      requireRule(room.game && playing(room) && room.game.version === input.version, 'Ход ужо змяніўся. Зірніце на стол.');
      requireRule(applyMove(room.game, player.id, input.move), 'Гэты ход цяпер немагчымы.');
      room.nextBotMove = now + 1000;
      break;
  }
  return token;
}
