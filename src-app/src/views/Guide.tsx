import { useMemo, useState } from 'react';
import { GLOSSARY, glossaryForTopic, SOURCES, topicById, TOPICS, type Block } from '../content/guide.ts';
import { searchContent } from '../content/search.ts';

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        if (block.kind === 'text') return <p key={index}>{block.text}</p>;
        if (block.kind === 'list') {
          return (
            <ul key={index}>
              {block.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === 'steps') {
          return (
            <ol className="steps" key={index}>
              {block.steps.map((step) => (
                <li key={step.title}>
                  <strong>{step.title}</strong>
                  <span>{step.detail}</span>
                </li>
              ))}
            </ol>
          );
        }
        if (block.kind === 'qa') {
          return (
            <div className="stack" key={index}>
              {block.items.map((item) => (
                <details key={item.title} className="card qa">
                  <summary>{item.title}</summary>
                  <p>{item.detail}</p>
                </details>
              ))}
            </div>
          );
        }
        return (
          <div className="table-wrap" key={index}>
            <table>
              <thead>
                <tr>
                  {block.columns.map((column) => (
                    <th key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={`${row[0]}-${rowIndex}`}>
                    <td>{row[0]}</td>
                    <td>{row[1]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

export function Guide({ topicId }: { topicId: string | null }) {
  const [query, setQuery] = useState('');
  const topic = topicId && topicId !== 'glossary' ? topicById(topicId) : undefined;

  if (topicId === 'glossary') return <GlossaryPage />;
  if (!topic) return <GuideIndex query={query} setQuery={setQuery} />;

  return (
    <article className="stack">
      <a className="back" href="#/guide">All topics</a>
      <div>
        <p className="kicker">Quick reference</p>
        <h1>{topic.label}</h1>
        <p>{topic.short}. Check the project specification and the ITP before you treat a number as the rule on this job.</p>
      </div>
      {topic.sections.map((section) => (
        <section className="card stack" key={section.heading}>
          <h2>{section.heading}</h2>
          <Blocks blocks={section.blocks} />
        </section>
      ))}
      <TopicGlossary topicId={topic.id} />
    </article>
  );
}

function GuideIndex({ query, setQuery }: { query: string; setQuery: (value: string) => void }) {
  const hits = searchContent(query);
  return (
    <div className="stack guide-index">
      <div className="page-intro">
        <p className="kicker">Guide</p>
        <h1>Five topics</h1>
        <p>Process, hold points, the usual stuff-ups, the records you own, and the questions a superintendent will ask.</p>
      </div>
      <div className="field">
        <label htmlFor="guide-search">Search</label>
        <input id="guide-search" value={query} placeholder="Search topics and the glossary" onChange={(event) => setQuery(event.target.value)} />
      </div>
      {query.trim() ? (
        <div className="stack">
          {hits.length === 0 ? <p>No matches.</p> : null}
          {hits.map((hit) => (
            <a key={`${hit.kind}-${hit.title}`} className="search-hit" href={hit.href}>
              <span className="pill">{hit.kind}</span>
              <strong>{hit.title}</strong>
              <span className="fine">{hit.snippet}</span>
            </a>
          ))}
        </div>
      ) : (
        <div className="stack">
          {TOPICS.map((topic) => (
            <a key={topic.id} className="list-link" href={`#/guide/${topic.id}`}>
              <strong>{topic.label}</strong>
              <span className="fine">{topic.short}</span>
            </a>
          ))}
          <a className="list-link" href="#/guide/glossary">
            <strong>Glossary</strong>
            <span className="fine">{GLOSSARY.length} terms, including the crash-course list.</span>
          </a>
          <section className="card">
            <h2>Sources</h2>
            <p className="fine">These pages need a signal. Council and TMR specifications move. Use the edition named in the contract.</p>
            <ul>
              {SOURCES.map((source) => (
                <li key={source.href}>
                  <a href={source.href} target="_blank" rel="noreferrer">
                    {source.title}
                  </a>
                  {' — '}
                  {source.site}
                  {source.note ? ` (${source.note})` : ''}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

function TopicGlossary({ topicId }: { topicId: NonNullable<ReturnType<typeof topicById>>['id'] }) {
  const [query, setQuery] = useState('');
  const terms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return glossaryForTopic(topicId).filter((entry) => !needle || `${entry.term} ${entry.meaning}`.toLowerCase().includes(needle));
  }, [query, topicId]);
  return (
    <section className="stack">
      <h2>Terms on this card</h2>
      <div className="field">
        <label htmlFor="topic-glossary">Filter the glossary</label>
        <input id="topic-glossary" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter terms" />
      </div>
      {terms.map((entry) => (
        <article key={entry.term} className="card">
          <strong>{entry.term}</strong> {entry.added ? <span className="pill">Added</span> : null}
          <p>{entry.meaning}</p>
        </article>
      ))}
      <a className="btn" href="#/guide/glossary">Open the full glossary</a>
    </section>
  );
}

function GlossaryPage() {
  const [query, setQuery] = useState('');
  const terms = GLOSSARY.filter((entry) => {
    const needle = query.trim().toLowerCase();
    return !needle || `${entry.term} ${entry.meaning}`.toLowerCase().includes(needle);
  });
  return (
    <div className="stack">
      <a className="back" href="#/guide">All topics</a>
      <div>
        <p className="kicker">Glossary</p>
        <h1>Terms</h1>
        <p>The crash-course list is unmarked. Terms added for the field app are tagged.</p>
      </div>
      <div className="field">
        <label htmlFor="glossary-search">Search terms</label>
        <input id="glossary-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="AHD, haunch, hold point" />
      </div>
      {terms.length === 0 ? <p>No terms match.</p> : null}
      {terms.map((entry) => (
        <article key={entry.term} className="card">
          <strong>{entry.term}</strong> {entry.added ? <span className="pill">Added</span> : null}
          <p>{entry.meaning}</p>
        </article>
      ))}
    </div>
  );
}
