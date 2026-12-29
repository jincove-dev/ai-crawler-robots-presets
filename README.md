# ai-crawler-robots-presets

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Node: >=18](https://img.shields.io/badge/Node-%3E%3D18-brightgreen.svg)
![Dependencies: Zero](https://img.shields.io/badge/Dependencies-Zero-success.svg)

Verified **`robots.txt` presets**, a machine-readable **12-bot AI crawler registry** (`JSON`), starter **`/llms.txt` templates**, and a **zero-dependency Node 18+ CLI** to verify that your site is not accidentally blocking live AI search citations (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`) while opting out of model training (`GPTBot`, `ClaudeBot`, `Google-Extended`).

---

## Why This Repo Exists

Most teams copy a generic "block AI bots" snippet into `robots.txt` and unintentionally erase their pages from **live ChatGPT Search, Claude web search, and Perplexity footnotes**.

Model vendors separate **live search / user-triggered fetches** from **training corpus crawlers** using distinct user-agents. This repository provides clean, RFC 9309-tested presets and a fast CLI check you can drop into CI/CD.

---

## 12-Bot Verified AI Crawler Registry (`data/ai-crawlers.json`)

| User-Agent | Vendor | Role | Affects Live Citations? | Recommended Default | Official Docs |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `OAI-SearchBot` | OpenAI | Search Indexing | **Yes** | `Allow` | [OpenAI Bots](https://platform.openai.com/docs/bots) |
| `ChatGPT-User` | OpenAI | Live User Fetch | **Yes** | `Allow` | [OpenAI Bots](https://platform.openai.com/docs/bots) |
| `GPTBot` | OpenAI | Model Training | No | Policy choice | [OpenAI Bots](https://platform.openai.com/docs/bots) |
| `Claude-SearchBot` | Anthropic | Search Indexing | **Yes** | `Allow` | [Anthropic Crawlers](https://support.anthropic.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web) |
| `Claude-User` | Anthropic | Live User Fetch | **Yes** | `Allow` | [Anthropic Crawlers](https://support.anthropic.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web) |
| `ClaudeBot` | Anthropic | Model Training | No | Policy choice | [Anthropic Crawlers](https://support.anthropic.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web) |
| `PerplexityBot` | Perplexity | Search Indexing | **Yes** | `Allow` | [Perplexity Bots](https://docs.perplexity.ai/guides/bots) |
| `Perplexity-User` | Perplexity | Live User Fetch | **Yes** | `Allow` | [Perplexity Bots](https://docs.perplexity.ai/guides/bots) |
| `Google-Extended` | Google | Model Training | No | Policy choice | [Google Crawlers](https://developers.google.com/search/docs/crawling-indexing/overview-google-crawlers) |
| `Applebot-Extended` | Apple | Model Training | No | Policy choice | [Apple Support](https://support.apple.com/en-us/119829) |
| `CCBot` | Common Crawl | Open Corpus | No | Policy choice | [CCBot](https://commoncrawl.org/ccbot) |
| `Bytespider` | ByteDance | Model Training | No | `Disallow` | [Toutiao](https://zhanzhang.toutiao.com/) |

---

## 4 Ready-to-Use `robots.txt` Presets (`presets/`)

| File | Use Case | Live Search Bots | Training Bots | Key Trade-off |
| :--- | :--- | :---: | :---: | :--- |
| [`presets/allow-search-block-training.txt`](./presets/allow-search-block-training.txt) | **Default / Recommended** | Allowed | Blocked | Keeps live ChatGPT/Claude/Perplexity citations while opting out of training corpora |
| [`presets/allow-all-ai.txt`](./presets/allow-all-ai.txt) | Docs, SaaS & Open Research | Allowed | Allowed (`Bytespider` off) | Maximum brand recall in both live search and future foundation models |
| [`presets/ecommerce-shopify.txt`](./presets/ecommerce-shopify.txt) | DTC / Shopify Storefronts | `/products/`, `/collections/`, `/blogs/` | Blocked | Opens catalog & buying guides for Shopping cards while shielding `/cart` & `/checkout` |
| [`presets/block-all-ai.txt`](./presets/block-all-ai.txt) | Licensed / Paywalled Sites | Blocked | Blocked | Strict opt-out; sacrifices all AI referral & citation traffic |

Starter `/llms.txt` templates are also included under [`templates/`](./templates/) (`llms-saas.txt`, `llms-ecommerce.txt`, `llms-local-business.txt`).

---

## CLI Quickstart (Zero Dependencies, Node 18+)

Audit any live domain's `/robots.txt`, `/llms.txt`, and `/sitemap.xml`:

```bash
node scripts/check-ai-crawlers.mjs https://example.com
```

Check a specific path, output JSON, or fail CI if any live AI search bot is blocked:

```bash
node scripts/check-ai-crawlers.mjs https://example.com --path /pricing --json --strict-search
```

Audit a local `robots.txt` file before deploying:

```bash
node scripts/check-ai-crawlers.mjs --file presets/allow-search-block-training.txt --strict-search
```

### Example Output

```text
AI Crawler Audit — https://example.com/robots.txt (path: /)

Discovery: /robots.txt=200  /llms.txt=FOUND (200)  /sitemap.xml=FOUND (200)

USER-AGENT         VENDOR        ROLE             STATUS   MATCHED RULE
-----------------  ------------  ---------------  -------  -----------------------------
OAI-SearchBot      OpenAI        search indexing  ALLOWED  Allow: / (explicit)
ChatGPT-User       OpenAI        live user fetch  ALLOWED  Allow: / (explicit)
GPTBot             OpenAI        model training   BLOCKED  Disallow: / (explicit)
Claude-SearchBot   Anthropic     search indexing  ALLOWED  Allow: / (explicit)
Claude-User        Anthropic     live user fetch  ALLOWED  Allow: / (explicit)
ClaudeBot          Anthropic     model training   BLOCKED  Disallow: / (explicit)
PerplexityBot      Perplexity    search indexing  ALLOWED  Allow: / (explicit)
Perplexity-User    Perplexity    live user fetch  ALLOWED  Allow: / (explicit)
Google-Extended    Google        model training   BLOCKED  Disallow: / (explicit)
Applebot-Extended  Apple         model training   BLOCKED  Disallow: / (explicit)
CCBot              Common Crawl  common crawl     BLOCKED  Disallow: / (explicit)
Bytespider         ByteDance     model training   BLOCKED  Disallow: / (explicit)

OK: All 6 live AI search & citation bots are allowed.
```

Run the included unit test suite:

```bash
npm test
```

---

## Research Context

From our anonymized empirical study of **53,002 live AI citations** across 11,230 prompt runs and 6 AI engines ([read the full study](https://chatsights.com/blog/ai-search-citation-study-53000-citations)):

- **Engine citation divergence**: ChatGPT cited product and category URLs **4.2× more often** than Gemini (`22.5%` vs `5.3%`), whereas Perplexity sent `94.4%` of owned citations to editorial guides and Q&A pages.
- **Backlink illusion**: **88.8% (`87/98`)** of monitored low-tier guest-post and profile backlink domains earned **zero** direct AI citations.
- **Crawler gating matters**: Clean access for `OAI-SearchBot`, `Claude-SearchBot`, and `PerplexityBot` is a prerequisite before any content or schema optimization can earn live citations.

---

## Free Interactive Browser Tools

Prefer a browser UI with JSON-LD schema inspection and shareable audit links?

- **Live AEO & AI Crawler Grader**: [chatsights.com/aeo-grader](https://chatsights.com/aeo-grader)
- **Interactive `robots.txt` Generator for AI**: [chatsights.com/free-tools/robots-txt-generator-for-ai](https://chatsights.com/free-tools/robots-txt-generator-for-ai)
- **`/llms.txt` Generator**: [chatsights.com/free-tools/llms-txt-generator](https://chatsights.com/free-tools/llms-txt-generator)
- **JSON-LD Schema Markup Generator**: [chatsights.com/free-tools/schema-markup-generator](https://chatsights.com/free-tools/schema-markup-generator)
- **AI Bot Directory**: [chatsights.com/bot-directory](https://chatsights.com/bot-directory)

---

## Contributing & License

Pull requests updating bot user-agents or official vendor documentation URLs are welcome. Please run `npm test` before submitting.

Released under the [MIT License](./LICENSE).
