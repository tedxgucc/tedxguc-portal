import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, rejects } from './harness.mjs';

let db, chairman, talksCurator, coachingExec, coachingAssoc, mediaExec, call;
const answers = { idea: 'Cities that listen', why: 'To share it', tedx: 'Independent local TED events' };
const apply = (email, over = {}) => db.as('service', ({ one }) => one(
  `select apply_to_speak($1,'Mona Adel',$2,'0100','GUC','Cities that listen',$3,$4) as r`,
  [over.call ?? call.id, email, over.answers ?? answers, over.video ?? 'https://drive.google.com/file/d/abc/view']));

before(async () => {
  db = await createDb();
  chairman = await db.member('chairman');
  talksCurator = await db.member('curator', 'talks');
  coachingExec = await db.member('executive', 'coaching');
  coachingAssoc = await db.member('associate', 'coaching');
  mediaExec = await db.member('executive', 'media_design');
  call = await db.one(`insert into speaker_calls (title, opens_at, closes_at, is_public, questions) values ('Spring call', now() - interval '1 day', now() + interval '7 days', true, '[{"id":"q1","label":"Your city?","required":false}]') returning id`);
});

test('only the Chairman, the Talks Curator and Talks Executives see the Talks workspace', async () => {
  await db.as(talksCurator, ({ q }) => q(`insert into talk_contacts (name) values ('Coach Sara')`));
  await db.as(coachingExec, ({ q }) => q(`insert into talk_events (name) values ('TEDxCairo')`));
  for (const who of [chairman, talksCurator, coachingExec]) {
    const n = await db.as(who, ({ one }) => one(`select (select count(*) from talk_contacts) + (select count(*) from talk_events) as n`));
    assert.equal(Number(n.n), 2);
  }
  for (const who of [coachingAssoc, mediaExec]) {
    const n = await db.as(who, ({ one }) => one(`select (select count(*) from talk_contacts) + (select count(*) from talk_events) as n`));
    assert.equal(Number(n.n), 0);
  }
  await rejects(db.as(mediaExec, ({ q }) => q(`insert into talk_contacts (name) values ('x')`)), /row-level security/);
});

test('a public application lands in the speaker database once per email, with the standard answers and a Drive video', async () => {
  const r = await apply('mona@example.com');
  assert.ok(r.r.id);
  const row = await db.one(`select source, status, answers->>'why' as why, video_url from talk_speakers where id = $1`, [r.r.id]);
  assert.deepEqual([row.source, row.status, row.why], ['applied', 'new', 'To share it']);
  await rejects(apply('mona@example.com'), /already_applied_to_speak/);
  await rejects(apply('b@example.com', { video: 'https://youtube.com/x' }), /invalid_video_link/);
  await rejects(apply('c@example.com', { answers: { idea: 'x', why: '', tedx: 'y' } }), /missing_answers/);
  const closed = await db.one(`insert into speaker_calls (title, opens_at, closes_at, is_public) values ('Hidden', now() - interval '1 day', now() + interval '1 day', false) returning id`);
  await rejects(apply('d@example.com', { call: closed.id }), /call_not_open/);
  await rejects(db.as('anon', ({ q }) => q(`select apply_to_speak($1,'x','x@x.co','','','t','{}'::jsonb,'')`, [call.id])), /permission denied/);
  const notes = await db.one(`select count(*)::int n from notifications where type = 'speaker_applied'`);
  assert.ok(notes.n >= 3);
});

test('guests see public calls but no speakers; publishing creates a public speaker card', async () => {
  const calls = await db.as('anon', ({ q }) => q(`select title from speaker_calls`));
  assert.deepEqual(calls.map((c) => c.title), ['Spring call']);
  await rejects(db.as('anon', ({ q }) => q(`select * from talk_speakers`)), /permission denied/);
  const ev = await db.one(`insert into events (title, type, starts_at, status) values ('Main', 'other', now() + interval '20 days', 'draft') returning id`);
  const sp = await db.one(`select id from talk_speakers limit 1`);
  const sid = await db.as(talksCurator, ({ one }) => one(`select publish_talk_speaker($1, $2) as id`, [sp.id, ev.id]));
  const pub = await db.one(`select name, talk_title, is_public from speakers where id = $1`, [sid.id]);
  assert.deepEqual([pub.name, pub.talk_title, pub.is_public], ['Mona Adel', 'Cities that listen', true]);
  await rejects(db.as(mediaExec, ({ q }) => q(`select publish_talk_speaker($1, $2)`, [sp.id, ev.id])), /not_allowed/);
});
