import assert from "node:assert/strict";
import {test} from "node:test";
import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";

// Local SQLite accepts a 52-byte literal that raises SQLITE_ERROR in Workers D1.
// Check constant patterns before deployment, including constraints evaluated only on INSERT.
test("D1 literal LIKE and GLOB patterns stay within 50 UTF-8 bytes",()=>{
  let checked=0;
  for(const root of ["src","migrations"]){
    for(const file of readdirSync(root,{recursive:true,encoding:"utf8"})){
      if(!/\.(ts|sql)$/.test(file)) continue;
      const sql=readFileSync(join(root,file),"utf8");
      for(const match of sql.matchAll(/\b(?:LIKE|GLOB)\s+'((?:''|[^'])*)'/gi)){
        checked++;
        assert.ok(Buffer.byteLength(match[1].replaceAll("''","'"))<=50,root+"/"+file+" exceeds D1 pattern size");
      }
    }
  }
  assert.ok(checked>0);
});
