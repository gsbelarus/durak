import { useState, type FormEvent } from 'react';
import { avatars, type Player, type RoomSummary } from '@/game/types';
import { Avatar, Candle, CardFace } from './Artwork';

export function Entry({ busy, enter }: { busy: boolean; enter: (name: string, avatar: number) => void }) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(0);
  function submit(event: FormEvent) { event.preventDefault(); if (name.trim()) enter(name, avatar); }
  return <>
    <section className="entry">
      <div className="hero">
        <Candle side="left" />
        <div className="eyebrow">✦ &ensp; КЛАСІЧНАЯ КАРТАЧНАЯ ГУЛЬНЯ &ensp; ✦</div>
        <h1>Дурань<span>.</span></h1>
        <p>Казыр на стале. Карты ў руках.<br />Ваша чарга зрабіць ход.</p>
        <div className="hero-cards" aria-hidden="true">
          <div className="hero-card"><CardFace card={{ id: 'heart-12', suit: 'heart', rank: 12 }} /></div>
          <div className="hero-card"><CardFace card={{ id: 'spade-13', suit: 'spade', rank: 13 }} /></div>
          <div className="hero-card"><CardFace card={{ id: 'club-14', suit: 'club', rank: 14 }} /></div>
        </div>
        <Candle side="right" />
      </div>
      <form className="panel entry-form" onSubmit={submit}>
        <div className="eyebrow"><span className="index">01</span> &ensp; ВАША МЕСЦА ЗА СТАЛОМ</div>
        <h2>Увайсці ў клуб</h2>
        <p className="muted">Прадстаўцеся іншым гульцам.</p>
        <label htmlFor="player-name">Ваша імя</label>
        <input id="player-name" value={name} placeholder="Напрыклад, Алесь" onChange={event => setName(event.target.value)} maxLength={24} autoComplete="off" required />
        <fieldset>
          <legend>Абярыце аватар</legend>
          <div className="avatar-grid" role="group" aria-label="Аватары">
            {avatars.map((label, index) => <button key={label} type="button" className="avatar-choice" aria-label={label} aria-pressed={index === avatar} onClick={() => setAvatar(index)}><Avatar index={index} size={56} /></button>)}
          </div>
          <span className="avatar-label">{avatars[avatar]}</span>
        </fieldset>
        <button className="primary entry-submit" disabled={busy || !name.trim()}>Да гульнявых пакояў <span aria-hidden="true">→</span></button>
      </form>
    </section>
    <section className="rules" aria-labelledby="rules-title">
      <div><span className="eyebrow">ПАМЯТКА</span><h2 id="rules-title">Як гуляць</h2></div>
      <div><b>01 / За сталом</b><p>Ад 2 да 6 гульцоў, хоць бы адзін чалавек. У калодзе 36 карт, кожнаму па 6. Казыр б’е іншую масць.</p></div>
      <div><b>02 / Атака і абарона</b><p>Накрывайце старэйшай картай той жа масці або казыром. Падкідвайце па гадзіннікавай стрэлцы паводле рангу на стале, нават калі абаронца бярэ. Без пераводаў.</p></div>
      <div><b>03 / Мэта гульні</b><p>Пазбаўцеся ўсіх карт пасля таго, як скончыцца калода. Апошні з картамі — дурань. Пакой існуе да дзвюх гадзін.</p></div>
    </section>
  </>;
}

function availability(room: RoomSummary) {
  if (room.state === 'playing') return 'Партыя ідзе';
  if (room.state === 'finished') return 'Партыя скончылася';
  if (room.size >= room.capacity) return 'Усе месцы занятыя';
  return 'Адкрыты';
}

export function Club({ me, rooms, busy, signout, join, create }: {
  me: Player; rooms: RoomSummary[]; busy: boolean; signout: () => void; join: (room: string) => void; create: (name: string, capacity: number) => void;
}) {
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState(4);
  function submit(event: FormEvent) { event.preventDefault(); if (name.trim()) create(name, capacity); }
  return <section className="club">
    <div className="section-header"><div><p className="eyebrow">✦ &ensp; ГУЛЬНЯВЫ КЛУБ</p><h1>Гульнявыя пакоі</h1><p className="muted">Далучайцеся да стала або стварыце свой.</p></div>
      <div className="identity"><Avatar index={me.avatar} /><strong>{me.name}</strong><button className="quiet" type="button" disabled={busy} onClick={signout}>Выйсці з клуба</button></div>
    </div>
    <div className="club-grid">
      <section className="panel room-list" aria-label="Спіс пакояў">
        <div className="list-heading"><h2>Усе пакоі</h2><span className="badge">{rooms.length} / 100</span></div>
        {!rooms.length && <div className="no-rooms"><span aria-hidden="true">♧</span><p>Пакуль няма пакояў.</p><p className="muted">Стварыце першы і запрасіце сяброў.</p></div>}
        {rooms.map(room => {
          const open = room.state === 'waiting' && room.size < room.capacity;
          return <article className="listed-room" key={room.id}>
            <div className="room-symbol" aria-hidden="true">♣</div><div><h3>{room.name}</h3><p className="muted">Уладальнік: {room.owner}</p></div>
            <div className="room-availability"><span className={open ? 'available' : 'muted'}>{availability(room)}</span><span>{room.size} / {room.capacity}</span></div>
            <button className="secondary" disabled={!open || busy} onClick={() => join(room.id)}>{open ? 'Далучыцца' : 'Недаступны'}</button>
          </article>;
        })}
      </section>
      <form className="panel new-room" onSubmit={submit}>
        <p className="eyebrow">СВОЙ СТОЛ</p><h2>Новы пакой</h2>
        <label htmlFor="room-name">Назва пакоя</label><input id="room-name" value={name} placeholder="Напрыклад, Вячэрні стол" onChange={event => setName(event.target.value)} maxLength={40} required />
        <label htmlFor="capacity">Максімум гульцоў</label><select id="capacity" value={capacity} onChange={event => setCapacity(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}</select>
        <button className="primary" disabled={busy || !name.trim()}>Стварыць пакой <span aria-hidden="true">＋</span></button>
      </form>
    </div>
  </section>;
}
