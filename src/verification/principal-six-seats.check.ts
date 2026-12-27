import { request, type APIRequestContext } from 'playwright-core';
import type { GameView, Move } from '../game/types';
import { api, check, recordUnexpected, report, type Exchange, type Inputs } from './party-check';

export async function verify({ origin }: Inputs) {
  const result = report(['/api/party']);
  const a = result.assertions;
  const clients: APIRequestContext[] = [];
  const byId = new Map<string, APIRequestContext>();
  try {
    for (let index = 0; index < 6; index++) {
      const client = await request.newContext();
      clients.push(client);
      const reply = await api(client, origin, { kind: 'register', name: `Гулец ${index + 1}`, avatar: index });
      if (reply.httpStatus !== 200 || !reply.state?.me) throw new Error(`Не ўдалося падрыхтаваць гульца ${index + 1}.`);
      byId.set(reply.state.me.id, client);
    }
    const owner = clients[0];
    const created = await api(owner, origin, { kind: 'create', name: 'Стол на шасцярых', capacity: 6 });
    const roomId = created.state?.room?.id;
    if (!roomId) throw new Error('Не ўдалося падрыхтаваць стол.');
    for (const client of clients.slice(1)) {
      const joined = await api(client, origin, { kind: 'join', roomId });
      if (joined.httpStatus !== 200) throw new Error('Не ўдалося запоўніць стол.');
    }
    const started = await api(owner, origin, { kind: 'start', roomId });
    const opening = started.state?.room?.game;
    check(a, 'На шасцярых пасля раздачы калода пустая, казыр паказаны', opening && opening.stock === 0 && opening.trumpCard === null && Boolean(opening.trump), started);
    const views = await Promise.all(Array.from(byId, async ([id, client]) => [id, await api(client, origin)] as const));
    const allCards = views.flatMap(([, reply]) => reply.state?.room?.game?.hand.map(card => card.id) ?? []);
    const seats = started.state!.room!.seats;
    check(a, 'Шэсць розных карт на гульца, 36 унікальных карт; адкрытая толькі свая рука', allCards.length === 36 && new Set(allCards).size === 36 && views.every(([, reply]) => reply.state?.room?.game?.hand.length === 6 && reply.state.room.seats.every(seat => seat.count === 6 && !('hand' in seat))), started);

    async function action(id: string, version: number, move: Move) { return api(byId.get(id)!, origin, { kind: 'move', roomId: roomId!, version, move }); }
    function game(reply: Exchange): GameView {
      const view = reply.state?.room?.game;
      if (!view || reply.httpStatus !== 200) {
        check(a, 'Дазволеная гульнявая каманда прынятая', false, reply);
        throw new Error('Партыя не вярнула стан.');
      }
      return view;
    }
    const wrong = views.find(([id]) => id === opening.defender)!;
    const wrongMove = await action(wrong[0], opening.version, { kind: 'play', cardId: wrong[1].state!.room!.game!.hand[0].id });
    check(a, 'Ход па-за чаргой адхіляецца без змены стану', wrongMove.httpStatus === 409 && wrongMove.state?.room?.game?.version === opening.version, wrongMove);

    let current = opening;
    let pursued = false;
    for (let attempt = 0; attempt < 5 && !pursued && current.turn === 'lead'; attempt++) {
      const hands = attempt === 0 ? views : await Promise.all(Array.from(byId, async ([id, client]) => [id, await api(client, origin)] as const));
      const attacker = hands.find(([id]) => id === current.attacker)![1].state!.room!.game!;
      const otherRanks = new Set(hands.filter(([id]) => id !== current.attacker && id !== current.defender).flatMap(([, reply]) => reply.state!.room!.game!.hand.map(card => card.rank)));
      const card = attacker.hand.find(card => otherRanks.has(card.rank)) ?? attacker.hand[0];
      current = game(await action(current.actor, current.version, { kind: 'play', cardId: card.id }));
      const taking = await action(current.actor, current.version, { kind: 'take' });
      const next = game(taking);
      const clockwise = seats[(seats.findIndex(seat => seat.id === current.defender) + 1) % seats.length].id;
      if (attempt === 0) check(a, 'Першым падкідвае наступны па гадзіннікавай стрэлцы пасля абаронцы', next.turn === 'throw' && next.taking && next.actor === clockwise, taking);
      current = next;
      while (current.turn === 'throw') {
        const own = game(await api(byId.get(current.actor)!, origin));
        const match = !pursued && own.moves.cards[0];
        const moved = await action(own.actor, own.version, match ? { kind: 'play', cardId: match } : { kind: 'pass' });
        current = game(moved);
        if (match) {
          check(a, 'Карта таго ж рангу падкінута ўдагонку пасля рашэння забраць', current.table.some(pair => pair.attack.id === match && pair.attack.rank === card.rank) && current.taking, moved);
          pursued = true;
        }
      }
    }
    if (!pursued) throw new Error('Выпадковыя рукі не далі выпадку падкінуць удагонку.');

    let last: Exchange | undefined;
    for (let step = 0; step < 300 && current.turn !== 'finished'; step++) {
      const view = game(await api(byId.get(current.actor)!, origin));
      const card = view.moves.cards[0];
      const move: Move = view.moves.pass ? { kind: 'pass' } : card ? { kind: 'play', cardId: card } : { kind: 'take' };
      last = await action(view.actor, view.version, move);
      current = game(last);
    }
    if (current.turn !== 'finished') throw new Error('Прайшлі 300 хадоў без завяршэння; сцэнар абмежаваны.');
    check(a, 'Партыя завяршаецца з вынікам і бачным скідам', last?.state?.room?.state === 'finished' && current.discard.length > 0, last);
    const replay = await api(owner, origin, { kind: 'start', roomId });
    check(a, 'У тым жа пакоі запускаецца новая партыя са свежай раздачай', replay.httpStatus === 200 && replay.state?.room?.id === roomId && replay.state.room.game?.hand.length === 6 && replay.state.room.game.discard.length === 0, replay);
  } catch (error) {
    recordUnexpected(a, error);
  } finally {
    await Promise.all(clients.map(client => client.dispose().catch(() => {})));
  }
  return result;
}
