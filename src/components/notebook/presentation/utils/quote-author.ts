// Older palettes and templates saved their example labels as real authors.
export function getQuoteAuthor(author?: string) {
  const name = author?.trim() ?? "";
  return ["Author name", "Author Name", "作者姓名"].includes(name) ? "" : name;
}
