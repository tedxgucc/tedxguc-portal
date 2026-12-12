// Woken every minute by pg_cron while emails are waiting. Takes no input and
// returns nothing useful: it only sends what the server already queued.
import { handle, json } from '../_shared/http.ts';
import { wakeQueue } from '../_shared/email-queue.ts';

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  wakeQueue();
  return json({ ok: true });
}));
