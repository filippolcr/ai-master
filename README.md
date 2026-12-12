# AI Master

One AI lesson a day, from how LLMs work to leading AI adoption on a team. Built with [Astro Starlight](https://starlight.astro.build).

Live site: https://filippolcr.github.io/ai-master/ (once GitHub Pages is enabled with source "GitHub Actions").

## Run locally

```bash
npm install
npm run dev      # http://localhost:4321/ai-master/
npm run build
npm run check    # which lesson comes next
```

## How lessons are added

A scheduled Claude task runs every morning, writes the next lesson from [the curriculum](src/content/docs/curriculum.md) and opens a pull request. Review it, ask for changes in the PR, and merge it to publish. Conventions for writing lessons are in [CLAUDE.md](CLAUDE.md).
