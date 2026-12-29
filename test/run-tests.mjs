import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { evaluateBot, loadRegistry, parseRobotsTxt } from "../scripts/check-ai-crawlers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

test("registry contains 12 unique bots with required metadata", () => {
  const reg = loadRegistry();
  assert.equal(reg.crawlers.length, 12);
  const seen = new Set();
  for (const c of reg.crawlers) {
    assert.ok(c.userAgent && !seen.has(c.userAgent), `Duplicate or missing ${c.userAgent}`);
    seen.add(c.userAgent);
    assert.ok(c.vendor && c.category && c.docsUrl.startsWith("https://"));
    assert.equal(typeof c.affectsLiveCitations, "boolean");
  }
});

test("RFC 9309 longest-match precedence and Allow tie-break", () => {
  const parsed = parseRobotsTxt(`
User-agent: OAI-SearchBot
Disallow: /
Allow: /blog/
Disallow: /blog/private/
Allow: /blog/private/public-note
`);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/").allowed, false);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/blog/guide").allowed, true);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/blog/private/doc").allowed, false);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/blog/private/public-note").allowed, true);
});

test("wildcard fallback applies only when specific bot group is absent", () => {
  const parsed = parseRobotsTxt(`
User-agent: *
Disallow: /

User-agent: PerplexityBot
Allow: /
`);
  assert.equal(evaluateBot(parsed, "PerplexityBot", "/").allowed, true);
  assert.equal(evaluateBot(parsed, "PerplexityBot", "/").matchSource, "explicit");
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/").allowed, false);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/").matchSource, "wildcard");
});

test("preset allow-search-block-training separates search from training cleanly", () => {
  const raw = fs.readFileSync(path.join(ROOT, "presets/allow-search-block-training.txt"), "utf8");
  const parsed = parseRobotsTxt(raw);
  const reg = loadRegistry();
  for (const bot of reg.crawlers) {
    const res = evaluateBot(parsed, bot.userAgent, "/");
    if (bot.affectsLiveCitations) {
      assert.equal(res.allowed, true, `Expected ${bot.userAgent} allowed`);
    } else {
      assert.equal(res.allowed, false, `Expected ${bot.userAgent} blocked`);
    }
  }
});

test("preset ecommerce-shopify allows catalog & blog while blocking checkout", () => {
  const raw = fs.readFileSync(path.join(ROOT, "presets/ecommerce-shopify.txt"), "utf8");
  const parsed = parseRobotsTxt(raw);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/products/widget").allowed, true);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/collections/all").allowed, true);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/checkout").allowed, false);
  assert.equal(evaluateBot(parsed, "OAI-SearchBot", "/cart").allowed, false);
  assert.equal(evaluateBot(parsed, "GPTBot", "/products/widget").allowed, false);
});

test("preset block-all-ai blocks all 12 bots while allow-all-ai opens live search", () => {
  const blockAll = parseRobotsTxt(fs.readFileSync(path.join(ROOT, "presets/block-all-ai.txt"), "utf8"));
  const allowAll = parseRobotsTxt(fs.readFileSync(path.join(ROOT, "presets/allow-all-ai.txt"), "utf8"));
  for (const bot of loadRegistry().crawlers) {
    assert.equal(evaluateBot(blockAll, bot.userAgent, "/").allowed, false);
    if (bot.affectsLiveCitations) {
      assert.equal(evaluateBot(allowAll, bot.userAgent, "/").allowed, true);
    }
  }
});

test("CLI --file --json --strict-search runs cleanly and enforces exit codes", () => {
  const out = execFileSync("node", [
    path.join(ROOT, "scripts/check-ai-crawlers.mjs"),
    "--file",
    path.join(ROOT, "presets/allow-search-block-training.txt"),
    "--json",
    "--strict-search",
  ]);
  const parsed = JSON.parse(out.toString());
  assert.equal(parsed.blockedLiveSearchBots.length, 0);
  assert.equal(parsed.results.length, 12);

  let exitedNonZero = false;
  try {
    execFileSync("node", [
      path.join(ROOT, "scripts/check-ai-crawlers.mjs"),
      "--file",
      path.join(ROOT, "presets/block-all-ai.txt"),
      "--strict-search",
    ], { stdio: "pipe" });
  } catch (err) {
    exitedNonZero = err.status === 1;
  }
  assert.equal(exitedNonZero, true, "Expected --strict-search to exit 1 on block-all-ai preset");
});

console.log(`\nAll ${passed} tests passed.`);
