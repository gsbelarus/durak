import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { cardName, suitNames, symbols, type GameView, type Player, type RoomCommand, type RoomView, type Seat } from '@/game/types';
import { Avatar, Candle, CardBack, CardFace } from './Artwork';

function status(seat: Seat, game: GameView | null) {
  if (!game) return seat.online ? 'За сталом' : 'Па-за сеткай';
  if (game.turn === 'finished') return game.loser === seat.id ? 'Дурань' : 'Без карт';
  if (!seat.online) return 'Па-за сеткай';
  if (seat.id === game.defender) return game.taking ? 'Забірае карты' : 'Абараняецца';
  if (seat.id === game.actor && game.turn === 'throw') return 'Чарга падкідваць';
  if (seat.id === game.attacker) return 'Атакуе';
  if (seat.id === game.skipped) return 'Прапускае ход';
  if (!seat.count && game.stock === 0) return 'Без карт';
  return 'Чакае ходу';
}

function Seats({ room, me, busy, send }: { room: RoomView; me: Player; busy: boolean; send: Send }) {
  const { game } = room;
  return <ul className={`seats ${game ? 'during-game' : ''}`} aria-label="Гульцы" style={{ '--seats': room.seats.length } as CSSProperties}>
    {room.seats.map(seat => {
      const own = seat.id === me.id;
      const owner = seat.id === room.ownerId;
      const active = game && game.turn !== 'finished' && game.actor === seat.id;
      return <li key={seat.id} className={`seat ${active ? 'active-seat' : ''}`} data-seat={seat.id}>
        <div className="seat-status">{status(seat, game)}</div>
        <div className="seat-avatar"><Avatar index={seat.avatar} size={game ? 42 : 65} />
          {owner && <span className="owner-mark" title="Уладальнік пакоя" aria-label="Уладальнік пакоя">♛</span>}
        </div>
        <div className="seat-name" title={seat.name}>{seat.name}{own && <small> · Вы</small>}</div>
        {game && !own ? <div className="opponent-cards" aria-label={`Карт у руцэ: ${seat.count}`}>
          {Array.from({ length: Math.min(seat.count, 6) }, (_, index) => <CardBack key={index} />)}<span>{seat.count}</span>
        </div> : <div className="seat-kind">{seat.bot ? 'Бот' : game ? `${seat.count} у руцэ` : 'Гулец'}</div>}
        {seat.speech && <div className="speech" key={seat.speech.until} title={seat.speech.text}>{seat.speech.text}</div>}
        {!game && me.id === room.ownerId && seat.bot && <button type="button" className="quiet remove-bot" disabled={busy} onClick={() => void send({ kind: 'remove-bot', playerId: seat.id })} aria-label={`Прыбраць бота ${seat.name}`}>Прыбраць бота</button>}
      </li>;
    })}
  </ul>;
}

type Send = (command: RoomCommand) => Promise<boolean>;
function Chat({ send, busy }: { send: Send; busy: boolean }) {
  const [draft, setDraft] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (text && await send({ kind: 'speak', text })) setDraft(current => current === draft ? '' : current);
  }
  return <form className="chat" onSubmit={submit}>
    <label className="sr-only" htmlFor="say">Ваша рэпліка</label>
    <input id="say" value={draft} onChange={event => setDraft(event.target.value)} placeholder="Ваша рэпліка…" maxLength={120} autoComplete="off" />
    <button className="secondary" disabled={busy || !draft.trim()}>Сказаць</button>
  </form>;
}

function turnLabel(game: GameView, room: RoomView, me: Player) {
  const actor = room.seats.find(seat => seat.id === game.actor)?.name;
  if (game.turn === 'finished') {
    const loser = room.seats.find(seat => seat.id === game.loser)?.name;
    return loser ? `Дурань у гэтай партыі: ${loser}` : 'Нічыя: ні ў кога не засталося карт.';
  }
  if (game.actor === me.id) {
    if (game.turn === 'lead') return 'Ваш ход: выберыце карту для атакі.';
    if (game.turn === 'defend') return 'Ваша абарона: накрыйце карту або забярыце са стала.';
    if (game.taking) return 'Абаронца бярэ. Падкіньце ўдагонку або прапусціце.';
    return 'Ваша чарга: падкіньце карту або прапусціце.';
  }
  if (game.turn === 'lead') return `Чакаем, пакуль ${actor} пачне атаку.`;
  if (game.turn === 'defend') return `Абараняецца: ${actor}.`;
  return game.taking ? `Абаронца бярэ. Чарга падкідваць: ${actor}.` : `Чарга падкідваць: ${actor}.`;
}

