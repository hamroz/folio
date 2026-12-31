import { describe, expect, it } from 'vitest';
import { checkEvidence, checkStructure, lintCopy } from '../src/core/authoring';
import { documentHtml } from '../src/core/pdf-html';

// Guards against rendered CVs showing "Languages : C1; : A2; : C1" (blank language headings).
const entry = (id: string, heading: string, text: string) => ({
  id,
  heading,
  subheading: '',
  meta: '',
  text,
  sourceFactIds: [id],
  locked: false,
  bullets: [] as { id: string; text: string; sourceFactIds: string[]; locked: boolean }[],
});

const letter = {
  recipient: 'Acme',
  subject: 'Application: Engineer',
  date: '23 November 2026',
  greeting: 'Dear Acme team,',
  paragraphs: [{ id: 'p1', text: 'I built things.', sourceFactIds: ['s1'], locked: false }],
  signoff: 'Kind regards,',
  name: 'Alex Morgan',
};

const resume = (languages: ReturnType<typeof entry>[], summary = 'Software engineer') =>
  ({
    letter,
    resume: resumeOnly(languages, summary),
  }) as never;

const resumeOnly = (languages: ReturnType<typeof entry>[], summary: string) =>
  ({
    name: '',
    headline: 'Engineer',
    summary,
    summaryLocked: false,
    summaryFactIds: [],
    contact: [],
    photoAssetId: '',
    sections: [
      { id: 'skill', title: 'Technical Skills', entries: [entry('s1', 'Core', 'Python')] },
      { id: 'language', title: 'Languages', entries: languages },
    ],
  }) as never;

describe('checkStructure', () => {
  it('accepts a complete languages line', () => {
    expect(
      checkStructure(
        resume([entry('a', 'English', 'C1'), entry('b', 'Spanish', 'B2'), entry('c', 'French', 'A2')]),
      ),
    ).toEqual([]);
  });

  it('rejects blank language headings', () => {
    const issues = checkStructure(resume([entry('a', '', 'C1'), entry('b', '', 'A2')]));
    expect(issues.some((i) => i.includes('empty heading'))).toBe(true);
  });

  it('applies required and excluded languages from the environment', () => {
    process.env.FOLIO_REQUIRED_LANGUAGES = 'Spanish';
    process.env.FOLIO_EXCLUDED_LANGUAGES = 'Latin';
    try {
      const issues = checkStructure(resume([entry('a', 'English', 'C1'), entry('c', 'Latin', 'C1')]));
      expect(issues).toContain('resume: Spanish level missing (FOLIO_REQUIRED_LANGUAGES)');
      expect(issues).toContain('resume: Latin must never be listed (FOLIO_EXCLUDED_LANGUAGES)');
    } finally {
      delete process.env.FOLIO_REQUIRED_LANGUAGES;
      delete process.env.FOLIO_EXCLUDED_LANGUAGES;
    }
  });

  it('requires no particular language by default', () => {
    expect(checkStructure(resume([entry('a', 'English', 'C1')]))).toEqual([]);
  });

  it('rejects placeholder tokens in copy', () => {
    const issues = checkStructure(resume([entry('b', 'German', 'A2')], 'Built undefined systems'));
    expect(issues.some((i) => i.includes('placeholder token'))).toBe(true);
  });

  it('rejects empty employment entries and out-of-order chronology', () => {
    const doc = {
      letter,
      resume: {
        name: 'Alex Morgan',
        headline: 'Full-Stack Engineer',
        summary: 'Engineer',
        summaryLocked: false,
        summaryFactIds: ['e1'],
        contact: [],
        photoAssetId: '',
        sections: [
          {
            id: 'employment',
            title: 'Experience',
            entries: [
              {
                ...entry('e1', 'Full-stack Developer', ''),
                subheading: 'Beta Labs',
                meta: 'Remote · Jul 2022 – Aug 2023',
                bullets: [{ id: 'b1', text: 'Built REST APIs.', sourceFactIds: ['e1'], locked: false }],
              },
              {
                ...entry('e2', 'Full Stack Engineer', ''),
                subheading: 'Acme GmbH',
                meta: 'Remote · Feb 2024 – Sep 2025',
                bullets: [],
              },
            ],
          },
          { id: 'language', title: 'Languages', entries: [entry('l1', 'German', 'A2')] },
        ],
      },
    } as never;
    const issues = checkStructure(doc);
    expect(issues.some((i) => i.includes('empty employment entry'))).toBe(true);
    expect(issues.some((i) => i.includes('reverse-chronological order'))).toBe(true);
  });
});

