import Image from 'next/image';
import { avatars, cardName, ranks, symbols, type Card } from '@/game/types';

export function Avatar({ index, size = 48 }: { index: number; size?: number }) {
  return <Image className="avatar" src={`/api/art/avatar-${index + 1}.png`} width={size} height={size} alt="" title={avatars[index]} />;
}

export function CardFace({ card }: { card: Card }) {
  const red = card.suit === 'heart' || card.suit === 'diamond';
  const court = card.rank >= 11 && card.rank <= 13;
  const pip = symbols[card.suit];
  return <span className={`card-face ${red ? 'red' : ''}`} role="img" aria-label={cardName(card)}>
    {court ? <Image className="court" src={`/api/art/${card.id}.png`} width={96} height={144} alt="" /> : <span className={`pip ${card.rank === 14 ? 'ace-pip' : ''}`} aria-hidden="true">{pip}</span>}
    <span className="corner" aria-hidden="true">{ranks[card.rank]}<span>{pip}</span></span>
    <span className="corner reverse" aria-hidden="true">{ranks[card.rank]}<span>{pip}</span></span>
  </span>;
}

export function CardBack() { return <span className="card-back" aria-hidden="true"><span>✧</span></span>; }

export function Candle({ side }: { side: 'left' | 'right' }) {
  return <div className={`candle candle-${side}`} aria-hidden="true"><i className="flame" /><i className="wax" /><i className="holder" /></div>;
}
