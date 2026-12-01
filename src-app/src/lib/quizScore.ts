import type { QuizStats } from './state.ts';

export function recordQuizAnswer(stats: QuizStats, cardId: string, topic: string, correct: boolean): QuizStats {
  const card = stats.byCard[cardId] ?? { correct: 0, wrong: 0 };
  const topicTally = stats.byTopic[topic] ?? { correct: 0, wrong: 0 };
  return {
    byCard: {
      ...stats.byCard,
      [cardId]: {
        correct: card.correct + (correct ? 1 : 0),
        wrong: card.wrong + (correct ? 0 : 1),
      },
    },
    byTopic: {
      ...stats.byTopic,
      [topic]: {
        correct: topicTally.correct + (correct ? 1 : 0),
        wrong: topicTally.wrong + (correct ? 0 : 1),
      },
    },
  };
}

export type WeakTopic = { topic: string; attempts: number; accuracy: number };

/** Topics with at least two answers and under 70% correct. */
export function weakTopics(stats: QuizStats): WeakTopic[] {
  return Object.entries(stats.byTopic)
    .map(([topic, tally]) => {
      const attempts = tally.correct + tally.wrong;
      return { topic, attempts, accuracy: attempts === 0 ? 0 : tally.correct / attempts };
    })
    .filter((topic) => topic.attempts >= 2 && topic.accuracy < 0.7)
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts);
}

export function quizTotals(stats: QuizStats): { correct: number; wrong: number } {
  return Object.values(stats.byTopic).reduce(
    (total, tally) => ({ correct: total.correct + tally.correct, wrong: total.wrong + tally.wrong }),
    { correct: 0, wrong: 0 },
  );
}
