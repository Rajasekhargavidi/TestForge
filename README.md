# TestForge

A Next.js application repository for a test-engineering product. The current package configuration includes the Anthropic SDK and libraries for working with PDF, Word, Excel, syntax-highlighted code, and image-difference data.

This README documents the verified project stack and local development workflow without assuming unverified product behavior.

## Technology stack

- **Application:** Next.js 16, React 19, TypeScript
- **AI SDK:** Anthropic SDK
- **Document handling:** `mammoth`, `word-extractor`, `pdf-parse`, `xlsx`
- **Image comparison utilities:** `pixelmatch`, `pngjs`
- **UI utilities:** Lucide React, React Syntax Highlighter
- **Styling/build tooling:** Tailwind CSS 4, ESLint 9

## Getting started

### Requirements

- Node.js version compatible with the installed Next.js release
- npm

### Install

```bash
npm install
```

### Configure environment

If using Anthropic-backed functionality, configure the required API key in a local environment file. Never commit API keys or other secrets.

```bash
# .env.local (example key name; confirm the application's code for the exact variable)
ANTHROPIC_API_KEY=your_key_here
```

### Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build |
| `npm start` | Start the production server |
| `npm run lint` | Run ESLint |

## Build overview

```mermaid
flowchart TD
  A[Next.js UI] --> B[Application logic]
  B --> C[Anthropic SDK integration]
  B --> D[Document parsing libraries]
  B --> E[Spreadsheet parsing]
  B --> F[Image comparison utilities]
```

The diagram reflects installed dependencies, not a guarantee that every integration is currently wired into a user-facing workflow.

## Before contributing

1. Install dependencies.
2. Run `npm run lint`.
3. Run `npm run build`.
4. Keep API keys and user documents out of source control.
5. Add tests and usage examples for new workflows.

## Maintainer

[Rajasekhar Gavidi](https://github.com/Rajasekhargavidi) · [LinkedIn](https://www.linkedin.com/in/rajasekhargavidi) · [Portfolio](https://rajasekhar-portfolio-pink.vercel.app/)
