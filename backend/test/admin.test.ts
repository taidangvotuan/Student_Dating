import { describe,it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { parseCsv,validateRosterCsv,analyticsCsv } from '../src/modules/admin/admin.csv.js';
import { createAdminRepository } from '../src/modules/admin/admin.repository.js';
import { createModerationRepository } from '../src/modules/admin/admin.moderation.js';
import { expireSuspensions } from '../src/modules/admin/admin.worker.js';
import { AppError } from '../src/shared/errors/AppError.js';
const actor='00000000-0000-4000-8000-000000000001';
const target='00000000-0000-4000-8000-000000000002';
const header='studentNumber,email,fullName,birthDate,faculty,className,cohort';
const row='22520001,22520001@gm.uit.edu.vn,Student Test,2000-01-01,CS,CS01,2022';
describe('Administrative input and exports',()=>{
 it('parses quoted commas, multiline cells, escaped quotes and CRLF',()=>{
  assert.deepEqual(parseCsv('a,b\r\n"A,B","line1\nline2 ""quoted"""\r\n'),[['a','b'],['A,B','line1\nline2 "quoted"']]);
  assert.throws(()=>parseCsv('"not closed'));assert.throws(()=>parseCsv('"closed"garbage'));
 });
 it('validates normalized identities, duplicates and exact CSV headers',()=>{
  assert.equal(validateRosterCsv(header+'\n'+row).errors.length,0);
  assert.equal(validateRosterCsv(header+'\n'+row+'\n'+row).errors.length,1);
  assert.ok(validateRosterCsv(header+'\n'+row.replace('@gm.uit.edu.vn','@example.com')).errors.length);
  assert.ok(validateRosterCsv(header+'\n'+row.replace('22520001,','bad space,')).errors.length);
  assert.ok(validateRosterCsv(header+',extra\n'+row+',x').errors.length);
 });
 it('neutralizes spreadsheet formulas and preserves quotes/unicode',()=>{
  const csv=analyticsCsv([{key:'test',title:'Thử',rows:[{value:' =HYPERLINK("x")',normal:'Sinh viên'}]}]);
  assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"\' =HYPERLINK(""x"")"'));assert.ok(csv.includes('Sinh viên'));
 });
});
describe('Admin transaction guards',()=>{
 it('cannot demote the final usable administrator and writes no audit on failure',async()=>{
  let mutations=0;
  const tx={async $queryRaw(parts:TemplateStringsArray){const sql=parts.join('?');if(sql.includes('count(*)'))return [{count:0}];return [{role:'ADMIN'}];},async $executeRaw(){mutations++;return 1;}};
  const db={async $transaction(run:(tx:unknown)=>Promise<unknown>){return run(tx);}} as unknown as PrismaClient;
  await assert.rejects(createAdminRepository(db).assignRole(actor,target,{role:'USER',reason:'Rotate admin'}),(e:unknown)=>e instanceof AppError&&e.statusCode===409);
  assert.equal(mutations,0);
 });
 it('rejects a stale profile decision and preserves the prior approved revision',async()=>{
  let mutations=0;
  const tx={async $queryRaw(parts:TemplateStringsArray){return parts.join('?').includes('SELECT role::text')?[{role:'MODERATOR'}]:[{student_id:target,assigned_to:actor,status:'PENDING',version:2,bio:'new'}];},async $executeRaw(){mutations++;return 1;}};
  const db={async $transaction(run:(tx:unknown)=>Promise<unknown>){return run(tx);}} as unknown as PrismaClient;
  await assert.rejects(createModerationRepository(db).review(actor,target,{version:1,decision:'APPROVED',reason:'Reviewed'}),(e:unknown)=>e instanceof AppError&&e.statusCode===409);
  assert.equal(mutations,0);
 });
 it('rejecting a new profile revision does not overwrite the approved pointer or public bio',async()=>{
  const mutations:string[]=[];
  const tx={async $queryRaw(parts:TemplateStringsArray){return parts.join('?').includes('SELECT role::text')?[{role:'MODERATOR'}]:[{student_id:target,assigned_to:actor,status:'PENDING',version:2,bio:'bad'}];},async $executeRaw(parts:TemplateStringsArray){mutations.push(parts.join('?'));return 1;}};
  const db={async $transaction(run:(tx:unknown)=>Promise<unknown>){return run(tx);}} as unknown as PrismaClient;
  await createModerationRepository(db).review(actor,target,{version:2,decision:'REJECTED',reason:'Violation'});
  assert.ok(mutations.some(sql=>sql.includes('audit_events')));
  assert.ok(!mutations.some(sql=>sql.includes('approved_revision_id')||sql.includes('public.profiles')));
 });
 it('expiry only logs restored accounts and retains accounts blocked by another sanction',async()=>{
  const mutations:string[]=[];
  const tx={async $queryRaw(){return [{id:target}];},async $executeRaw(parts:TemplateStringsArray){const sql=parts.join('?');mutations.push(sql);return sql.includes('UPDATE public.students')?0:1;}};
  const db={async $transaction(run:(tx:unknown)=>Promise<unknown>){return run(tx);}} as unknown as PrismaClient;
  assert.equal(await expireSuspensions(db),0);
  assert.ok(mutations.some(sql=>sql.includes("a.action='BAN'")&&sql.includes('a.ends_at>now()')));
  assert.ok(!mutations.some(sql=>sql.includes('audit_events')));
 });
});
