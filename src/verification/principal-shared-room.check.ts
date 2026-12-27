import { join } from 'node:path';
import type { BrowserContext } from 'playwright-core';
import { api, check, enter, recordUnexpected, report, uiAction, type Inputs } from './party-check';

export async function verify({ origin, page, context, evidenceDirectory }: Inputs) {
  const result = report(['/', '/api/party']);
  const a = result.assertions;
  const extras: BrowserContext[] = [];
  try {
    const browser = context.browser();
    if (!browser) throw new Error('Няма доступу да асобнага браўзернага кантэксту.');
    const guestContext = await browser.newContext();
    const spectatorContext = await browser.newContext();
    extras.push(guestContext, spectatorContext);
    const guest = await guestContext.newPage();
    const spectator = await spectatorContext.newPage();
    check(a, 'Уладальнік уваходзіць па імені', await enter(page, origin, 'Алена') === 200);
    check(a, 'Занятае імя адхіляецца', await enter(guest, origin, 'алена') === 409);
    await guest.getByRole('alert').getByText('Гэтае імя ўжо занятае.', { exact: false }).waitFor({ timeout: 5000 });
    await guest.getByRole('button', { name: 'Закрыць паведамленне' }).click();
    await guest.getByLabel('Ваша імя').fill('Якуб');
    await guest.getByRole('button', { name: 'Сіні Шторм', exact: true }).click();
    check(a, 'Госць уваходзіць з іншым іменем і аватарам', await uiAction(guest, 'register', () => guest.getByRole('button', { name: 'Да гульнявых пакояў' }).click()) === 200);
    await page.getByLabel('Назва пакоя').fill('Вячэрні стол');
    await page.getByLabel('Максімум гульцоў').selectOption('2');
    check(a, 'Ствараецца пакой на двух гульцоў', await uiAction(page, 'create', () => page.getByRole('button', { name: 'Стварыць пакой' }).click()) === 200);
    const candidate = await api(spectatorContext.request, origin, { kind: 'register', name: 'Павал', avatar: 1 });
    if (!candidate.state?.me) throw new Error('Не ўдалося падрыхтаваць назіральніка.');
    const repeated = await api(spectatorContext.request, origin, { kind: 'create', name: 'вячэрні стол', capacity: 2 });
    check(a, 'Занятая назва пакоя адхіляецца', repeated.httpStatus === 409 && repeated.error?.includes('ужо існуе'), repeated);
    const listed = guest.locator('article').filter({ hasText: 'Вячэрні стол' });
    check(a, 'Іншы браўзер знаходзіць пакой і далучаецца', await uiAction(guest, 'join', () => listed.getByRole('button', { name: 'Далучыцца' }).click()) === 200);
    const roomId = repeated.state?.rooms.find(room => room.name === 'Вячэрні стол')?.id;
    if (!roomId) throw new Error('Няма ідэнтыфікатара пакоя.');
    const full = await api(spectatorContext.request, origin, { kind: 'join', roomId });
    check(a, 'Запоўнены пакой не прымае наведвальніка', full.httpStatus === 409 && full.error?.includes('вольных месцаў'), full);
    await guest.getByLabel('Ваша рэпліка').fill('Добры вечар!');
    await uiAction(guest, 'speak', () => guest.getByRole('button', { name: 'Сказаць' }).click());
    const oldSpeech = page.getByText('Добры вечар!', { exact: true });
    await oldSpeech.waitFor({ timeout: 5000 });
    await guest.getByLabel('Ваша рэпліка').fill('Пачынаем?');
    await uiAction(guest, 'speak', () => guest.getByRole('button', { name: 'Сказаць' }).click());
    const newSpeech = page.getByText('Пачынаем?', { exact: true });
    await newSpeech.waitFor({ timeout: 5000 });
    check(a, 'Новая рэпліка адразу замяняе папярэднюю ў іншым браўзеры', await oldSpeech.count() === 0);
    await newSpeech.waitFor({ state: 'hidden', timeout: 10500 });
    check(a, 'Рэпліка знікае праз час', !await newSpeech.isVisible());
    const denied = await api(guestContext.request, origin, { kind: 'start', roomId });
    check(a, 'Госць не можа пачаць партыю', denied.httpStatus === 409, denied);
    check(a, 'Уладальнік пачынае партыю', await uiAction(page, 'start', () => page.getByRole('button', { name: 'Пачаць партыю' }).click()) === 200);
    const hand = guest.getByTestId('own-hand').getByRole('button');
    await hand.nth(5).waitFor({ timeout: 5500 });
    const cards = await hand.evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
    await guest.reload({ waitUntil: 'domcontentloaded', timeout: 10000 });
    await hand.nth(5).waitFor({ timeout: 6000 });
    check(a, 'Пасля абнаўлення старонкі ў тым жа пакоі тая самая рука з шасці карт', cards.length === 6 && JSON.stringify(cards) === JSON.stringify(await hand.evaluateAll(items => items.map(item => item.getAttribute('aria-label')))));
    const left = await api(guestContext.request, origin, { kind: 'leave', roomId });
    const late = await api(spectatorContext.request, origin, { kind: 'join', roomId });
    check(a, 'Нельга выйсці да заканчэння партыі', left.httpStatus === 409, left);
    check(a, 'Нельга далучыцца да распачатай партыі', late.httpStatus === 409 && late.state?.room === null && late.state.rooms.some(room => room.id === roomId && room.state === 'playing'), late);
    await page.screenshot({ path: join(evidenceDirectory, 'shared-table.png') });
    result.artifacts.push('shared-table.png');
    await page.getByRole('button', { name: 'Закрыць пакой', exact: true }).click();
    check(a, 'Уладальнік закрывае пакой пасярод партыі', await uiAction(page, 'delete', () => page.getByRole('button', { name: 'Так, закрыць пакой' }).click()) === 200);
    await guest.getByRole('heading', { name: 'Гульнявыя пакоі' }).waitFor({ timeout: 6000 });
    check(a, 'Госць вяртаецца да спісу без закрытага пакоя', await guest.locator('article').filter({ hasText: 'Вячэрні стол' }).count() === 0);
  } catch (error) {
    recordUnexpected(a, error);
  } finally {
    await Promise.all(extras.map(extra => extra.close().catch(() => {})));
  }
  return result;
}
