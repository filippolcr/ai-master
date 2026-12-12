// Prints the next lesson to write: the first curriculum row with no matching file in lessons/.
import { readFileSync, readdirSync } from 'node:fs';

const rows = readFileSync('src/content/docs/curriculum.md', 'utf8')
  .split('\n')
  .map((l) => l.match(/^\|\s*(\d{3})\s*\|\s*([a-z0-9-]+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/))
  .filter(Boolean)
  .map(([, num, slug, title, module]) => ({ num, slug, title, module }));

const existing = new Set(readdirSync('src/content/docs/lessons').map((f) => f.slice(0, 3)));
const next = rows.find((r) => !existing.has(r.num));
console.log(next ? JSON.stringify({ ...next, file: `src/content/docs/lessons/${next.num}-${next.slug}.md` }, null, 2) : 'Curriculum complete');
