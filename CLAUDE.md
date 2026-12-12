# AI Master: lesson site

A static Astro + Starlight site with one AI lesson per day for Felipe, a developer becoming an expert in AI adoption and daily AI usage at work. Deployed to GitHub Pages from `main`.

## Layout

- `src/content/docs/curriculum.md`: the ordered curriculum table. **Source of truth for lesson order.**
- `src/content/docs/lessons/NNN-slug.md`: one file per lesson. `NNN` and `slug` match the curriculum row.
- `scripts/next-lesson.mjs`: `npm run check` prints the next lesson to write (first row with no file).

## Writing the next lesson

1. Run `npm run check` to get the number, slug, title and module.
2. Create `src/content/docs/lessons/NNN-slug.md` with this frontmatter:
   ```yaml
   ---
   title: "NNN · Full title"
   description: One sentence on what the reader learns.
   sidebar:
     order: N        # the lesson number without leading zeros
     label: "NNN · Short title"
   ---
   ```
3. Follow the structure of lesson 001 exactly, in this order:
   - Header line: **Module**, **Time** (30 to 45 min), **You'll need**.
   - `## Why this matters for your job`: 1 short paragraph tied to a developer's real work.
   - `## Explanation`: numbered `###` subsections, plain language, concrete.
   - `## Tutorial`: hands-on steps with runnable code or exact tool steps. Prefer TypeScript/Node for code. Give a no-API-key path when possible.
   - `## Examples from daily work`: a table or 3 to 5 real scenarios.
   - `## Practice`: 1 to 3 tasks.
   - `## Key takeaways`: 4 to 6 bullets.
   - `## Go deeper`: 2 to 4 links, official docs first. Check that each link resolves.
   - Last line: `**Next:** NNN · title of the following lesson`.
4. Accuracy rules: AI moves fast. Search the web for anything version-, model- or price-dependent and use current model IDs and API shapes. For Claude API code, use the official `@anthropic-ai/sdk` and the current default model. Don't invent APIs, flags or numbers. Write for a skilled developer: no hype, no filler.
5. Run `npm run build` and fix any errors before opening the PR.

## Branches and PRs

- One lesson per PR, branch `lesson/NNN-slug`, title `Lesson NNN: Full title`.
- PR body: a summary of the lesson, what Felipe will be able to do after it, the time needed, and a "How to review" note.
- Don't change other lessons in a lesson PR, except fixing the previous lesson's **Next:** line if the curriculum changed.
- If an open lesson PR exists and is not merged yet, still write the next lesson, branching from `main`; lessons are independent files.
