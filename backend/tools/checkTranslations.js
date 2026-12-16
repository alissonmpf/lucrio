// Every English text the app shows needs a pt-BR entry in i18n/pt-BR.json, with
// the same {placeholders}, and every entry must still be in use. Texts are found
// by how they are written: t("...") on both sides, UserError("...") and the
// label tables of the API.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const PT = require("../../i18n/pt-BR.json");
const { SOURCES } = require("../core/calculation");
const { STATUS_LABELS } = require("../core/reports");

const ROOT = path.join(__dirname, "..", "..");
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : walk(full);
    return /\.jsx?$/.test(entry.name) ? [full] : [];
  });

const frontend = walk(path.join(ROOT, "frontend", "src"));
const backend = [path.join(ROOT, "backend", "server.js"), ...["core", "lib", "repo"].flatMap((d) => walk(path.join(ROOT, "backend", d)))];
const read = (file) => fs.readFileSync(file, "utf8");

const literal = (prefix) => new RegExp(`${prefix}\\(\\s*(["'])((?:\\\\.|(?!\\1).)*)\\1`, "g");
const TRANSLATED = literal("\\bt");
const ERROR = literal("UserError");
const TABLE = /\b(?:title|label|description|hint):\s*(["'])((?:\\.|(?!\1).)*)\1/g;
const matches = (text, pattern) => [...text.matchAll(pattern)].map((m) => m[2].replace(/\\(.)/g, "$1"));

const needed = new Set([...Object.values(SOURCES), ...Object.values(STATUS_LABELS).filter((s) => !/^[A-Z]{3}$/.test(s))]);
const problems = [];

for (const file of frontend) {
  const text = read(file);
  matches(text, TRANSLATED).forEach((s) => needed.add(s));
  // on screen only t() translates: a bare label would stay in English ("PT" or "%" are not words)
  matches(text, TABLE)
    .filter((s) => /[a-z]/.test(s))
    .forEach((s) => problems.push(`${path.relative(ROOT, file)}: wrap "${s}" in t()`));
  if (/\bt\(\s*`/.test(text)) problems.push(`${path.relative(ROOT, file)}: t() takes a plain string, use {placeholders}`);
}
for (const file of backend) {
  const text = read(file);
  [...matches(text, TRANSLATED), ...matches(text, ERROR)].forEach((s) => needed.add(s));
  if (!file.includes(`${path.sep}repo${path.sep}`)) matches(text, TABLE).forEach((s) => needed.add(s));
  if (/(\bt|UserError)\(\s*`/.test(text)) problems.push(`${path.relative(ROOT, file)}: messages take a plain string, use {placeholders}`);
}

const placeholders = (s) => (s.match(/\{\w+\}/g) || []).sort().join(" ");
for (const text of needed) {
  if (!(text in PT)) problems.push(`missing pt-BR: "${text}"`);
  else if (placeholders(text) !== placeholders(PT[text])) problems.push(`placeholders differ: "${text}"`);
}

const allSource = [...frontend, ...backend].map(read).join("\n");
for (const key of Object.keys(PT)) if (!allSource.includes(key)) problems.push(`unused pt-BR entry: "${key}"`);

assert.deepStrictEqual(problems, [], `\n${problems.join("\n")}`);
console.log(`translations: ${needed.size} texts, all in pt-BR`);
