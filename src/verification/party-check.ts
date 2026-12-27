import type { APIRequestContext, BrowserContext, Page } from 'playwright-core';
import type { ClientCommand, Snapshot } from '../game/types';

export type Inputs = { origin: string; evidenceDirectory: string; page: Page; context: BrowserContext };
export type Assertion = { title: string; status: 'passed' | 'failed' | 'unavailable'; category: 'application' | 'driver' | 'environment'; path?: string; httpStatus?: number; request?: string; detail?: string };
export function report(visitedPaths: string[]) {
  return { authentication: 'not-required' as const, visitedPaths, assertions: [] as Assertion[], artifacts: [] as string[] };
}
let serial = 0;
export async function api(client: APIRequestContext, origin: string, command?: ClientCommand) {
  const request = `party-${++serial}`;
  const path = '/api/party';
  const response = await client.fetch(new URL(path, origin).href, { method: command ? 'POST' : 'GET', data: command, timeout: 5000, headers: { 'x-naytron-verification-request': request } });
  const httpStatus = response.status();
  const data: { state?: Snapshot; error?: string } = await response.json().catch(() => ({}));
  return { ...data, path, request, httpStatus };
}
export type Exchange = Awaited<ReturnType<typeof api>>;
export function check(assertions: Assertion[], title: string, condition: unknown, exchange?: Exchange): asserts condition {
  const evidence = exchange && { path: exchange.path, httpStatus: exchange.httpStatus, request: exchange.request, detail: exchange.error };
  assertions.push({ title, status: condition ? 'passed' : 'failed', category: 'application', ...evidence });
  if (!condition) throw new Error(title);
}
export function recordUnexpected(assertions: Assertion[], error: unknown) {
  if (assertions.at(-1)?.status === 'failed') return;
  assertions.push({ title: 'Праверка перарвалася', status: 'unavailable', category: 'driver', detail: String(error).slice(0, 1800) });
}
export async function uiAction(page: Page, kind: string, perform: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === '/api/party' && r.request().method() === 'POST' && r.request().postDataJSON()?.kind === kind, { timeout: 6500 }),
    perform(),
  ]);
  return response.status();
}
export async function enter(page: Page, origin: string, name: string) {
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 12000 });
  await page.getByLabel('Ваша імя').fill(name, { timeout: 6000 });
  return uiAction(page, 'register', () => page.getByRole('button', { name: 'Да гульнявых пакояў' }).click({ timeout: 6000 }));
}
