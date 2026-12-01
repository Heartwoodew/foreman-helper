import { useState } from 'react';
import { CHOICE_CARDS, FLASH_CARDS, topicLabel, type ChoiceCard, type FlashCard } from '../content/quiz.ts';
import { quizTotals, recordQuizAnswer, weakTopics } from '../lib/quizScore.ts';
import { useAppState } from '../state-context.tsx';

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const current = copy[index];
    copy[index] = copy[swap] as T;
    copy[swap] = current as T;
  }
  return copy;
}

export function Quiz() {
  const { state, update } = useAppState();
  const [mode, setMode] = useState<'flash' | 'choice'>('choice');
  const [weakOnly, setWeakOnly] = useState(false);
  const weak = weakTopics(state.quiz);
  const totals = quizTotals(state.quiz);
  const attempts = totals.correct + totals.wrong;
  const deckKey = `${mode}:${weakOnly}`;
  const [deckState, setDeckState] = useState<{ key: string; deck: (FlashCard | ChoiceCard)[] }>(() => ({
    key: 'choice:false',
    deck: shuffle(CHOICE_CARDS),
  }));
  if (deckState.key !== deckKey) {
    const weakIds = new Set(weakTopics(state.quiz).map((topic) => topic.topic));
    const nextDeck = (): (FlashCard | ChoiceCard)[] => {
      if (mode === 'flash') return shuffle(FLASH_CARDS);
      const pool = weakOnly ? CHOICE_CARDS.filter((card) => weakIds.has(card.topic)) : CHOICE_CARDS;
      return shuffle(pool.length > 0 ? pool : CHOICE_CARDS);
    };
    setDeckState({ key: deckKey, deck: nextDeck() });
  }
  const deck = deckState.deck;

  return (
    <div className="stack">
      <div>
        <p className="kicker">Interview prep</p>
        <h1>Quiz</h1>
        <p>The likely questions from the crash course, plus multiple choice on the numbers. A miss is filed against the topic so you can see what is still soft.</p>
      </div>
      <div className="card">
        <p className="stat">
          {attempts === 0 ? 'No answers yet' : `${totals.correct} of ${attempts} all-time`}
        </p>
        {weak.length === 0 ? (
          <p className="fine">Weak topics show up after two misses in a topic put you under 70%.</p>
        ) : (
          <p>
            Weak: {weak.map((topic) => `${topicLabel(topic.topic)} ${Math.round(topic.accuracy * 100)}%`).join(', ')}
          </p>
        )}
      </div>
      <div className="seg" role="radiogroup" aria-label="Quiz mode">
        <button type="button" role="radio" aria-checked={mode === 'choice'} onClick={() => setMode('choice')}>
          Multiple choice
        </button>
        <button type="button" role="radio" aria-checked={mode === 'flash'} onClick={() => setMode('flash')}>
          Flashcards
        </button>
      </div>
      {mode === 'choice' && weak.length > 0 ? (
        <button type="button" className="btn" onClick={() => setWeakOnly((value) => !value)}>
          {weakOnly ? 'Use the full deck' : 'Practise weak topics'}
        </button>
      ) : null}
      {mode === 'flash' ? (
        <FlashRun
          cards={deck as FlashCard[]}
          onAnswer={(card, correct) => update((prev) => ({ ...prev, quiz: recordQuizAnswer(prev.quiz, card.id, card.topic, correct) }))}
        />
      ) : (
        <ChoiceRun
          key={weakOnly ? 'weak' : 'all'}
          cards={deck as ChoiceCard[]}
          onAnswer={(card, correct) => update((prev) => ({ ...prev, quiz: recordQuizAnswer(prev.quiz, card.id, card.topic, correct) }))}
        />
      )}
    </div>
  );
}

function FlashRun({ cards, onAnswer }: { cards: FlashCard[]; onAnswer: (card: FlashCard, correct: boolean) => void }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState({ correct: 0, total: 0 });
  if (index >= cards.length) {
    return (
      <div className="card">
        <h2>End of the deck</h2>
        <p>
          You marked {session.correct} of {session.total} as known.
        </p>
        <button type="button" className="btn primary" onClick={() => { setIndex(0); setOpen(false); setSession({ correct: 0, total: 0 }); }}>
          Start again
        </button>
      </div>
    );
  }
  const card = cards[index];
  if (!card) return <p>No cards.</p>;
  return (
    <div className="stack">
      <p className="fine">
        {topicLabel(card.topic)} · card {index + 1} of {cards.length} · this round {session.correct}/{session.total}
      </p>
      <article className="card">
        <h2>{card.prompt}</h2>
        {open ? <p>{card.answer}</p> : <p className="fine">Answer it in your head, then show the card.</p>}
      </article>
      {open ? (
        <div className="stack">
          <button
            type="button"
            className="btn primary block"
            onClick={() => {
              onAnswer(card, true);
              setSession((prev) => ({ correct: prev.correct + 1, total: prev.total + 1 }));
              setIndex((value) => value + 1);
              setOpen(false);
            }}
          >
            Knew it
          </button>
          <button
            type="button"
            className="btn block"
            onClick={() => {
              onAnswer(card, false);
              setSession((prev) => ({ ...prev, total: prev.total + 1 }));
              setIndex((value) => value + 1);
              setOpen(false);
            }}
          >
            Not yet
          </button>
        </div>
      ) : (
        <button type="button" className="btn primary block" onClick={() => setOpen(true)}>
          Show answer
        </button>
      )}
    </div>
  );
}

function ChoiceRun({ cards, onAnswer }: { cards: ChoiceCard[]; onAnswer: (card: ChoiceCard, correct: boolean) => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [session, setSession] = useState({ correct: 0, total: 0 });
  if (index >= cards.length) {
    return (
      <div className="card stack">
        <h2>End of the deck</h2>
        <p>
          {session.correct} of {session.total} this round.
        </p>
        <button type="button" className="btn primary" onClick={() => { setIndex(0); setPicked(null); setSession({ correct: 0, total: 0 }); }}>
          Start again
        </button>
      </div>
    );
  }
  const card = cards[index];
  if (!card) return <p>No questions.</p>;
  return (
    <div className="stack">
      <p className="fine">
        {topicLabel(card.topic)} · question {Math.min(index + 1, cards.length)} of {cards.length} · this round {session.correct}/{session.total}
      </p>
          <article className="card">
            <h2>{card.prompt}</h2>
          </article>
          {card.choices.map((choice, choiceIndex) => {
            const show = picked !== null;
            const className = !show ? 'choice' : choiceIndex === card.answer ? 'choice right' : choiceIndex === picked ? 'choice wrong' : 'choice';
            return (
              <button
                key={choice}
                type="button"
                className={className}
                disabled={show}
                onClick={() => {
                  const correct = choiceIndex === card.answer;
                  setPicked(choiceIndex);
                  onAnswer(card, correct);
                  setSession((prev) => ({ correct: prev.correct + (correct ? 1 : 0), total: prev.total + 1 }));
                }}
              >
                {choice}
              </button>
            );
          })}
          {picked !== null ? (
            <>
              <p className="card">{card.explain}</p>
              <button type="button" className="btn primary block" onClick={() => { setIndex((value) => value + 1); setPicked(null); }}>
                {index + 1 === cards.length ? 'Finish' : 'Next'}
              </button>
            </>
          ) : null}
    </div>
  );
}
