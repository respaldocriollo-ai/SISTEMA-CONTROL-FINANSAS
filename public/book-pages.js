import { apiFetch as fetch } from "./diagnostic-log.js";
// Collect whole pages before replacing the selector. Never silently switch a user to a partial list.
export async function loadBookPages(request = fetch) {
  const result = [];
  const keys = new Set();
  let cursor = "";
  do {
    const response = await request("/api/v1/books"+(cursor ? "?after="+encodeURIComponent(cursor) : ""));
    if (!response.ok) throw Error("BOOK_PAGE_FAILED");
    const {books,nextCursor} = await response.json();
    if (!Array.isArray(books) || books.length>50) throw Error("BOOK_PAGE_INVALID");
    for (const book of books) {
      const key = book.familyId+":"+book.id;
      if (!book.id || !book.familyId || keys.has(key)) throw Error("BOOK_KEY_INVALID");
      keys.add(key);
      result.push(book);
    }
    if (!nextCursor) break;
    if (!books.length || nextCursor!==books.at(-1).familyId+":"+books.at(-1).id ||
        nextCursor<=cursor) throw Error("BOOK_CURSOR_INVALID");
    cursor = nextCursor;
  } while (cursor);
  return result;
}

export async function loadAccountPages(path,request=fetch) {
  const accounts=[];
  const ids=new Set();
  let after="";
  do {
    const response=await request(path+(after?"&after="+encodeURIComponent(after):""));
    if (!response.ok) throw Error("ACCOUNT_PAGE_FAILED");
    const data=await response.json();
    if (!Array.isArray(data.accounts) || data.accounts.length>100) throw Error("ACCOUNT_PAGE_INVALID");
    for (const account of data.accounts) {
      if(!account.id || ids.has(account.id)) throw Error("ACCOUNT_KEY_INVALID");
      ids.add(account.id);
      accounts.push(account);
    }
    if (!data.nextCursor) break;
    if (data.nextCursor!==data.accounts.at(-1)?.id || data.nextCursor<=after) throw Error("ACCOUNT_CURSOR_INVALID");
    after=data.nextCursor;
  } while(after);
  return {accounts};
}
