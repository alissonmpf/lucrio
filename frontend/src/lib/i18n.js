import { createElement, Fragment } from "react";
import pt from "../../../i18n/pt-BR.json";

// Interface language. The English text is the key and i18n/pt-BR.json holds the
// Portuguese, shared with the API so screens, messages and spreadsheets use the
// same words. Switching reloads the page, so labels defined at module level can
// call t() too.
const KEY = "lucrio.lang";

export const LANGUAGES = [
  { code: "pt-BR", label: "PT", name: "Português" },
  { code: "en", label: "EN", name: "English" },
];

export const lang = localStorage.getItem(KEY) === "en" ? "en" : "pt-BR";
export const locale = lang === "en" ? "en-US" : "pt-BR";
document.documentElement.lang = lang;

const dictionary = lang === "pt-BR" ? pt : {};

// t("{n} invoice(s)", { n: 3 }). A React element as a parameter gives back a
// fragment, for a bold word inside a sentence.
export function t(text, params) {
  const template = dictionary[text] ?? text;
  if (!params) return template;
  const parts = template.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? params[part] : part));
  return parts.some((p) => typeof p === "object") ? createElement(Fragment, null, ...parts) : parts.join("");
}

export function setLang(code) {
  localStorage.setItem(KEY, code);
  window.location.reload();
}
