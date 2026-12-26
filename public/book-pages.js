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
