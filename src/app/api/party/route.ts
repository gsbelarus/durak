import { NextResponse, type NextRequest } from 'next/server';
import { action, dispatch, ruleMessage, snapshot } from '@/server/durak-rooms';
import { playerCookie as cookieName } from '@/game/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export function GET(request: NextRequest) {
  return NextResponse.json({ state: snapshot(request.cookies.get(cookieName)?.value) }, { headers });
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value;
  if (request.headers.get('sec-fetch-site') === 'cross-site' || request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return NextResponse.json({ error: 'Гэты запыт нельга прыняць.' }, { status: 415, headers });
  }
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Праверце ўведзеныя даныя.', state: snapshot(token) }, { status: 400, headers });
  }
  try {
    const next = dispatch(token, parsed.data);
    const response = NextResponse.json({ state: snapshot(next) }, { headers });
    if (next !== token) {
      const secure = request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';
      response.cookies.set(cookieName, next ?? '', { path: '/', httpOnly: true, sameSite: 'strict', secure, ...(next ? {} : { maxAge: 0 }) });
    }
    return response;
  } catch (error) {
    const message = ruleMessage(error);
    if (!message) throw error;
    return NextResponse.json({ error: message, state: snapshot(token) }, { status: 409, headers });
  }
}
