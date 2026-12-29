#!/usr/bin/env node
/**
 * check-ai-crawlers.mjs — Zero-dependency RFC 9309 robots.txt & AI crawler auditor.
 * Evaluates 12 major AI search, live-fetch, and training crawlers against any live domain or local file.
 *
 * Usage:
 *   node scripts/check-ai-crawlers.mjs https://example.com
 *   node scripts/check-ai-crawlers.mjs https://example.com --path /pricing --json --strict-search
 *   node scripts/check-ai-crawlers.mjs --file presets/allow-search-block-training.txt
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_PATH = path.resolve(__dirname, "..", "data", "ai-crawlers.json");

export function loadRegistry() {
  return JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
}

/**
 * Parse robots.txt into RFC 9309 user-agent groups.
 * Consecutive User-agent lines share the same rule block.
 */
export function parseRobotsTxt(raw) {
  const groups = [];
  let currentAgents = [];
  let currentRules = [];
  let seenRuleInBlock = false;
  const sitemaps = [];

  for (const originalLine of String(raw || "").split(/\r?\n/)) {
    const line = originalLine.split("#")[0].trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;

    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }

    if (field === "user-agent") {
      if (seenRuleInBlock && currentAgents.length > 0) {
        groups.push({ agents: currentAgents, rules: currentRules });
        currentAgents = [];
        currentRules = [];
        seenRuleInBlock = false;
      }
      if (value) currentAgents.push(value.toLowerCase());
      continue;
    }

    if ((field === "allow" || field === "disallow") && currentAgents.length > 0) {
      seenRuleInBlock = true;
      currentRules.push({ directive: field, pattern: value });
    }
  }

  if (currentAgents.length > 0) {
    groups.push({ agents: currentAgents, rules: currentRules });
  }

  return { groups, sitemaps };
}

function matchPattern(pattern, targetPath) {
  if (pattern === "") return false; // Empty Disallow matches nothing per RFC 9309
  const anchoredEnd = pattern.endsWith("$");
  const core = anchoredEnd ? pattern.slice(0, -1) : pattern;
  const escaped = core
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const re = new RegExp(`^${escaped}${anchoredEnd ? "$" : ""}`);
  return re.test(targetPath);
}

/**
 * Evaluate whether a given user-agent is allowed to crawl targetPath.
 * Applies specific-group matching (fallback to *) and longest-match precedence (Allow wins ties).
 */
export function evaluateBot(parsed, userAgent, targetPath = "/") {
  const ua = userAgent.toLowerCase();
  const specificGroups = parsed.groups.filter((g) =>
    g.agents.some((a) => a !== "*" && (ua === a || ua.startsWith(a))),
  );
  const selectedGroups =
    specificGroups.length > 0
      ? specificGroups
      : parsed.groups.filter((g) => g.agents.includes("*"));

  const matchSource = specificGroups.length > 0 ? "explicit" : selectedGroups.length > 0 ? "wildcard" : "none";

  let bestRule = null;
  let bestLen = -1;

  for (const group of selectedGroups) {
    for (const rule of group.rules) {
      if (!rule.pattern) continue;
      if (matchPattern(rule.pattern, targetPath)) {
        const len = rule.pattern.length;
        if (len > bestLen || (len === bestLen && rule.directive === "allow")) {
          bestLen = len;
          bestRule = rule;
        }
      }
    }
  }

  const allowed = !bestRule || bestRule.directive === "allow";
  let status = allowed ? "ALLOWED" : "BLOCKED";

  // Detect partial restriction when root is allowed but disallow rules exist
  if (allowed && selectedGroups.some((g) => g.rules.some((r) => r.directive === "disallow" && r.pattern && r.pattern !== "/"))) {
    const hasNarrowBlock = selectedGroups.some((g) =>
      g.rules.some((r) => r.directive === "disallow" && r.pattern && r.pattern.startsWith("/") && r.pattern !== "/"),
    );
    if (hasNarrowBlock && matchSource === "explicit") {
      status = "RESTRICTED";
    }
  }

  return {
    userAgent,
    status,
    allowed,
    matchSource,
    matchedRule: bestRule ? `${bestRule.directive === "allow" ? "Allow" : "Disallow"}: ${bestRule.pattern}` : "(implicit allow)",
  };
}

async function safeFetch(url) {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: { "User-Agent": "ai-crawler-robots-presets/1.0" },
      signal: AbortSignal.timeout(10000),
    });
    const text = res.ok ? await res.text() : "";
    return { ok: res.ok, status: res.status, url: res.url, text };
  } catch (err) {
    return { ok: false, status: 0, url, text: "", error: err.message };
  }
}

