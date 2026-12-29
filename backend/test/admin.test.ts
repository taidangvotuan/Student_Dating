import { describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma,type PrismaClient } from '@prisma/client';
import { analyticsCsv } from '../src/modules/admin/admin.csv.js';
import { createAdminRepository,maskEmail } from '../src/modules/admin/admin.repository.js';
import { AccountLookupSchema,AccountsQuerySchema } from '../src/modules/admin/admin.schemas.js';
import { createModerationRepository } from '../src/modules/admin/admin.moderation.js';
import { expireSuspensions } from '../src/modules/admin/admin.worker.js';
import { AppError } from '../src/shared/errors/AppError.js';
const actor='00000000-0000-4000-8000-000000000001';
const target='00000000-0000-4000-8000-000000000002';
describe('Administrative input and exports',()=>{
 it('neutralizes spreadsheet formulas and preserves quotes/unicode',()=>{
  const csv=analyticsCsv([{key:'test',title:'Thử',rows:[{value:' =HYPERLINK("x")',normal:'Sinh viên'}]}]);
  assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"\' =HYPERLINK(""x"")"'));assert.ok(csv.includes('Sinh viên'));
 });
 it('writes report days as dd/mm/yyyy and leaves other values alone',()=>{
  const csv=analyticsCsv([{key:'registration',title:'Đăng ký',rows:[{day:'2026-09-05',registered:3,name:'HK1 2026-2027'}]}]);
  assert.ok(csv.includes('"registration","1","day","05/09/2026"'));
  assert.ok(csv.includes('"registration","1","registered","3"'));
  assert.ok(csv.includes('"registration","1","name","HK1 2026-2027"'));
 });
});
describe('Account privacy',()=>{
 it('masks addresses so the account list does not reveal who uses the app',()=>{
  assert.equal(maskEmail('nguyen.van.a@gm.uit.edu.vn'),'n***@gm.uit.edu.vn');
  assert.equal(maskEmail('b@hcmut.edu.vn'),'b***@hcmut.edu.vn');
  assert.equal(maskEmail('broken'),'***');
 });
 const address='student.one@gm.uit.edu.vn';
 const row={id:target,email:address,role:'USER',accountStatus:'HOAT_DONG',deactivatedAt:null,moderationHidden:false};
 function lookupDb({role='ADMIN',found=true}={}){
  const queries:Prisma.Sql[]=[];const writes:Prisma.Sql[]=[];
  const tx={
   async $queryRaw(parts:TemplateStringsArray,...values:unknown[]){const query=Prisma.sql(parts,...values);queries.push(query);return query.sql.includes('SELECT role::text')?[{role}]:query.sql.includes('a.email')&&found?[row]:[];},
   async $executeRaw(parts:TemplateStringsArray,...values:unknown[]){writes.push(Prisma.sql(parts,...values));return 1;},
  };
  const db={async $transaction(run:(tx:unknown)=>Promise<unknown>){return run(tx);}} as unknown as PrismaClient;
  return {db,queries,writes};
 }
 it('lists accounts without names and masks every address',async()=>{
  const queries:string[]=[];
  const db={async $queryRaw(parts:TemplateStringsArray,...values:unknown[]){const {sql}=Prisma.sql(parts,...values);queries.push(sql);return sql.includes('count(*)')?[{total:1}]:[row];}} as unknown as PrismaClient;
  const listed=await createAdminRepository(db).accounts({limit:50,offset:0});
  assert.equal(listed.items[0].email,'s***@gm.uit.edu.vn');
  assert.equal('fullName' in listed.items[0],false);
  assert.ok(queries[0].includes('a.email')&&!queries[0].includes('full_name'));
 });
 it('refuses an address in the list URL and a lookup by anything but one whole address or ID',()=>{
  assert.equal(AccountsQuerySchema.safeParse({limit:'50',email:address}).success,false);
  assert.deepEqual(AccountLookupSchema.parse({email:' Student.One@gm.uit.edu.vn '}),{email:address});
  assert.deepEqual(AccountLookupSchema.parse({id:target}),{id:target});
  for(const body of [undefined,{},{email:'student.one'},{email:'s***'},{id:'000000'},{email:address,id:target}])
   assert.equal(AccountLookupSchema.safeParse(body).success,false,JSON.stringify(body));
 });
 it('shows the address an admin typed and audits the lookup without storing it',async()=>{
  const {db,writes}=lookupDb();
  const result=await createAdminRepository(db).lookupAccount(actor,{email:address});
  assert.equal(result.items[0]?.email,address);
  assert.equal(writes.length,1);assert.ok(writes[0].sql.includes('audit_events'));
  assert.deepEqual(writes[0].values,[actor,target,'ACCOUNT_LOOKUP','{"by":"email"}']);
 });
 it('keeps the address masked when looking up an account ID',async()=>{
  const {db,queries,writes}=lookupDb();
  const result=await createAdminRepository(db).lookupAccount(actor,{id:target});
  assert.equal(result.items[0]?.email,'s***@gm.uit.edu.vn');
  assert.deepEqual(queries.at(-1)?.values,[target]);
  assert.deepEqual(writes[0].values,[actor,target,'ACCOUNT_LOOKUP','{"by":"id"}']);
 });
 it('audits a lookup that matches nobody',async()=>{
  const {db,writes}=lookupDb({found:false});
  assert.deepEqual(await createAdminRepository(db).lookupAccount(actor,{email:address}),{items:[],total:0});
  assert.deepEqual(writes[0].values,[actor,null,'ACCOUNT_LOOKUP','{"by":"email"}']);
 });
 it('refuses a lookup once the actor is no longer an administrator',async()=>{
  const {db,queries,writes}=lookupDb({role:'MODERATOR'});
  await assert.rejects(createAdminRepository(db).lookupAccount(actor,{id:target}),(e:unknown)=>e instanceof AppError&&e.statusCode===403);
  assert.ok(!queries.some(query=>query.sql.includes('a.email')));assert.equal(writes.length,0);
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
