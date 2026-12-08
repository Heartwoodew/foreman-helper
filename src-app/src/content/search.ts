import { LOGS } from './logs.ts';
import { GLOSSARY, TOPICS, type Block } from './guide.ts';

export type SearchHit = {
  href: string;
  title: string;
  kind: string;
  snippet: string;
};

type Doc = SearchHit & { haystack: string };

function blockText(block: Block): string {
  if (block.kind === 'text') return block.text;
  if (block.kind === 'list') return block.items.join(' ');
  if (block.kind === 'table') return block.rows.map((row) => row.join(' ')).join(' ');
  if (block.kind === 'steps') return block.steps.map((step) => `${step.title} ${step.detail}`).join(' ');
  return block.items.map((item) => `${item.title} ${item.detail}`).join(' ');
}

function buildDocs(): Doc[] {
  const docs: Doc[] = [];
  for (const topic of TOPICS) {
    for (const section of topic.sections) {
      const text = section.blocks.map(blockText).join(' ');
      docs.push({
        href: `#/guide/${topic.id}`,
        title: `${topic.label} — ${section.heading}`,
        kind: 'Guide',
        snippet: text.slice(0, 180),
        haystack: `${topic.label} ${section.heading} ${text}`.toLowerCase(),
      });
    }
  }
  for (const entry of GLOSSARY) {
    docs.push({
      href: '#/guide/glossary',
      title: entry.term,
      kind: entry.added ? 'Glossary · added' : 'Glossary',
      snippet: entry.meaning,
      haystack: `${entry.term} ${entry.meaning}`.toLowerCase(),
    });
  }
  const calcDocs: [string, string, string][] = [
    ['grade', 'Pipe grade and inverts', 'fall percent 1 in X chainage invert level'],
    ['trench', 'Trench excavation and backfill', 'bedding haunch volume width pipe'],
    ['pad', 'Cut, fill and pad volume', 'bulking compaction area depth'],
    ['lime', 'ASS lime dosing', 'aglime net acidity safety factor neutralising'],
    ['dewater', 'Dewatering estimate', 'pump time inflow seepage indicative'],
    ['compaction', 'Compaction and moisture', 'density ratio Hilf MDD dry density'],
    ['trucks', 'Truck loads and cycle time', 'm3 loads haul'],
    ['concrete', 'Concrete for pits and headwalls', 'pit wall apron wing'],
  ];
  for (const [id, title, extra] of calcDocs) {
    docs.push({
      href: `#/calcs/${id}`,
      title,
      kind: 'Calculator',
      snippet: 'Formula, inputs and units. Check the project spec.',
      haystack: `${title} ${extra} calculator`.toLowerCase(),
    });
  }
  docs.push(
    {
      href: '#/contractors',
      title: 'Contractors',
      kind: 'Page',
      snippet: 'Subbies, licences, insurance and jobs. Open from More.',
      haystack: 'contractors subbies qbcc insurance jobs licences more',
    },
    {
      href: '#/crew',
      title: 'Crew',
      kind: 'Page',
      snippet: 'People, tickets, emergency contacts and hours. Open from More.',
      haystack: 'crew people tickets emergency contacts hours roster machines more',
    },
  );
  for (const log of LOGS) {
    docs.push({
      href: `#/logs/${log.id}`,
      title: log.title,
      kind: 'Log',
      snippet: log.blurb,
      haystack: `${log.title} ${log.blurb}`.toLowerCase(),
    });
  }
  return docs;
}

const DOCS = buildDocs();

export function searchContent(query: string): SearchHit[] {
  const terms = query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (terms.length === 0) return [];
  return DOCS.filter((doc) => terms.every((term) => doc.haystack.includes(term)))
    .slice(0, 30)
    .map(({ href, title, kind, snippet }) => ({ href, title, kind, snippet }));
}
