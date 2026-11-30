import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, rejects } from './harness.mjs';

let db, chairman, opsCurator, partExec, assocA, assocB, mediaExec, talksCurator;
const count = (who) => db.as(who, ({ one }) => one(`select count(*)::int n from partner_leads`)).then((r) => r.n);

before(async () => {
  db = await createDb();
  chairman = await db.member('chairman');
  opsCurator = await db.member('curator', 'operations');
  talksCurator = await db.member('curator', 'talks');
  partExec = await db.member('executive', 'partnerships');
  assocA = await db.member('associate', 'partnerships');
  assocB = await db.member('associate', 'partnerships');
  mediaExec = await db.member('executive', 'media_design');
});

test('associates add companies and see only their own; leads see everything', async () => {
  await db.as(assocA, ({ q }) => q(`insert into partner_leads (company) values ('Vodafone')`));
  await db.as(assocB, ({ q }) => q(`insert into partner_leads (company) values ('Pepsi')`));
  await db.as(partExec, ({ q }) => q(`insert into partner_leads (company) values ('CIB')`));
  assert.equal(await count(assocA), 1);
  assert.equal(await count(assocB), 1);
  for (const who of [chairman, opsCurator, partExec]) assert.equal(await count(who), 3);
  for (const who of [mediaExec, talksCurator]) assert.equal(await count(who), 0);
  await rejects(db.as(mediaExec, ({ q }) => q(`insert into partner_leads (company) values ('x')`)), /row-level security/);
});

test('associates cannot add on someone else’s behalf, edit others, or delete', async () => {
  await rejects(db.as(assocA, ({ q }) => q(`insert into partner_leads (company, created_by) values ('x', $1)`, [assocB])), /row-level security/);
  const r = await db.as(assocA, ({ q }) => q(`update partner_leads set notes = 'hi' where company = 'Pepsi' returning id`));
  assert.equal(r.length, 0);
  const d = await db.as(assocA, ({ q }) => q(`delete from partner_leads where company = 'Vodafone' returning id`));
  assert.equal(d.length, 0);
  const e = await db.as(assocA, ({ q }) => q(`update partner_leads set notes = 'called' where company = 'Vodafone' returning id`));
  assert.equal(e.length, 1);
  const x = await db.as(partExec, ({ q }) => q(`delete from partner_leads where company = 'Pepsi' returning id`));
  assert.equal(x.length, 1);
  await rejects(db.as('anon', ({ q }) => q(`select * from partner_leads`)), /permission denied/);
});
