import { describe, expect, it } from 'vitest';
import { FIRST_WEEK, GLOSSARY, STOP_CALLOUT, TOPICS, YOU_WILL_NEED } from './guide.ts';
import { CHOICE_CARDS, FLASH_CARDS } from './quiz.ts';
import { searchContent } from './search.ts';

function allText(): string {
  return JSON.stringify({ TOPICS, GLOSSARY, FIRST_WEEK, YOU_WILL_NEED, STOP_CALLOUT });
}

describe('crash course content', () => {
  it('keeps the five topics, the first week and the glossary', () => {
    expect(TOPICS.map((topic) => topic.id)).toEqual(['dewatering', 'ass', 'pipes', 'qa', 'traffic']);
    expect(FIRST_WEEK).toHaveLength(10);
    expect(YOU_WILL_NEED).toHaveLength(7);
    const original = GLOSSARY.filter((entry) => !entry.added);
    expect(original.length).toBeGreaterThanOrEqual(24);
    const text = allText();
    for (const phrase of [
      'Suction not more than 1 m below invert',
      '18 mol H+/t or 0.03 %S',
      'Invert within 10 mm',
      'Hold Point 3',
      'Hold Point 4',
      'Hold Point 5',
      'Hold Point 8',
      'Cracks over 0.5 mm',
      'AS 1289.5.4.1',
      'AS 1289.5.7.1',
      'AS/NZS 3725',
      'Q020',
      'MSIC',
      'jarosite',
      'pHKCl greater than 6.5',
      'Queensland MUTCD Part 3',
    ]) {
      expect(text, phrase).toContain(phrase);
    }
  });

  it('has a flashcard for every likely question and checked multiple choice', () => {
    expect(FLASH_CARDS.length).toBe(20);
    expect(CHOICE_CARDS.length).toBeGreaterThanOrEqual(20);
    for (const card of CHOICE_CARDS) {
      expect(card.choices).toHaveLength(4);
      expect(card.choices[card.answer]?.length).toBeGreaterThan(0);
    }
  });

  it('finds glossary and topic hits', () => {
    expect(searchContent('jarosite').some((hit) => hit.title.includes('Acid'))).toBe(true);
    expect(searchContent('Hilf').length).toBeGreaterThan(0);
    expect(searchContent('MSIC').some((hit) => hit.kind.startsWith('Glossary') || hit.title.includes('Traffic'))).toBe(true);
    expect(searchContent('contractors').some((hit) => hit.href === '#/contractors')).toBe(true);
    expect(searchContent('crew').some((hit) => hit.href === '#/crew')).toBe(true);
  });
});
