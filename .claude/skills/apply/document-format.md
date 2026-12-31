# Document JSON for `cv applications write`

```json
{
  "reason": "Tailored for <Company> — <Role>",
  "resume": {
    "name": "", "headline": "Backend Engineer · Python, Django, CI/CD",
    "summary": "…", "summaryLocked": false, "summaryFactIds": ["<fact-id>", "…"],
    "contact": ["<email>", "<phone>", "<City, Country>", "https://www.linkedin.com/in/…", "https://github.com/…"],
    "photoAssetId": "",
    "sections": [
      { "id": "employment", "title": "Experience", "entries": [
        { "id": "<employment-fact-id>", "heading": "", "subheading": "", "meta": "", "text": "",
          "sourceFactIds": ["<employment-fact-id>"], "locked": false,
          "bullets": [
            { "id": "acme-1", "text": "…", "sourceFactIds": ["<employment-fact-id>", "<project-fact-id>"], "locked": false }
          ] }
      ] },
      { "id": "project", "title": "Selected Projects", "entries": [
        { "id": "<project-fact-id>", "heading": "Short project name", "subheading": "Context", "meta": "2025", "text": "", "sourceFactIds": ["<project-fact-id>"], "locked": false, "bullets": [] }
      ] },
      { "id": "education", "title": "Education", "entries": [ … ] },
      { "id": "certification", "title": "Certifications", "entries": [ … ] },
      { "id": "skill", "title": "Technical Skills", "entries": [
        { "id": "skills-backend", "heading": "Backend", "subheading": "", "meta": "", "text": "Python, Django, …",
          "sourceFactIds": ["<skill-fact-id>", "<employment-fact-id>"], "locked": false, "bullets": [] }
      ] },
      { "id": "language", "title": "Languages", "entries": [
        { "id": "<english-fact-id>", "heading": "English", "subheading": "", "meta": "", "text": "C1",
          "sourceFactIds": ["<english-fact-id>"], "locked": false, "bullets": [] }
      ] }
    ]
  },
  "letter": {
    "recipient": "<Company>", "subject": "Application: <Role>", "date": "29 September 2026",
    "greeting": "Dear <Company> team,",
    "paragraphs": [ { "id": "p1", "text": "…", "sourceFactIds": ["<fact-id>"], "locked": false } ],
    "signoff": "Kind regards,", "name": ""
  },
  "coverage": [
    { "id": "req-1", "requirement": "…", "status": "supported", "sourceFactIds": ["<fact-id>"], "reason": "…", "eligibility": false }
  ],
  "checks": ["Anything the user must verify before submitting"],
  "style": { "template": "general-technical", "spacing": "compact", "palette": "navy", "pageSize": "A4" }
}
```

Notes:
- Take `contact` from `cv profiles show` (email, phone, location, links).
- `style` controls looks only. Every template exports as a tagged PDF with embedded fonts through headless Chrome, and page counts from `applications write` come from that same renderer (ats-rules.md, "PDF engine").
- Employment, education and certification entries must use the **fact ID as the entry `id`**. The engine overwrites their heading, subheading and meta from the library, so leave those blank.
- Project entries may use a shorter heading than the fact label. Set meta to the year or range.
- Skill rows may use any ID, but must cite the skill or employment facts that support every listed tool.
- Section `id`s control rendering: keep `language` for languages (rendered on one line).
- Every non-empty text needs `sourceFactIds`. The summary cites all facts it draws on.
- Bullet and paragraph IDs just need to be unique within the document.
