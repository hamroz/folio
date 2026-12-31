import { expect, it } from 'vitest';
import { applyEditorialRemovals, validateDocumentCopy } from '../src/core/writing';
import { contactLines, languageLine, cleanLanguageDescription } from '../src/core/presentation';
import type { Generated } from '../src/core/models';

function draft(): Generated {
  return {
    resume: {
      name: 'Alex Morgan',
      headline: 'Developer',
      summary: 'Built internal applications.',
      summaryLocked: false,
      summaryFactIds: ['work'],
      contact: [],
      photoAssetId: '',
      sections: [
        {
          id: 'language',
          title: 'Languages',
          entries: [
            {
              id: 'english',
              heading: 'English',
              subheading: '',
              meta: '',
              text: 'C1',
              sourceFactIds: ['english'],
              locked: false,
              bullets: [],
            },
            {
              id: 'german',
              heading: 'German',
              subheading: '',
              meta: '',
              text: 'A2',
              sourceFactIds: ['german'],
              locked: false,
              bullets: [],
            },
          ],
        },
      ],
    },
    letter: {
      recipient: 'Acme',
      subject: 'Application for Developer',
      date: '17 September 2026',
      greeting: 'Dear Hiring Team,',
      paragraphs: [
        {
          id: 'intro',
          text: 'I build internal applications.',
          sourceFactIds: ['work'],
          locked: false,
        },
      ],
      signoff: 'Kind regards,',
      name: 'Alex Morgan',
    },
    coverage: [
      {
        id: 'german',
        requirement: 'German C2',
        status: 'not evidenced',
        sourceFactIds: ['german'],
        reason: 'German is A2, below the C2 requirement.',
        eligibility: true,
      },
    ],
    checks: ['C2 German is not evidenced.'],
    questions: [],
  };
}

it('renders all language entries on one line and separates contact details from web links', () => {
  expect(languageLine(draft().resume.sections[0])).toBe('English: C1; German: A2');
  expect(
    contactLines([
      'alex@example.com',
      '+49 123',
      'Berlin',
      'https://linkedin.com/in/alex',
      'https://github.com/alex',
    ]),
  ).toEqual([
    ['alex@example.com', '+49 123', 'Berlin'],
    ['https://linkedin.com/in/alex', 'https://github.com/alex'],
  ]);
  expect(contactLines(['https://example.com'])).toEqual([['https://example.com']]);
  expect(contactLines([])).toEqual([]);
});
it('removes provenance labels without guessing language levels or promoting subskill scores', () => {
  expect(cleanLanguageDescription('A2 (self-assessed).')).toBe('A2');
  expect(cleanLanguageDescription('C2 listening; C1 writing, as stated in the source CV.')).toBe(
    'C2 listening; C1 writing',
  );
  expect(cleanLanguageDescription('Conversational')).toBe('Conversational');
});
it('rejects internal assessment wording across CV and cover-letter copy but allows it in job match', () => {
  const doc = draft();
  expect(() => validateDocumentCopy(doc)).not.toThrow();
  for (const text of [
    'German is A2, below the C2 German or Dutch requirement for this role.',
    'C1; listening and spoken interaction assessed at C2 in the source CV.',
    'German A2 (self-assessed).',
    'I do not meet the language requirement.',
    'This experience is relevant, without constituting direct SOC experience.',
    'On the confirmed information available, I lack qualifications.',
  ]) {
    doc.letter.paragraphs[0].text = text;
    expect(() => validateDocumentCopy(doc)).toThrow('internal assessment');
  }
  doc.letter.paragraphs[0].text =
    'Designed an API without persisting credentials and analyzed campaign responses to identify awareness gaps.';
  expect(() => validateDocumentCopy(doc)).not.toThrow();
  doc.resume.headline = 'Developer — does not have SOC experience';
  expect(() => validateDocumentCopy(doc)).toThrow('internal assessment');
});
it('removes only identified commentary, keeps supported strengths and leaves internal gap assessments intact', () => {
  const doc = draft();
  const before = structuredClone(doc.coverage);
  doc.resume.summary =
    'Built internal applications. German is A2, below the C2 requirement for this role.';
  doc.letter.paragraphs[0].text = 'I build internal applications. I do not have SOC experience.';
  applyEditorialRemovals(doc, [
    {
      targetId: 'resume.summary',
      text: ', below the C2 requirement for this role',
      reason: 'Keep eligibility review internal.',
    },
    {
      targetId: 'paragraph:intro',
      text: 'I do not have SOC experience.',
      reason: 'Focus on supported strengths.',
    },
  ]);
  expect(doc.resume.summary).toBe('Built internal applications. German is A2.');
  expect(doc.letter.paragraphs[0].text).toBe('I build internal applications.');
  expect(doc.coverage).toEqual(before);
  expect(doc.resume.summaryFactIds).toEqual(['work']);
  expect(() => validateDocumentCopy(doc)).not.toThrow();
});
it('preserves locked wording and rejects edits that could reverse a factual claim', () => {
  const doc = draft();
  doc.resume.summary = 'German A2 (self-assessed).';
  doc.resume.summaryLocked = true;
  doc.letter.paragraphs[0].text = 'I do not have SOC experience.';
  applyEditorialRemovals(doc, [
    { targetId: 'resume.summary', text: '(self-assessed)', reason: 'Internal label' },
    { targetId: 'paragraph:intro', text: 'not', reason: 'Unsafe deletion' },
    { targetId: 'paragraph:missing', text: 'Invented text', reason: 'Invalid target' },
  ]);
  expect(doc.resume.summary).toBe('German A2 (self-assessed).');
  expect(doc.letter.paragraphs[0].text).toBe('I do not have SOC experience.');
  expect(() => validateDocumentCopy(doc)).toThrow();
  const previous = structuredClone(doc);
  doc.resume.headline = 'Software Developer';
  expect(() => validateDocumentCopy(doc, previous)).not.toThrow();
});