function printHelp() {
  console.log(`Usage:
  node scripts/check-ai-crawlers.mjs <url> [options]
  node scripts/check-ai-crawlers.mjs --file <robots.txt> [options]

Options:
  --path <path>     Target URL path to evaluate (default: /)
  --json            Output machine-readable JSON
  --strict-search   Exit with code 1 if any live search/citation bot is BLOCKED
  --help            Show this help message
`);
}

function parseArgs(argv) {
  const opts = { target: null, file: null, path: "/", json: false, strictSearch: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--strict-search") opts.strictSearch = true;
    else if (arg === "--path" && argv[i + 1]) opts.path = argv[++i];
    else if (arg === "--file" && argv[i + 1]) opts.file = argv[++i];
    else if (!arg.startsWith("-") && !opts.target) opts.target = arg;
  }
  return opts;
}

function formatTable(results) {
  const rows = [
    ["USER-AGENT", "VENDOR", "ROLE", "STATUS", "MATCHED RULE"],
    ...results.map((r) => [
      r.userAgent,
      r.vendor,
      r.category.replace(/_/g, " "),
      r.status,
      `${r.matchedRule} (${r.matchSource})`,
    ]),
  ];
  const widths = rows[0].map((_, col) => Math.max(...rows.map((r) => r[col].length)));
  return rows
    .map((r, idx) => {
      const line = r.map((cell, col) => cell.padEnd(widths[col])).join("  ");
      return idx === 0 ? `${line}\n${widths.map((w) => "-".repeat(w)).join("  ")}` : line;
    })
    .join("\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.target && !opts.file)) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  const registry = loadRegistry();
  let robotsRaw = "";
  let discovery = null;
  let sourceLabel = "";

  if (opts.file) {
    sourceLabel = path.resolve(opts.file);
    robotsRaw = fs.readFileSync(sourceLabel, "utf8");
  } else {
    const origin = new URL(opts.target.startsWith("http") ? opts.target : `https://${opts.target}`).origin;
    sourceLabel = `${origin}/robots.txt`;
    const [robotsRes, llmsRes, sitemapRes] = await Promise.all([
      safeFetch(`${origin}/robots.txt`),
      safeFetch(`${origin}/llms.txt`),
      safeFetch(`${origin}/sitemap.xml`),
    ]);
    robotsRaw = robotsRes.text;
    discovery = {
      robotsTxt: { status: robotsRes.status, found: robotsRes.ok },
      llmsTxt: { status: llmsRes.status, found: llmsRes.ok },
      sitemapXml: { status: sitemapRes.status, found: sitemapRes.ok },
    };
  }

  const parsed = parseRobotsTxt(robotsRaw);
  const results = registry.crawlers.map((crawler) => ({
    ...crawler,
    ...evaluateBot(parsed, crawler.userAgent, opts.path),
  }));

  const blockedSearchBots = results.filter((r) => r.affectsLiveCitations && !r.allowed);
  const report = {
    source: sourceLabel,
    targetPath: opts.path,
    sitemapsInRobots: parsed.sitemaps,
    discovery,
    blockedLiveSearchBots: blockedSearchBots.map((r) => r.userAgent),
    results,
  };

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nAI Crawler Audit — ${sourceLabel} (path: ${opts.path})\n`);
    if (discovery) {
      console.log(
        `Discovery: /robots.txt=${discovery.robotsTxt.status}  /llms.txt=${discovery.llmsTxt.found ? "FOUND" : "MISSING"} (${discovery.llmsTxt.status})  /sitemap.xml=${discovery.sitemapXml.found ? "FOUND" : "MISSING"} (${discovery.sitemapXml.status})\n`,
      );
    }
    console.log(formatTable(results));
    if (blockedSearchBots.length > 0) {
      console.log(
        `\nWARNING: ${blockedSearchBots.length} live AI search/citation bot(s) BLOCKED: ${blockedSearchBots.map((b) => b.userAgent).join(", ")}`,
      );
    } else {
      console.log("\nOK: All 6 live AI search & citation bots are allowed.");
    }
    console.log("Need a browser-based audit with JSON-LD checks? https://chatsights.com/aeo-grader\n");
  }

  if (opts.strictSearch && blockedSearchBots.length > 0) {
    process.exit(1);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error("Audit failed:", err.message);
    process.exit(1);
  });
}
