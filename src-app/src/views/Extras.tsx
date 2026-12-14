import { useState } from 'react';
import { FIRST_WEEK, GLOSSARY, SOURCES } from '../content/guide.ts';
import { HOLD_POINTS, talkById, TOOLBOX_TALKS } from '../content/extras.ts';
import { topicLabel } from '../content/quiz.ts';
import { validateBackup } from '../lib/backup.ts';
import { toCsv } from '../lib/csv.ts';
import { brisbaneIso, brisbaneLong, weekStartIso } from '../lib/dates.ts';
import { downloadText } from '../lib/download.ts';
import { runWorkedExamples, workedExamples } from '../lib/examples.ts';
import { buildBackup } from '../lib/storage.ts';
import { convert, UNIT_GROUPS, gradeToPercent, percentToGrade } from '../lib/units.ts';
import { parseLooseNumber, formatNumber } from '../lib/number.ts';
import { useAppState, restoreIntoApp } from '../state-context.tsx';
import { useRover } from '../rover-context.tsx';
import { requestTrimbleImport } from '../lib/import-store.ts';
import { TrimbleLinkCard } from './TrimbleLinkCard.tsx';

export function MoreHome() {
  const { openWizard } = useRover();
  const links = [
    ['#/projects', 'Projects', 'The site you are on. Logs, the diary and the forecast follow it.'],
    ['#/account', 'Account', 'Sign in to keep records with you. The phone still works without an account.'],
    ['#/contractors', 'Contractors', 'Subbies, QBCC and insurance dates, and the jobs they are on.'],
    ['#/crew', 'Crew', 'Your own people, tickets and the hours booked to a job.'],
    ['#/quiz', 'Quiz', 'Flashcards and multiple choice for the interview questions.'],
    ['#/first-week', 'First week', 'The ten things to have in hand before you break ground.'],
    ['#/hold-points', 'Hold points', 'A reminder list. The project ITP is the one that counts.'],
    ['#/toolbox', 'Toolbox talk', 'Pick a five-minute topic for the crew.'],
    ['#/units', 'Units', 'Metric conversions, including grade and flow.'],
    ['#/hours', 'Plant and crew hours', 'A tally by day and by week.'],
    ['#/examples', 'Worked examples', 'The same checks the unit tests run.'],
    ['#/backup', 'Backup and restore', 'One JSON file of every log, tick and photo.'],
    ['#/about', 'About these notes', 'What was copied from the crash course, and what was added.'],
  ];
  return (
    <div className="stack">
      <div>
        <p className="kicker">More</p>
        <h1>Site office</h1>
        <p>Checklists, the rover, a Trimble import, hours, and a backup you can email to yourself.</p>
      </div>
      <TrimbleLinkCard />
      <div className="row">
        <button type="button" className="btn primary" onClick={openWizard}>
          SPS985 setup
        </button>
        <button type="button" className="btn" onClick={requestTrimbleImport}>
          Import Trimble folder
        </button>
      </div>
      {links.map(([href, title, blurb]) => (
        <a key={href} className="list-link" href={href}>
          <strong>{title}</strong>
          <span className="fine">{blurb}</span>
        </a>
      ))}
    </div>
  );
}

export function FirstWeek() {
  const { state, update } = useAppState();
  const done = FIRST_WEEK.filter((item) => state.firstWeek[item.id]).length;
  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Before you break ground</p>
        <h1>First week as foreman</h1>
        <p>
          {done} of {FIRST_WEEK.length}. The crash course was written on 1 December 2026 with none of these done yet. Tick them as you go. They stay on this phone.
        </p>
      </div>
      {FIRST_WEEK.map((item) => (
        <label key={item.id} className="check">
          <input
            type="checkbox"
            checked={Boolean(state.firstWeek[item.id])}
            onChange={(event) => update((prev) => ({ ...prev, firstWeek: { ...prev.firstWeek, [item.id]: event.target.checked } }))}
          />
          <span>{item.text}</span>
        </label>
      ))}
    </div>
  );
}

