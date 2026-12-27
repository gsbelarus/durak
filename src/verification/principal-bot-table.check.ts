import { join } from 'node:path';
import { api, check, enter, recordUnexpected, report, uiAction, type Inputs } from './party-check';

export async function verify({ origin, page, context, evidenceDirectory }: Inputs) {
  const result = report(['/', '/api/party', '/api/art/club-13.png']);
  const a = result.assertions;
  page.setDefaultTimeout(6000);
  async function capture(name: string) {
    const jpg = name.replace(/\.png$/, '.jpg');
    await page.screenshot({ path: join(evidenceDirectory, jpg), type: 'jpeg', quality: 84 });
    result.artifacts.push(jpg);
  }
  try {
    await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 12000 });
    await page.waitForFunction(() => {
      const portraits = Array.from(document.querySelectorAll<HTMLImageElement>('.avatar-grid img'));
      const courts = Array.from(document.querySelectorAll<HTMLImageElement>('.hero-cards img'));
      return portraits.length === 10 && courts.length === 2 && [...portraits, ...courts].every(image => image.complete && image.naturalWidth > 0);
    }, undefined, { timeout: 13000 });
    check(a, 'На ўваходзе загрузіліся ўсе 10 аватараў і выявы фігурных карт', true);
    await capture('club-entry.png');
    const missing = [];
    let lastArtRequest = '';
    for (const suit of ['spade', 'heart', 'diamond', 'club']) for (const rank of [11, 12, 13]) {
      const path = `/api/art/${suit}-${rank}.png`;
      const id = `art-${suit}-${rank}`;
      const response = await context.request.head(new URL(path, origin).href, { headers: { 'x-naytron-verification-request': id }, timeout: 5000 });
      if (response.status() !== 200 || response.headers()['content-type'] !== 'image/png') {
        if (!missing.length) lastArtRequest = id;
        missing.push({ path, status: response.status() });
      }
    }
    const artPath = missing[0]?.path ?? '/api/art/club-13.png';
    a.push({ title: 'Даступныя ўсе 12 ілюстрацый валетаў, дам і каралёў', status: missing.length ? 'failed' : 'passed', category: 'application', path: artPath, request: lastArtRequest || 'art-club-13', httpStatus: missing[0]?.status ?? 200 });
    if (missing.length) throw new Error('Не ўсе выявы карт загрузіліся.');
    check(a, 'Гулец уваходзіць у клуб', await enter(page, origin, 'Наста') === 200);
    await page.getByLabel('Назва пакоя').fill('Свечкі і боты');
    await page.getByLabel('Максімум гульцоў').selectOption('3');
    await uiAction(page, 'create', () => page.getByRole('button', { name: 'Стварыць пакой' }).click());
    const add = page.getByRole('button', { name: 'Дадаць бота', exact: false });
    await uiAction(page, 'add-bot', () => add.click());
    await uiAction(page, 'add-bot', () => add.click());
    const remove = page.getByRole('button', { name: /^Прыбраць бота/ });
    await remove.nth(1).waitFor();
    await uiAction(page, 'remove-bot', () => remove.last().click());
    const waiting = await api(context.request, origin);
    const seats = waiting.state?.room?.seats ?? [];
    check(a, 'Уладальнік дадае і прыбірае бота; за сталом застаецца адзін бот з рэплікай', seats.length === 2 && seats.filter(seat => seat.bot && seat.speech).length === 1, waiting);
    await uiAction(page, 'start', () => page.getByRole('button', { name: 'Пачаць партыю' }).click());
    const initial = await api(context.request, origin);
    const game = initial.state?.room?.game;
    if (!game) throw new Error('Партыя не пачалася.');
    if (game.turn === 'lead' && game.actor === initial.state?.me?.id) {
      await uiAction(page, 'move', () => page.getByTestId('own-hand').getByRole('button').first().click());
      await page.getByRole('button', { name: 'Прапусціць', exact: true }).waitFor();
    } else {
      await page.getByRole('button', { name: 'Забраць карты', exact: true }).waitFor();
    }
    const reply = await api(context.request, origin);
    check(a, 'Бот зрабіў ход, пасля якога чалавек можа дзейнічаць', reply.state?.room?.game?.actor === reply.state?.me?.id && (reply.state?.room?.game?.table.length ?? 0) > 0 && (reply.state?.room?.game?.moves.pass || reply.state?.room?.game?.moves.take), reply);
    const inView = await page.evaluate(() => ['.board', '.hand', '.move-actions'].every(selector => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect && rect.top >= 0 && rect.bottom <= window.innerHeight && rect.width > 0 && rect.height > 0;
    }));
    check(a, 'На камп’ютары стол, рука і кнопка ходу адначасова ў акне', inView);
    await capture('bot-table-desktop.png');
    for (const viewport of [{ width: 768, height: 1024, name: 'tablet' }, { width: 390, height: 844, name: 'phone' }]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      const board = page.locator('.board');
      await board.waitFor();
      const control = page.locator('.move-actions button').first();
      await control.scrollIntoViewIfNeeded();
      check(a, `Стол і кнопка ходу без гарызантальнай пракруткі: ${viewport.name === 'phone' ? 'тэлефон' : 'планшэт'}`, fits && await control.isEnabled());
      await page.evaluate(() => window.scrollTo(0, 0));
      await capture(`bot-table-${viewport.name}.png`);
    }
  } catch (error) {
    recordUnexpected(a, error);
  }
  return result;
}
