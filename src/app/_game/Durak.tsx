'use client';

import { useEffect, useRef, useState } from 'react';
import type { ClientCommand, Snapshot } from '@/game/types';
import { Club, Entry } from './Club';
import { Room } from './Room';

type Reply = { state?: Snapshot; error?: string };
const networkError = 'Няма сувязі са сталом. Паспрабуйце яшчэ раз.';

const anonymous: Snapshot = { now: 0, me: null, room: null, rooms: [], notice: null };

export function Durak({ returning }: { returning: boolean }) {
  const [state, setState] = useState<Snapshot | undefined>(returning ? undefined : anonymous);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dismissed, setDismissed] = useState('');
  const operation = useRef({ writing: false, version: 0 });

  useEffect(() => {
    const controller = new AbortController();
    let reading = false;
    async function read() {
      if (reading || operation.current.writing) return;
      reading = true;
      const { version } = operation.current;
      try {
        const response = await fetch('/api/party', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]), cache: 'no-store' });
        const reply: Reply = await response.json();
        if (!response.ok || !reply.state) throw new Error();
        if (!controller.signal.aborted && version === operation.current.version) {
          const received = reply.state;
          setState(received);
          setError(message => message === networkError ? '' : message);
        }
      } catch {
        if (!controller.signal.aborted && version === operation.current.version) setError(message => message || networkError);
      } finally {
        reading = false;
      }
    }
    void read();
    const timer = window.setInterval(read, 900);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  useEffect(() => { if (!state?.notice) setDismissed(''); }, [state?.notice]);

  async function send(command: ClientCommand) {
    if (operation.current.writing) return false;
    operation.current.writing = true;
    operation.current.version++;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/party', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(8000) });
      const reply: Reply = await response.json();
      if (reply.state) setState(reply.state);
      if (!response.ok || !reply.state) { setError(reply.error || networkError); return false; }
      return true;
    } catch {
      setError(networkError);
      return false;
    } finally {
      operation.current.writing = false;
      setBusy(false);
    }
  }

  const notice = error || (state?.notice && state.notice !== dismissed ? state.notice : '');
  return <>
    <header className="masthead"><div className="masthead-inner">
      <div className="brand"><span aria-hidden="true">♦</span> Дурань <small>КАРТАЧНЫ КЛУБ</small></div>
      <div className="masthead-stamp"><span aria-hidden="true">♠ ♥ ♦ ♣</span> &ensp; 36 КАРТ</div>
    </div></header>
    <main className={state?.room?.game ? 'main play-main' : 'main'}>
      {!state ? <p className="loading" role="status">Рыхтуем стол…</p> : !state.me ? <Entry busy={busy} enter={(name, avatar) => void send({ kind: 'register', name, avatar })} /> :
        state.room ? <Room key={state.room.id} room={state.room} me={state.me} busy={busy} now={state.now} send={command => send({ ...command, roomId: state.room!.id })} /> :
        <Club me={state.me} rooms={state.rooms} busy={busy} signout={() => void send({ kind: 'signout' })} create={(name, capacity) => void send({ kind: 'create', name, capacity })} join={roomId => void send({ kind: 'join', roomId })} />}
    </main>
    {notice && <aside className="system-balloon" role={error ? 'alert' : 'status'}><span aria-hidden="true">✦</span><p>{notice}</p>
      <button type="button" className="quiet" aria-label="Закрыць паведамленне" onClick={() => { if (error) setError(''); else setDismissed(notice); }}>×</button></aside>}
  </>;
}
