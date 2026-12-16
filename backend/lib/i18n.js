// Language of what the API writes: error messages, report titles and the
// spreadsheets. The English text is the key and i18n/pt-BR.json holds the
// Portuguese, shared with the client so both sides use the same words.
const PT = require("../../i18n/pt-BR.json");

const fill = (text, params = {}) => text.replace(/\{(\w+)\}/g, (match, key) => (key in params ? String(params[key]) : match));

// t("no period starts on {date}", { date }); t.locale formats numbers inside messages.
function translator(lang) {
  const t = (text, params) => fill((lang === "pt-BR" && PT[text]) || text, params);
  t.locale = lang === "pt-BR" ? "pt-BR" : "en-US";
  return t;
}

const english = translator("en");

// The client sends the language on screen in Accept-Language.
const forRequest = (req) => translator(/^pt/i.test(req.get("accept-language") || "") ? "pt-BR" : "en");

module.exports = { english, forRequest };
