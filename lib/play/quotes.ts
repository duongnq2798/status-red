/** People type straight quotation marks; words this large need the curved ones. For showing only. */
export const curly = (text: string): string =>
  text
    .replace(/(^|[\s(“[—])"/g, '$1“')
    .replace(/"/g, '”')
    .replace(/(^|[\s(“[—])'(?=\S)/g, '$1‘')
    .replace(/'/g, '’');
