export function parseQuestionCsv(csv: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < csv.length; index++) {
    const char = csv[index];
    if (char === '"') {
      if (quoted && csv[index + 1] === '"') { value += '"'; index++; }
      else quoted = !quoted;
    } else if (!quoted && (char === ',' || char === '\n')) {
      row.push(value.replace(/\r$/, ''));
      value = '';
      if (char === '\n') { rows.push(row); row = []; }
    } else value += char;
  }
  if (quoted) throw new Error('A CSV field is missing a closing quote.');
  if (row.length || value) rows.push([...row, value]);
  const headers = rows.shift();
  const required = ['id', 'prompt', 'category', 'subcategory', 'difficulty', 'sources', 'published', 'answers'];
  if (!headers || !required.every((field) => headers.includes(field))) throw new Error('Missing required CSV columns.');
  return rows.filter((entry) => entry.some(Boolean)).map((entry) => {
    const columns = Object.fromEntries(headers.map((header, index) => [header, entry[index]]));
    return { ...columns, published: columns.published === 'true',
      sources: JSON.parse(columns.sources), answers: JSON.parse(columns.answers) };
  });
}
