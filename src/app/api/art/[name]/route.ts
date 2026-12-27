import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^(avatar-(?:[1-9]|10)|(?:spade|heart|diamond|club)-(?:11|12|13))\.png$/.test(name)) return new Response(null, { status: 404 });
  try {
    const content = await readFile(join(process.cwd(), 'assets', 'generated', name));
    return new Response(new Uint8Array(content), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 });
    throw error;
  }
}
