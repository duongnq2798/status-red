import { voiceConfig } from '@/lib/server/config';
import { json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  const config = voiceConfig();
  return json({ configured: config !== null, open: config?.open });
}
