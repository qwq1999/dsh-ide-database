/**
 * Framework-agnostic internationalization core.
 *
 * - Chinese source strings are translation keys. Chinese is the built-in
 *   default, so the entire existing UI (and its tests) is unchanged until a
 *   language is explicitly selected.
 * - No navigator sniffing: an English browser must never silently flip a
 *   long-standing Chinese interface.
 * - Languages are registered in src/shared/locales/index.ts. Adding another
 *   language means adding one dictionary plus one registry entry; no UI code
 *   needs to know how many languages exist.
 */
import { builtinLocales } from './locales/index.js';
export const DEFAULT_LOCALE = 'zh';
const definitions = new Map([
    [DEFAULT_LOCALE, { label: '中文', dictionary: {} }],
]);
/** Register (or replace) a locale. Safe to call repeatedly. */
export function registerLocale(locale, definition) {
    if (locale.trim() === '')
        return;
    definitions.set(locale, definition);
}
/** Alias kept for code that only has a dictionary to register. */
export function registerTranslations(locale, dictionary) {
    registerLocale(locale, { label: locale, dictionary });
}
export function isLocale(value) {
    return typeof value === 'string' && definitions.has(value);
}
/** Preferred name for the supported-locale check used by the client. */
export const isSupportedLocale = isLocale;
export function normalizeLocale(value) {
    return isLocale(value) ? value : DEFAULT_LOCALE;
}
/** Ordered list for language pickers; Chinese is always first. */
export function getSupportedLocales() {
    return [...definitions.entries()].map(([locale, definition]) => ({
        locale,
        label: definition.label,
    }));
}
let currentLocale = DEFAULT_LOCALE;
const listeners = new Set();
export function getLocale() {
    return currentLocale;
}
/** Stable identity; suitable as a useSyncExternalStore server snapshot. */
export function getLocaleSnapshot() {
    return currentLocale;
}
export function setLocale(next) {
    const normalized = normalizeLocale(next);
    if (normalized === currentLocale)
        return;
    currentLocale = normalized;
    for (const listener of [...listeners])
        listener();
}
export function subscribeLocale(listener) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
export function interpolate(text, params) {
    if (params === undefined)
        return text;
    let result = text;
    for (const [name, value] of Object.entries(params)) {
        result = result.split('{' + name + '}').join(String(value));
    }
    return result;
}
/** Translate a Chinese source string into the active locale. */
export function translate(key, params, locale = currentLocale) {
    if (locale === DEFAULT_LOCALE)
        return interpolate(key, params);
    const found = definitions.get(locale)?.dictionary[key];
    return interpolate(found ?? key, params);
}
/** Short alias used throughout the UI. */
export function t(key, params) {
    return translate(key, params);
}
function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
const messagePatternCache = new Map();
function messagePatterns(locale) {
    const cached = messagePatternCache.get(locale);
    if (cached !== undefined)
        return cached;
    const dictionary = definitions.get(locale)?.dictionary ?? {};
    const compiled = Object.keys(dictionary)
        .filter((key) => /\{p\d+\}/.test(key))
        .sort((a, b) => b.length - a.length)
        .map((key) => {
        const params = [];
        let source = '^';
        let last = 0;
        const placeholder = /\{p(\d+)\}/g;
        let match;
        while ((match = placeholder.exec(key)) !== null) {
            source += escapeRegExp(key.slice(last, match.index));
            params.push('p' + match[1]);
            source += '(.+?)';
            last = match.index + match[0].length;
        }
        source += escapeRegExp(key.slice(last)) + '$';
        return { key, pattern: new RegExp(source), params };
    });
    messagePatternCache.set(locale, compiled);
    return compiled;
}
/** Translate a message that may be a host-side template with substituted values. */
export function translateMessage(message, locale = currentLocale) {
    const direct = translate(message, undefined, locale);
    if (direct !== message)
        return direct;
    if (!/[\u3400-\u9fff]/.test(message))
        return message;
    for (const { key, pattern, params } of messagePatterns(locale)) {
        const match = pattern.exec(message);
        if (match === null)
            continue;
        const values = {};
        params.forEach((name, index) => {
            values[name] = match[index + 1];
        });
        const result = translate(key, values, locale);
        if (result !== key)
            return result;
    }
    return message;
}
/** Build a map whose values are translated on access, not at import time. */
export function localizedRecord(source) {
    const result = {};
    for (const key of Object.keys(source)) {
        Object.defineProperty(result, key, {
            enumerable: true,
            configurable: true,
            get: () => t(source[key]),
        });
    }
    return result;
}
for (const [locale, definition] of Object.entries(builtinLocales)) {
    registerLocale(locale, definition);
}
//# sourceMappingURL=i18n.js.map