export function HoldPoints() {
  const { state, update } = useAppState();
  const today = brisbaneIso();
  const ticks = state.holdToday.date === today ? state.holdToday.ticks : {};
  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">{brisbaneLong()}</p>
        <h1>Hold points</h1>
        <p>A reminder of the stops named in the crash course, mostly TMR. Today’s ticks reset tomorrow. The job ITP can add more and can number them differently.</p>
      </div>
      {HOLD_POINTS.map((item) => (
        <label key={item.id} className="check">
          <input
            type="checkbox"
            checked={Boolean(ticks[item.id])}
            onChange={(event) =>
              update((prev) => {
                const base = prev.holdToday.date === today ? prev.holdToday.ticks : {};
                return { ...prev, holdToday: { date: today, ticks: { ...base, [item.id]: event.target.checked } } };
              })
            }
          />
          <span>
            <strong>{item.title}</strong>
            <span className="fine">{item.detail}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function Toolbox() {
  const { state, update } = useAppState();
  const today = brisbaneIso();
  const saved = state.toolboxDate === today ? talkById(state.toolboxId) : undefined;
  const fallback = TOOLBOX_TALKS[Number(today.slice(-2)) % TOOLBOX_TALKS.length] ?? TOOLBOX_TALKS[0];
  const current = saved ?? fallback;
  if (!current) return null;

  function choose(id: string) {
    update((prev) => ({ ...prev, toolboxDate: today, toolboxId: id }));
  }

  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Toolbox</p>
        <h1>{current.title}</h1>
        <p>
          <span className="pill">{topicLabel(current.topic)}</span> <span className="pill">{current.minutes}</span>
        </p>
      </div>
      <ol>
        {current.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ol>
      <p className="callout warn">
        <strong>Stop-work trigger</strong>
        {current.stop}
      </p>
      <button
        type="button"
        className="btn primary"
        onClick={() => {
          const index = TOOLBOX_TALKS.findIndex((talk) => talk.id === current.id);
          const next = TOOLBOX_TALKS[(index + 1) % TOOLBOX_TALKS.length];
          if (next) choose(next.id);
        }}
      >
        Another topic
      </button>
      <h2>All topics</h2>
      {TOOLBOX_TALKS.map((talk) => (
        <button key={talk.id} type="button" className="list-link" onClick={() => choose(talk.id)}>
          <strong>{talk.title}</strong>
          <span className="fine">
            {topicLabel(talk.topic)} · {talk.minutes}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Units() {
  const [groupId, setGroupId] = useState(UNIT_GROUPS[0]?.id ?? 'length');
  const [from, setFrom] = useState(UNIT_GROUPS[0]?.units[0]?.id ?? 'mm');
  const [to, setTo] = useState(UNIT_GROUPS[0]?.units[1]?.id ?? 'm');
  const [raw, setRaw] = useState('1');
  const [gradeFrom, setGradeFrom] = useState<'percent' | 'oneInX' | 'mmPerM'>('percent');
  const [gradeRaw, setGradeRaw] = useState('0.5');
  const group = UNIT_GROUPS.find((item) => item.id === groupId) ?? UNIT_GROUPS[0];
  const value = parseLooseNumber(raw);
  let converted = '—';
  if (group && value !== null) {
    try {
      converted = formatNumber(convert(value, from, to, group), 6);
    } catch {
      converted = '—';
    }
  }
  const gradeValue = parseLooseNumber(gradeRaw);
  let gradeLines: string[] = [];
  if (gradeValue !== null) {
    try {
      const percent = gradeToPercent(gradeValue, gradeFrom);
      const oneIn = percentToGrade(percent, 'oneInX');
      gradeLines = [
        `${formatNumber(percent, 4)} %`,
        oneIn === null ? 'Flat, so 1 in X is not defined' : `1 in ${formatNumber(oneIn, 2)}`,
        `${formatNumber(percent * 10, 3)} mm/m`,
      ];
    } catch {
      gradeLines = ['That grade cannot be converted.'];
    }
  }

  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Metric</p>
        <h1>Units</h1>
      </div>
      <div className="card stack">
        <div className="field">
          <label htmlFor="unit-group">Measure</label>
          <select
            id="unit-group"
            value={group?.id}
            onChange={(event) => {
              const next = UNIT_GROUPS.find((item) => item.id === event.target.value);
              if (!next) return;
              setGroupId(next.id);
              setFrom(next.units[0]?.id ?? '');
              setTo(next.units[1]?.id ?? next.units[0]?.id ?? '');
            }}
          >
            {UNIT_GROUPS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="unit-value">Value</label>
          <input id="unit-value" inputMode="decimal" value={raw} onChange={(event) => setRaw(event.target.value)} />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="unit-from">From</label>
            <select id="unit-from" value={from} onChange={(event) => setFrom(event.target.value)}>
              {group?.units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="unit-to">To</label>
            <select id="unit-to" value={to} onChange={(event) => setTo(event.target.value)}>
              {group?.units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="stat">{converted}</p>
      </div>
      <div className="card stack">
        <h2>Grade</h2>
        <p className="fine">1% is 1 in 100, which is 10 mm per metre.</p>
        <div className="field">
          <label htmlFor="grade-kind">Enter grade as</label>
          <select id="grade-kind" value={gradeFrom} onChange={(event) => setGradeFrom(event.target.value as typeof gradeFrom)}>
            <option value="percent">Percent</option>
            <option value="oneInX">1 in X</option>
            <option value="mmPerM">mm/m</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="grade-value">Value</label>
          <input id="grade-value" inputMode="decimal" value={gradeRaw} onChange={(event) => setGradeRaw(event.target.value)} />
        </div>
        {gradeLines.map((line) => (
          <p key={line} className="stat">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

export function Hours() {
  const { state, update } = useAppState();
  const [date, setDate] = useState(brisbaneIso());
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'crew' | 'plant'>('crew');
  const [hours, setHours] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const day = state.hours.filter((entry) => entry.date === date);
  const week = weekStartIso(date);
  const weekEntries = state.hours.filter((entry) => weekStartIso(entry.date) === week);
  const sum = (rows: typeof day, which: 'crew' | 'plant') => rows.filter((row) => row.kind === which).reduce((total, row) => total + row.hours, 0);

  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Tally</p>
        <h1>Plant and crew hours</h1>
        <p>One row per person or machine per day. The diary can still carry the story.</p>
      </div>
      <form
        className="card stack"
        onSubmit={(event) => {
          event.preventDefault();
          const value = parseLooseNumber(hours);
          if (!name.trim() || value === null || value <= 0 || value > 24) {
            setError('Enter a name and hours greater than 0 and up to 24.');
            return;
          }
          update((prev) => ({
            ...prev,
            hours: [{ id: crypto.randomUUID(), date, name: name.trim(), kind, hours: value, notes: notes.trim() }, ...prev.hours],
          }));
          setName('');
          setHours('');
          setNotes('');
          setError('');
        }}
      >
        <div className="field">
          <label htmlFor="hours-date">Date</label>
          <input id="hours-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="hours-name">Name or plant</label>
          <input id="hours-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Excavator 20 t, or Sam" />
        </div>
        <div className="seg" role="radiogroup" aria-label="Crew or plant">
          <button type="button" role="radio" aria-checked={kind === 'crew'} onClick={() => setKind('crew')}>
            Crew
          </button>
          <button type="button" role="radio" aria-checked={kind === 'plant'} onClick={() => setKind('plant')}>
            Plant
          </button>
        </div>
        <div className="field">
          <label htmlFor="hours-value">Hours</label>
          <input id="hours-value" inputMode="decimal" value={hours} onChange={(event) => setHours(event.target.value)} placeholder="8.5" />
        </div>
        <div className="field">
          <label htmlFor="hours-notes">Notes</label>
          <input id="hours-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        {error ? <p className="callout warn">{error}</p> : null}
        <button type="submit" className="btn primary">
          Add hours
        </button>
      </form>
      <div className="card">
        <p>
          This day: crew {formatNumber(sum(day, 'crew'), 1)} h, plant {formatNumber(sum(day, 'plant'), 1)} h
        </p>
        <p>
          Week starting {week}: crew {formatNumber(sum(weekEntries, 'crew'), 1)} h, plant {formatNumber(sum(weekEntries, 'plant'), 1)} h
        </p>
        <button
          type="button"
          className="btn"
          onClick={() =>
            downloadText(
              `hours-${date}.csv`,
              toCsv(
                ['Date', 'Name', 'Kind', 'Hours', 'Notes'],
                state.hours.map((entry) => [entry.date, entry.name, entry.kind, entry.hours, entry.notes]),
              ),
              'text/csv;charset=utf-8',
            )
          }
        >
          Export CSV
        </button>
      </div>
      {day.length === 0 ? <p>No hours on this date.</p> : null}
      {day.map((entry) => (
        <article key={entry.id} className="card">
          <strong>
            {entry.name} · {entry.hours} h
          </strong>
          <p className="fine">
            {entry.kind === 'crew' ? 'Crew' : 'Plant'}
            {entry.notes ? ` · ${entry.notes}` : ''}
          </p>
          <button
            type="button"
            className="btn small"
            onClick={() => update((prev) => ({ ...prev, hours: prev.hours.filter((item) => item.id !== entry.id) }))}
          >
            Remove
          </button>
        </article>
      ))}
    </div>
  );
}

export function Backup() {
  const { state, update, replace } = useAppState();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string | null>(null);

  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Your phone</p>
        <h1>Backup and restore</h1>
        <p>One JSON file with every project’s logs, ticks, quiz score, hours and photos. Restoring replaces what is on this phone.</p>
      </div>
      <div className="field">
        <label htmlFor="foreman-name">Name on printouts</label>
        <input
          id="foreman-name"
          value={state.settings.name}
          onChange={(event) => update((prev) => ({ ...prev, settings: { ...prev.settings, name: event.target.value } }))}
        />
      </div>
      <button
        type="button"
        className="btn primary"
        onClick={() => {
          void buildBackup(state).then((file) => {
            downloadText(`field-helper-backup-${brisbaneIso()}.json`, JSON.stringify(file, null, 2), 'application/json');
            setMessage('Backup downloaded.');
            setError('');
          });
        }}
      >
        Download backup
      </button>
      <div className="field">
        <label htmlFor="restore-file">Restore a backup</label>
        <input
          id="restore-file"
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            void file.text().then((text) => {
              try {
                const parsed = validateBackup(JSON.parse(text));
                if (!parsed.ok) {
                  setError(parsed.error);
                  setPending(null);
                  return;
                }
                setPending(text);
                setError('');
                setMessage(`Ready to restore ${parsed.file.photos.length} photos. This replaces the records on this phone.`);
              } catch {
                setError('That file is not valid JSON.');
              }
            });
          }}
        />
      </div>
      {message ? <p className="callout">{message}</p> : null}
      {error ? <p className="callout warn">{error}</p> : null}
      {pending ? (
        <button
          type="button"
          className="btn danger"
          onClick={() => {
            const parsed = validateBackup(JSON.parse(pending));
            if (!parsed.ok) {
              setError(parsed.error);
              return;
            }
            void restoreIntoApp(parsed.file, replace)
              .then(() => {
                setMessage('Backup restored on this phone.');
                setPending(null);
              })
              .catch(() => setError('The backup could not be written to this phone.'));
          }}
        >
          Replace records with this backup
        </button>
      ) : null}
    </div>
  );
}

export function Examples() {
  const results = runWorkedExamples();
  const failed = results.filter((result) => !result.ok).length;
  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Sanity check</p>
        <h1>Worked examples</h1>
        <p>
          {failed === 0
            ? `All ${results.length} hand calculations match the calculator code in this build.`
            : `${failed} calculations do not match. Do not trust the calculators until this is clean.`}
        </p>
      </div>
      {workedExamples.map((example) => {
        const outcome = results.find((result) => result.id === example.id);
        return (
          <article key={example.id} className="card">
            <p className="pill">{example.calc}</p>
            <h2>{example.title}</h2>
            <p>
              <strong>{outcome?.ok ? 'Pass' : 'Fail'}</strong>
              {outcome?.detail ? ` — ${outcome.detail}` : ''}
            </p>
            <ol>
              {example.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </article>
        );
      })}
    </div>
  );
}

export function About() {
  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Read this</p>
        <h1>About these notes</h1>
        <p>
          Foreman Field Helper is a field aide for Alex Daly, starting as Industrial Development Foreman with Civcorp at Yatala. It is not an ITP, a design, a dewatering plan or a traffic plan. If a number here disagrees with the project specification, use the specification.
        </p>
      </div>
      <section className="card">
        <h2>From the crash course</h2>
        <p>
          The five topics, the likely questions, the first-week list and the original glossary were taken from the crash course written on 1 December 2026. Added glossary terms are tagged in the glossary. There are {GLOSSARY.filter((entry) => !entry.added).length} original terms.
        </p>
      </section>
      <section className="card">
        <h2>Rules of thumb, marked as such</h2>
        <ul>
          <li>Trench width by DN, and outside diameter as 1.2 times the nominal size. Measure the pipe and use the bedding drawing.</li>
          <li>Bulking about 1.25 and an import factor about 1.3. Use the geotechnical factors when you have them.</li>
          <li>Dewatering seepage bands per 100 m². They are not a pump design.</li>
          <li>A 5% concrete waste allowance for ordering.</li>
          <li>The home-page forecast. Wet days and high-wind days (5 mm of rain, a 60% chance, or gusts of 40 km/h) are indicative flags, not a hold point.</li>
          <li>Gold Coast stormwater bedding figures in the guide are from the 2005 SS5 edition and are flagged to confirm.</li>
        </ul>
      </section>
      <section className="card">
        <h2>What this app does not calculate</h2>
        <ul>
          <li>The Hilf laboratory procedure. You type the ratio from the report.</li>
          <li>A TMR characteristic value to Q020. One pass does not close a lot.</li>
          <li>A dewatering radius of influence. That sits with the plan and an RPEQ.</li>
          <li>Pipe class, cover or bedding dimensions from AS/NZS 3725 Table 5. Those are on the drawing.</li>
        </ul>
      </section>
      <section className="card">
        <h2>Lime factors</h2>
        <p>
          30.59 kg of sulfuric acid per 1 %S per tonne, times 1.02 kg of pure CaCO₃ per kg of acid, with 623.7 mol H⁺/t treated as 1 %S. Those are the rounded factors used with the Queensland Soil Management Guidelines. The safety factor is applied before neutralising value and fineness. Confirm the bulk-density basis in the ASS management plan.
        </p>
      </section>
      <section className="card">
        <h2>Install it</h2>
        <p>Open this page once while you have signal, then add it to the home screen. After that it opens with no signal.</p>
        <p>An account is optional. Without one, records stay on this phone. With one, they sync to that account and are cleared from the signed-in view when you sign out.</p>
        <p>iPhone: Share, then Add to Home Screen.</p>
        <p>Android: the browser menu, then Install app or Add to Home screen.</p>
      </section>
      <section className="card">
        <h2>Sources</h2>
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
        <p className="fine">Found in the crash course on 1 December 2026. Specifications are updated. Check the current edition.</p>
      </section>
    </div>
  );
}
