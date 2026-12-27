export const playerCookie = 'durak-player';
export const avatars = ['Залаты Гром', 'Зялёны Прамень', 'Сіні Шторм', 'Медны Волат', 'Фіялетавы Цень', 'Ружовая Зорка', 'Ледзяная Іскра', 'Агністая Страла', 'Ізумрудная Маска', 'Чырвоная Маланка'] as const;
export const suits = ['spade', 'heart', 'diamond', 'club'] as const;
export type Suit = typeof suits[number];
export const symbols: Record<Suit, string> = {spade: '♠', heart: '♥', diamond: '♦', club: '♣'};
export const suitNames: Record<Suit, string> = {spade: 'Пікі', heart: 'Чэрвы', diamond: 'Бубны', club: 'Трэфы'};
export const ranks = ['', '', '', '', '', '', '6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'];
const rankNames = ['', '', '', '', '', '', 'Шасцёрка', 'Сямёрка', 'Васьмёрка', 'Дзявятка', 'Дзясятка', 'Валет', 'Дама', 'Кароль', 'Туз'];
export type Card = { id: string; suit: Suit; rank: number };
export function cardName(card: Card) { return `${rankNames[card.rank]}, ${suitNames[card.suit].toLowerCase()}`; }
export type Pair = { attack: Card; defense?: Card };
export type Move = { kind: 'play'; cardId: string } | { kind: 'pass' } | { kind: 'take' };
export type Turn = 'lead' | 'defend' | 'throw' | 'finished';
export type LegalMoves = { cards: string[]; pass: boolean; take: boolean };
export type Player = { id: string; name: string; avatar: number; bot: boolean };
export type Speech = { text: string; until: number };
export type Seat = Player & { speech?: Speech; count: number; online: boolean };
export type GameView = {
  version: number; turn: Turn; actor: string; attacker: string; defender: string; taking: boolean;
  hand: Card[]; stock: number; trump: Suit; trumpCard: Card | null; table: Pair[]; discard: Card[];
  moves: LegalMoves; loser: string | null; skipped: string | null;
};
export type RoomSummary = { id: string; name: string; capacity: number; size: number; owner: string; state: 'waiting' | 'playing' | 'finished' };
export type RoomView = RoomSummary & { ownerId: string; expiresAt: number; seats: Seat[]; game: GameView | null };
export type Snapshot = { now: number; me: Player | null; rooms: RoomSummary[]; room: RoomView | null; notice: string | null };
export type RoomCommand = { kind: 'leave' | 'delete' | 'add-bot' | 'start' }
  | { kind: 'remove-bot'; playerId: string } | { kind: 'speak'; text: string }
  | { kind: 'move'; version: number; move: Move };
export type ClientCommand = { kind: 'register'; name: string; avatar: number } | { kind: 'signout' }
  | { kind: 'create'; name: string; capacity: number } | { kind: 'join'; roomId: string } | (RoomCommand & { roomId: string });
