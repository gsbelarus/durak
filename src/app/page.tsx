import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { playerCookie } from '@/game/types';
import { Durak } from './_game/Durak';

export const metadata: Metadata = {
  title: 'Дурань — картачны клуб',
  description: 'Беларуская картачная гульня для двух–шасці гульцоў.',
};

export default async function Home() {
  return <Durak returning={(await cookies()).has(playerCookie)} />;
}
