import assert from "node:assert/strict";
import {test} from "node:test";
const {loadBookPages} = await import("../public/book-pages.js" as string);

test("loads every book in order, including same ID in different families",async()=>{
  const books = Array.from({length:123},(_,i)=>({familyId:i<100?"a":"b",id:String(i%100).padStart(3,"0")}));
  let offset = 0;
  const loaded = await loadBookPages(async(url:string)=>{
    assert.equal(url,offset ? "/api/v1/books?after=a%3A"+books[offset-1].id : "/api/v1/books");
    const page = books.slice(offset,offset+50);
    offset+=50;
    return Response.json({books:page,nextCursor:offset<books.length ? "a:"+page.at(-1)!.id : null});
  });
  assert.deepEqual(loaded,books);
});

test("rejects duplicate books, stalled pagination and partial failures",async()=>{
  const book = {familyId:"a",id:"1"};
  const first = {books:[book],nextCursor:"a:1"};
  for (const invalid of [first,{books:[],nextCursor:"a:1"},{books:[book,book]},null]) {
    let count = 0;
    await assert.rejects(loadBookPages(async()=>{
      if (!count++) return Response.json(first);
      return invalid ? Response.json(invalid) : new Response(null,{status:503});
    }),/BOOK_/);
    assert.equal(count,2);
  }
});

test("all account pages stay scoped to the original book and family",async()=>{
  const {loadAccountPages} = await import("../public/book-pages.js" as string);
  const path="/api/v1/books/shop/accounts?familyId=family";
  const accounts=Array.from({length:205},(_,i)=>({id:String(i).padStart(3,"0")}));
  let cursor=0;
  const response=await loadAccountPages(path,async(url:string)=>{
    assert.equal(url,path+(cursor?"&after="+accounts[cursor-1].id:""));
    const page=accounts.slice(cursor,cursor+100);
    cursor+=100;
    return Response.json({accounts:page,nextCursor:cursor<accounts.length?page.at(-1)!.id:null});
  });
  assert.deepEqual(response.accounts,accounts);
  await assert.rejects(loadAccountPages(path,async()=>Response.json({accounts:[],nextCursor:"again"})),/CURSOR/);
});
