'use strict';
// Reference-only child instrumentation; does not change product source or database.
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const sqlite=require('node:sqlite');
const {syncBuiltinESMExports}=require('node:module');
const expected=process.env.PAKSHO_VERIFIED_DB_PATH;
const digest=process.env.PAKSHO_VERIFIED_DB_SHA256;
const challenge=process.env.PAKSHO_VERIFIED_DB_CHALLENGE;
if(!process.send||!expected||!(/^[a-f0-9]{64}$/.test(digest??''))||!(/^[a-f0-9]{64}$/.test(challenge??''))) throw Error('DB proof requires supervised child and approved inputs');
const target=fs.realpathSync(expected);
const original=sqlite.DatabaseSync;
let opened=false;
class VerifiedDatabase extends original{
  constructor(filename,options){
    if(opened||typeof filename!=='string'||filename!==target||fs.realpathSync(filename)!==target) throw Error('DB opened outside approved isolated copy');
    if(fs.realpathSync(expected)!==expected||fs.lstatSync(expected).isSymbolicLink()||!fs.statSync(target).isFile()) throw Error('DB copy not a regular file');
    for(const suffix of ['-wal','-shm','-journal']) if(fs.existsSync(target+suffix)) throw Error('DB copy has unexpected SQLite sidecars');
    const actual=createHash('sha256').update(fs.readFileSync(target)).digest('hex');
    if(actual!==digest) throw Error('DB snapshot bytes changed before open');
    super(filename,options??{});
    const rows=this.prepare('PRAGMA database_list').all();
    const main=rows.find(x=>x.name==='main');
    if(!main||fs.realpathSync(main.file)!==target){this.close();throw Error('Actual SQLite main file mismatch');}
    opened=true;
    process.send({kind:'paksho-sqlite-open-v1',challenge,pid:process.pid,sha256:actual});
  }
}
sqlite.DatabaseSync=VerifiedDatabase;
syncBuiltinESMExports();