function Board({ game }: { game: GameView }) {
  return <div className="board" aria-label="Картачны стол">
    <Candle side="left" /><Candle side="right" />
    <div className="stock zone">
      <span className="zone-label">КАЛОДА · {game.stock}</span>
      <div className="stock-cards">
        {game.trumpCard && <div className="open-trump"><CardFace card={game.trumpCard} /></div>}
        {game.stock > 0 ? <CardBack /> : <div className="empty-card" aria-hidden="true">—</div>}
      </div>
      <span className="trump">{symbols[game.trump]} Казыр: {suitNames[game.trump]}</span>
    </div>
    <section className="battle zone" aria-label="Атака і абарона">
      <span className="zone-label">АТАКА І АБАРОНА</span>
      <div className="pairs">{game.table.length ? game.table.map(pair => <div className="pair" key={pair.attack.id}>
        <CardFace card={pair.attack} />{pair.defense && <div className="defense"><CardFace card={pair.defense} /></div>}
      </div>) : <div className="empty-battle"><span aria-hidden="true">♠</span>{game.turn === 'finished' ? 'Партыя скончылася' : 'Чакаем першую карту'}</div>}</div>
    </section>
    <section className="discard zone" aria-label="Скід">
      <span className="zone-label">СКІД · {game.discard.length}</span>
      {game.discard.length > 0 ? <details><summary aria-label="Паказаць скінутыя карты"><CardFace card={game.discard[game.discard.length - 1]} /><span>Усе карты</span></summary><div className="discard-cards">
        {game.discard.map(card => <CardFace key={card.id} card={card} />)}
      </div></details> : <><div className="empty-card" aria-hidden="true">✧</div><span className="muted">Пакуль пуста</span></>}
    </section>
  </div>;
}

function Table({ room, game, me, busy, send }: { room: RoomView; game: GameView; me: Player; busy: boolean; send: Send }) {
  const play = (move: Extract<RoomCommand, { kind: 'move' }>['move']) => void send({ kind: 'move', version: game.version, move });
  return <>
    <Board game={game} />
    <section className="hand-tray" aria-label="Ваша рука">
      <div className="hand-top"><div><span className="eyebrow">ВАША РУКА · {game.hand.length}</span><p className="turn-text" aria-live="polite">{turnLabel(game, room, me)}</p></div>
        <div className="move-actions">{game.moves.take && <button className="primary" disabled={busy} onClick={() => play({ kind: 'take' })}>Забраць карты</button>}
          {game.moves.pass && <button className="secondary" disabled={busy} onClick={() => play({ kind: 'pass' })}>Прапусціць</button>}
          {game.turn === 'finished' && me.id === room.ownerId && <button className="primary" disabled={busy || room.seats.length < 2} onClick={() => void send({ kind: 'start' })}>Новая партыя</button>}
        </div>
      </div>
      <div className="hand" data-testid="own-hand">{game.hand.map(card => <button key={card.id} type="button" className="hand-card" aria-label={cardName(card)} disabled={busy || !game.moves.cards.includes(card.id)} onClick={() => play({ kind: 'play', cardId: card.id })}><CardFace card={card} /></button>)}
        {!game.hand.length && <p className="muted">У вас няма карт.</p>}
      </div>
    </section>
  </>;
}

export function Room({ room, me, busy, now, send }: { room: RoomView; me: Player; busy: boolean; now: number; send: Send }) {
  const own = room.ownerId === me.id;
  const count = Math.max(0, Math.ceil((room.expiresAt - now) / 1000));
  const countdown = `${Math.floor(count / 60)}:${String(count % 60).padStart(2, '0')}`;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; return () => { element?.close(); }; }, []);
  const { game } = room;
  return <section className={`room ${game ? 'room-game' : 'room-waiting'}`}>
    <div className="section-header room-heading"><div><p className="eyebrow">✦ &ensp; {game ? 'КАРТАЧНЫ СТОЛ' : 'ЧАКАЕМ ГУЛЬЦОЎ'} · {room.seats.length} / {room.capacity}</p><h1>{room.name}</h1></div>
      <div className="room-actions">
        {room.state !== 'playing' && <button className="secondary" disabled={busy} onClick={() => own ? dialog.current?.showModal() : void send({ kind: 'leave' })}>Выйсці з пакоя</button>}
        {own && <button className="danger" disabled={busy} onClick={() => dialog.current?.showModal()}>Закрыць пакой</button>}
      </div>
    </div>
    {count <= 900 && <div className="expiry" role="status">✦ &ensp; Пакой закрыецца праз <strong>{countdown}</strong></div>}
    <Seats room={room} me={me} busy={busy} send={send} />
    {game ? <Table game={game} room={room} me={me} busy={busy} send={send} /> : <section className="waiting-table panel">
      <Candle side="left" /><Candle side="right" />
      <span className="waiting-suits" aria-hidden="true">♠ ♥ ♦ ♣</span><h2>Стол гатовы</h2>
      <p className="muted">{own ? 'Дачакайцеся сяброў або дадайце ботаў. Для пачатку патрэбныя прынамсі два гульцы.' : 'Калі ўсе збяруцца, уладальнік пачне партыю.'}</p>
      {own && <div className="waiting-actions">
        <button className="secondary" disabled={busy || room.seats.length >= room.capacity} onClick={() => void send({ kind: 'add-bot' })}>＋ Дадаць бота</button>
        <button className="primary" disabled={busy || room.seats.length < 2} onClick={() => void send({ kind: 'start' })}>Пачаць партыю</button>
      </div>}
    </section>}
    <div className="chat-row"><Chat busy={busy} send={send} />{!game && <span className="muted">Рэплікі бачныя толькі ў гэтым пакоі.</span>}</div>
    {own && <dialog ref={dialog} className="confirm" aria-labelledby="close-title"><h2 id="close-title">Закрыць пакой?</h2>
      <p>Усе гульцы вернуцца да спісу пакояў.{room.state === 'playing' && ' Бягучая партыя скончыцца.'}</p>
      <div className="room-actions"><button className="secondary" onClick={() => dialog.current?.close()}>Скасаваць</button>
        <button className="danger" disabled={busy} onClick={() => { dialog.current?.close(); void send({ kind: 'delete' }); }}>Так, закрыць пакой</button></div>
    </dialog>}
  </section>;
}
