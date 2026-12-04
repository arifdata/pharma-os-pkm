/**
 * Title Case untuk tampilan: huruf pertama tiap kata jadi kapital, sisa huruf
 * dibiarkan (akronim seperti "ISPA" tidak berubah).
 */
export function titleCase(value: string): string {
  return String(value).replace(/\S+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1));
}
