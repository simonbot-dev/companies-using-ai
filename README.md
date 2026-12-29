# Companies using AI: daily public evidence for listed companies

Which listed companies use ChatGPT, Claude or other AI? This repository checks about 2,400 of them every night and keeps the answer, with dates.

**[Look up a company](https://simonbot-dev.github.io/companies-using-ai/)** · **[Download the data](https://simonbot-dev.github.io/companies-using-ai/data/)** · **[What changed](https://simonbot-dev.github.io/companies-using-ai/changes/)**

| File | What is in it |
| --- | --- |
| [`data/companies.csv`](data/companies.csv) | One row per company: ticker, domain, AI vendors, AI crawlers blocked, llms.txt |
| [`data/evidence.csv`](data/evidence.csv) | One row per finding, with the day it was first seen |
| [`data/changes.csv`](data/changes.csv) | Every addition and removal since December 29, 2026 |

## Where it comes from

- **DNS TXT records.** To switch on single sign-on or manage staff accounts, vendors such as OpenAI and Anthropic ask a company to publish a short record on its domain. The record name gives the vendor away. Tokens are never stored.
- **robots.txt.** Which of 18 AI crawlers (GPTBot, ClaudeBot, CCBot and others) a company shuts out of its whole site.
- **llms.txt.** Whether a company publishes this guide for AI models.
- **Company list.** NYSE and Nasdaq listings from the SEC, websites from Wikidata (CC0), plus members of large European and other indexes.

## What it does not prove

A record shows that someone with control of a company's DNS once completed a setup step with a vendor. It does not show a contract, how many people use the product, or whether they still do. A missing record proves even less, because many AI products never need one.

## How it runs

A scheduled function on [Neon](https://neon.com) reads the records and stores every change in Postgres. GitHub Actions fetches the result each morning, commits the CSV files and rebuilds the site. A failed check never overwrites a good one, a finding only counts as gone after three good checks without it, and an implausible export is not published. There are no keys to rotate: GitHub proves its identity to the function with a short-lived token.

| Folder | |
| --- | --- |
| `core/` | Collector, parsers and the export |
| `db/` | Schema and the rules for dating changes |
| `site/` | Static site generator, no dependencies |
| `mcp/` | Server that lets AI assistants query the data |
| `test/` | `npm test` with `TEST_DATABASE_URL` and `TEST_BOOT_URL` pointing at two throwaway databases |

## Licence

Code: MIT. Data: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), please name "AI Footprint" with a link. The font in `site/` is Schibsted Grotesk under the SIL Open Font License. Company and product names belong to their owners. Not affiliated with any company or vendor listed. Nothing here is investment advice.