describe('checkEvidence & credibility guards', () => {
  const facts = [
    {
      id: 'emp-1',
      category: 'employment',
      label: 'Full Stack Engineer',
      organization: 'Acme GmbH',
      location: 'Remote',
      startDate: '2024-02',
      endDate: '2025-09',
      description: 'Built Django and Next.js systems.',
      bullets: [],
      skills: ['Python', 'Django', 'Next.js'],
      confirmed: true,
      scope: 'career',
      source: 'test',
      tags: [],
      applicationId: '',
    },
    {
      id: 'light-k8s',
      category: 'skill',
      label: 'Kubernetes (hands-on, light)',
      organization: '',
      location: '',
      startDate: '',
      endDate: '',
      description: 'Light exposure.',
      bullets: [],
      skills: ['Kubernetes'],
      confirmed: true,
      scope: 'career',
      source: 'test',
      tags: [],
      applicationId: '',
    },
  ] as never[];

  it('rejects phantom skills and light facts in headline, summary, and Core Skills', () => {
    const draft = {
      resume: {
        name: 'Alex Morgan',
        headline: 'Full-Stack Engineer · Python, AWS Lambda, Vue',
        summary: 'Engineer working with Terraform and Kubernetes.',
        summaryLocked: false,
        summaryFactIds: ['emp-1', 'light-k8s'],
        contact: [],
        photoAssetId: '',
        sections: [
          {
            id: 'employment',
            title: 'Experience',
            entries: [
              {
                ...entry('emp-1', 'Full Stack Engineer', ''),
                subheading: 'Acme GmbH',
                meta: 'Remote · Feb 2024 – Sep 2025',
                bullets: [
                  {
                    id: 'b1',
                    text: 'Built a Django REST API and Next.js dashboard.',
                    sourceFactIds: ['emp-1'],
                    locked: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'skill',
            title: 'Technical Skills',
            entries: [
              {
                ...entry('s-core', 'Core Skills', 'Python, Django, Kubernetes, Kafka'),
                sourceFactIds: ['emp-1', 'light-k8s'],
              },
            ],
          },
        ],
      },
    } as never;

    const issues = checkEvidence(draft, facts);
    expect(issues.some((i) => i.includes('summary: cites light skill fact'))).toBe(true);
    expect(issues.some((i) => i.includes('Core Skills cites light skill fact'))).toBe(true);
    expect(issues.some((i) => i.includes('phantom skill "AWS Lambda"'))).toBe(true);
    expect(issues.some((i) => i.includes('phantom skill "Vue"'))).toBe(true);
    expect(issues.some((i) => i.includes('phantom skill "Terraform"'))).toBe(true);
    expect(issues.some((i) => i.includes('phantom skill "Kafka"'))).toBe(true);
  });

  it('allows backed skills and blocks job-application bot mentions', () => {
    const draft = {
      letter,
      resume: {
        name: 'Alex Morgan',
        headline: 'Full-Stack Engineer · Python, Django, Next.js',
        summary: 'Full-stack engineer building Django and Next.js systems.',
        summaryLocked: false,
        summaryFactIds: ['emp-1'],
        contact: [],
        photoAssetId: '',
        sections: [
          {
            id: 'employment',
            title: 'Experience',
            entries: [
              {
                ...entry('emp-1', 'Full Stack Engineer', ''),
                subheading: 'Acme GmbH',
                meta: 'Remote · Feb 2024 – Sep 2025',
                bullets: [
                  {
                    id: 'b1',
                    text: 'Built a Django REST API and Next.js dashboard.',
                    sourceFactIds: ['emp-1'],
                    locked: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'skill',
            title: 'Technical Skills',
            entries: [{ ...entry('s-core', 'Core Skills', 'Python, Django, Next.js'), sourceFactIds: ['emp-1'] }],
          },
        ],
      },
    } as never;
    expect(checkEvidence(draft, facts)).toEqual([]);

    const botIssues = lintCopy({
      letter,
      resume: {
        ...(draft as { resume: Record<string, unknown> }).resume,
        summary: 'Built Claude Code agent skills for a job-application workflow.',
      },
    } as never);
    expect(botIssues.some((i) => i.includes('job-application'))).toBe(true);
  });

  it('renders clickable project links, inline skill rows, and bold bullet lead-ins in HTML', () => {
    const html = documentHtml(
      {
        resume: {
          name: 'Alex Morgan',
          headline: 'Full-Stack Engineer',
          summary: 'Summary text.',
          summaryLocked: false,
          summaryFactIds: [],
          contact: ['alex@example.com', 'https://github.com/alexmorgan'],
          photoAssetId: '',
          sections: [
            {
              id: 'project',
              title: 'Projects',
              entries: [
                {
                  ...entry('p1', 'Reversible Entity Resolution', ''),
                  subheading: 'Open source · example-project.vercel.app · github.com/alexmorgan/example-project',
                  meta: '2026',
                  bullets: [
                    {
                      id: 'pb1',
                      text: '**Extraction:** Matched quotes with **95% accuracy**.',
                      sourceFactIds: ['p1'],
                      locked: false,
                    },
                  ],
                },
              ],
            },
            {
              id: 'skill',
              title: 'Technical Skills',
              entries: [entry('s1', 'Backend', 'Python, Django, FastAPI')],
            },
          ],
        },
        letter,
        style: { template: 'general-technical', spacing: 'compact', palette: 'navy', pageSize: 'A4', photo: false },
      } as never,
      'cv',
      {
        font: 'Helvetica',
        size: 10.5,
        margin: 40,
        rule: true,
        accent: '#24436a',
        gap: 7,
        line: 1.25,
        nameSize: 26,
      },
    );
    expect(html).toContain('<a href="https://example-project.vercel.app">example-project.vercel.app</a>');
    expect(html).toContain('<a href="https://github.com/alexmorgan/example-project">github.com/alexmorgan/example-project</a>');
    expect(html).toContain('<strong>Extraction:</strong>');
    expect(html).toContain('<p class="skill-row"><strong>Backend:</strong> Python, Django, FastAPI</p>');
  });
});
