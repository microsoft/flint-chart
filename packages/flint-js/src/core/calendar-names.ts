// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import type { ChartWarning } from './types';

/**
 * Month and day names in the language of `options.locale`, read from `Intl` at run time, so no
 * table of names ships in the bundle. Each month and day is known by every name `Intl` gives it:
 * long and short, standing alone, in a date and next to a year (Russian `январь` and `января`,
 * Greek `Ιανουαρίου` and `Ιανουάριος`, Finnish `maanantai` and `maanantaina`, German `Sep` and
 * `Sept.`, Japanese `1月`). A part `Intl` writes as a number is not a name. Where `Intl` has no name
 * of a width, none is read: Lithuanian and Bulgarian short months are numbers in `Intl` (`01`), so
 * their abbreviations (`saus.`, `яну`), which the Python port reads from babel, are not known here.
 * Matched without regard to case or a closing period. A regional tag also
 * knows the names of its language (`de-AT` writes `Jän`, and German `Jan` is read too). The names
 * are those of the Gregorian calendar, whatever calendar the locale counts in by default.
 *
 * English is not read here: Flint's own English sequences stay as they are, and these names are
 * tried next to them. An English tag (`en`, `en-US`, `en-GB` …) reads nothing more, so a chart is
 * the same with it as unset. Days run Monday first, as the English ones do.
 */
export interface LocaleCalendarNames {
    /** The tag the names were read for, as `Intl` canonicalises it (`de-DE`). */
    locale: string;
    /** Each month's first name (the long name standing alone), January first. */
    monthLabels: string[];
    /** Each day's first name, Monday first. */
    weekdayLabels: string[];
    /** Every name of a month, as a match key (see `calendarKey`), to its place: 0 = January. */
    months: ReadonlyMap<string, number>;
    /** Every name of a day, as a match key, to its place: 0 = Monday. */
    weekdays: ReadonlyMap<string, number>;
    /**
     * `months` and `weekdays` without the names one character long (Japanese `金`, Korean `월`).
     * Such a name is also an ordinary word (`金` is gold), so it names a month or day only in a
     * field declared one (`Month`, `Day`), never in a field whose kind is guessed from its values.
     */
    guessMonths: ReadonlyMap<string, number>;
    guessWeekdays: ReadonlyMap<string, number>;
    /** The match key of a value in this locale: `calendarKey` with the locale's own folding. */
    key: (text: string) => string;
}

/**
 * How a locale folds a name to its match key beyond lower case. `dotlessI`: Turkish and Azeri
 * write the capital of `i` as `İ` and of `ı` as `I`. `accents`: Greek capitals drop the accents
 * their lower case carries (`ΟΚΤΩΒΡΙΟΣ` is `Οκτώβριος`), so accents are ignored, and the final
 * sigma `ς` reads as `σ`.
 */
export interface CalendarFold {
    dotlessI: boolean;
    accents: boolean;
}

const PLAIN: CalendarFold = { dotlessI: false, accents: false };

/**
 * The form a name is matched in: NFC, without surrounding space, lower case (in the locale's
 * casing, see `CalendarFold`), without the period that closes an abbreviation (`Sept.` is `sept`).
 */
export function calendarKey(text: string, fold: CalendarFold = PLAIN): string {
    let key = text.normalize('NFC').trim();
    if (fold.dotlessI) key = key.replace(/I/g, 'ı').replace(/İ/g, 'i');
    key = key.toLowerCase().replace(/\.$/, '');
    if (fold.accents) key = key.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/ς/g, 'σ').normalize('NFC');
    return key;
}

/**
 * Whether `names` (each with its place) keep apart once accents are dropped: no two names of
 * different places fold to one key. Only then does a locale match without regard to accents.
 */
export function accentsFoldApart(names: ReadonlyArray<readonly [string, number]>, fold: CalendarFold = PLAIN): boolean {
    const placeOf = new Map<string, number>();
    for (const [name, place] of names) {
        const key = calendarKey(name, { ...fold, accents: true });
        if (placeOf.has(key) && placeOf.get(key) !== place) return false;
        placeOf.set(key, place);
    }
    return true;
}

/**
 * A map that keeps the `limit` entries last used and forgets the rest: what is read for one tag is
 * kept for the next chart, while a long-running host that sees many tags holds only a few.
 */
class RecentlyUsed<V> {
    private readonly entries = new Map<string, V>();
    private readonly limit: number;

    constructor(limit: number) {
        this.limit = limit;
    }

    get size(): number {
        return this.entries.size;
    }

    /** The value kept for `key`, made by `make` where none is kept. */
    get(key: string, make: (key: string) => V): V {
        const kept = this.entries.has(key);
        const value = kept ? this.entries.get(key) as V : make(key);
        // Re-inserted, the entry moves to the end; the first is the one used longest ago.
        if (kept) this.entries.delete(key);
        this.entries.set(key, value);
        if (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value as string);
        return value;
    }
}

/** How many tags are kept: more than a host's languages, too few to grow with what it is sent. */
const KEPT_TAGS = 64;

/** Each tag a host has given, as it gave it, to its canonical form, or null where it cannot be read. */
const resolved = new RecentlyUsed<string | null>(KEPT_TAGS);

/**
 * The canonical tag for `locale`, or undefined where it is unset, not a BCP 47 tag, or names a
 * language `Intl` here has no dates for. Never throws: a host's typo leaves the chart in English.
 */
export function resolveLocale(locale: unknown): string | undefined {
    if (typeof locale !== 'string' || !locale.trim()) return undefined;
    // Read once per tag: the names of a chart's every value are looked up under it.
    return resolved.get(locale, canonicalTag) ?? undefined;
}

function canonicalTag(locale: string): string | null {
    try {
        const [canonical] = Intl.getCanonicalLocales(locale.trim());
        if (!canonical) return null;
        // `lookup` falls back along the tag (`de-XX` → `de`) and never to the runtime's default
        // locale, which would read an unknown tag as whatever language the machine runs in.
        const [supported] = Intl.DateTimeFormat.supportedLocalesOf([canonical], { localeMatcher: 'lookup' });
        return supported ? canonical : null;
    } catch {
        return null;
    }
}

/**
 * A warning for a locale that is set but whose names are not read; none where it is unset or read.
 * `unknown-locale`: the tag is not BCP 47 or names a language `Intl` here has no dates for.
 * `locale-names-unavailable`: the tag is known, yet no month or day name could be read for it.
 */
export function localeWarnings(locale: unknown): ChartWarning[] {
    if (locale === undefined || locale === null || locale === '') return [];
    const tag = resolveLocale(locale);
    if (tag === undefined) {
        return [{
            severity: 'warning',
            code: 'unknown-locale',
            message: `options.locale ${JSON.stringify(locale)} is not a language tag this runtime knows; month and day names are read in English only.`,
        }];
    }
    if (isEnglish(tag) || localeCalendarNames(tag)) return [];
    return [{
        severity: 'warning',
        code: 'locale-names-unavailable',
        message: `options.locale ${JSON.stringify(locale)} names a language whose month and day names this runtime cannot read; they are read in English only.`,
    }];
}

/** The names read for each canonical tag, or null where none could be read. */
const names = new RecentlyUsed<LocaleCalendarNames | null>(KEPT_TAGS);

/**
 * Whether `tag` is English (`en`, `en-US`, `en-GB` …). English names are Flint's own sequences,
 * which unset reads; an English tag reads exactly those, as unset does, and no names of `Intl`'s.
 * `tag` is canonical, so its language is the subtag before the first hyphen, in lower case.
 */
function isEnglish(tag: string): boolean {
    return tag === 'en' || tag.startsWith('en-');
}

/**
 * The month and day names of `locale`, or undefined where it is unset, English (see `isEnglish`)
 * or cannot be read.
 */
export function localeCalendarNames(locale: string | undefined): LocaleCalendarNames | undefined {
    const tag = resolveLocale(locale);
    if (!tag || isEnglish(tag)) return undefined;
    return names.get(tag, readNames) ?? undefined;
}

/** How many tags each store keeps now (for tests: both stay at or under 64). */
export function calendarCacheSizes(): { resolved: number; names: number } {
    return { resolved: resolved.size, names: names.size };
}

/**
 * `value`, where it is a name and not a bare number: `lt` writes a short month as `01`, `dz` as
 * Tibetan `༡`, and neither is a name a value could be matched by.
 */
function aName(value: string | undefined): string | undefined {
    const text = value?.trim();
    return text && !/^\p{Nd}+\.?$/u.test(text) ? text : undefined;
}

/** The name `parts` of a date give its month or weekday, where it is a name (`ja` gives `3`). */
function nameOf(parts: Intl.DateTimeFormatPart[], type: 'month' | 'weekday'): string | undefined {
    return aName(parts.find((part) => part.type === type)?.value);
}

/**
 * `tag` and the tags it falls back to, most specific first, built from its parts as `Intl.Locale`
 * reads them: `zh-Hant-TW`, `zh-Hant`, `zh`. Extensions (`-u-ca-gregory`) say how to format, not
 * which language, and are dropped; a tag `Intl` has no dates for is passed over.
 */
function tagChain(tag: string): string[] {
    const { baseName, language, script, region } = new Intl.Locale(tag);
    const join = (...parts: Array<string | undefined>) => parts.filter(Boolean).join('-');
    const chain = new Set([baseName, join(language, script, region), join(language, script), language]);
    return [...chain].filter((candidate) => Intl.DateTimeFormat.supportedLocalesOf([candidate], { localeMatcher: 'lookup' }).length > 0);
}

/** The fields of a date a form asks for, which `resolvedOptions` names again where it can write them. */
const DATE_FIELDS = ['weekday', 'year', 'month', 'day'] as const;

/**
 * A format for `options` whose parts can be read, or undefined where reading them would end the
 * process. CLDR writes some patterns with a field V8 cannot map to a part: Scottish Gaelic's
 * month and year is `LLL Y`, a week-based year. V8 before v8/v8@0426b0d104 ("[intl] Handle
 * UDAT_YEAR_WOY_FIELD in IcuDateFieldIdToDateType") aborts in `formatToParts` on such a field,
 * past any `catch`; Node ships no fix yet (nodejs/node#67076). The same field is missing from
 * `resolvedOptions`, so a form whose asked-for field comes back unnamed is not read; the other
 * forms still give the names. Where V8 has the fix, it names the field again, and the form is read.
 * Every `formatToParts` of this file goes through here.
 */
function partsFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat | undefined {
    const format = new Intl.DateTimeFormat(locale, options);
    const resolved = format.resolvedOptions();
    return DATE_FIELDS.every((field) => options[field] === undefined || resolved[field] !== undefined) ? format : undefined;
}

/** `names` without the keys one character long: one letter with any marks on it (`月`, `월`). */
function withoutOneCharacter(names: ReadonlyMap<string, number>): Map<string, number> {
    return new Map([...names].filter(([key]) => [...key.replace(/\p{M}/gu, '')].length > 1));
}

/** The languages whose capital `I` is dotless `ı` in lower case, and `İ` is `i`. */
const DOTLESS_I = new Set(['tr', 'az']);

function readNames(tag: string): LocaleCalendarNames | null {
    try {
        const monthLabels: string[] = [];
        const weekdayLabels: string[] = [];
        // Every name read, with its place, in the order read: the first name to a key keeps it.
        const monthNames: Array<[string, number]> = [];
        const dayNames: Array<[string, number]> = [];
        const add = (into: Array<[string, number]>, name: string | undefined, index: number) => {
            if (name) into.push([name, index]);
        };
        // Gregorian names whatever the locale's own calendar: `fa` counts months in the Persian one
        // and `ar-SA` in the Islamic one, while the data a chart plots names Gregorian months.
        const utc = { timeZone: 'UTC', calendar: 'gregory' } as const;
        // The tag's own names first: where a region and its language disagree, the region's stand.
        for (const [rank, source] of tagChain(tag).entries()) {
            for (const width of ['long', 'short'] as const) {
                // A name standing alone is the whole string (`ja` writes `3月`, as parts `3` and `月`).
                // In a date and next to a year a language may use other forms, which only the month
                // part of those carries: Russian `января` in a date, Greek `Ιανουάριος` next to a year.
                const monthAlone = new Intl.DateTimeFormat(source, { ...utc, month: width });
                const monthForms = [{ day: 'numeric' }, { year: 'numeric' }]
                    .flatMap((extra) => partsFormat(source, { ...utc, month: width, ...extra } as Intl.DateTimeFormatOptions) ?? []);
                for (let month = 0; month < 12; month++) {
                    const date = new Date(Date.UTC(2021, month, 15));
                    const name = aName(monthAlone.format(date));
                    if (rank === 0 && width === 'long') monthLabels.push(name ?? String(month + 1));
                    add(monthNames, name, month);
                    for (const form of monthForms) add(monthNames, nameOf(form.formatToParts(date), 'month'), month);
                }
                // A day in a date may also take another form: Finnish `maanantaina` next to a day number.
                const dayAlone = new Intl.DateTimeFormat(source, { ...utc, weekday: width });
                const dayForms = [{ day: 'numeric' }, { day: 'numeric', month: 'long' }]
                    .flatMap((extra) => partsFormat(source, { ...utc, weekday: width, ...extra } as Intl.DateTimeFormatOptions) ?? []);
                for (let day = 0; day < 7; day++) {
                    // 4 January 2021 was a Monday.
                    const date = new Date(Date.UTC(2021, 0, 4 + day));
                    const name = aName(dayAlone.format(date));
                    if (rank === 0 && width === 'long') weekdayLabels.push(name ?? String(day + 1));
                    add(dayNames, name, day);
                    for (const form of dayForms) add(dayNames, nameOf(form.formatToParts(date), 'weekday'), day);
                }
            }
        }
        // A tag whose every read came back without a name has no names to offer: say so (see
        // `localeWarnings`) rather than return an empty set that reads as English in silence.
        if (monthNames.length === 0 && dayNames.length === 0) return null;
        const dotlessI = DOTLESS_I.has(new Intl.Locale(tag).language);
        const greek = [...monthNames, ...dayNames].some(([name]) => /\p{Script=Greek}/u.test(name));
        const cased: CalendarFold = { dotlessI, accents: false };
        const fold: CalendarFold = {
            dotlessI,
            accents: greek && accentsFoldApart(monthNames, cased) && accentsFoldApart(dayNames, cased),
        };
        const keyed = (found: Array<[string, number]>): Map<string, number> => {
            const byKey = new Map<string, number>();
            for (const [name, index] of found) {
                const key = calendarKey(name, fold);
                if (key && !byKey.has(key)) byKey.set(key, index);
            }
            return byKey;
        };
        const months = keyed(monthNames);
        const weekdays = keyed(dayNames);
        return {
            locale: tag, monthLabels, weekdayLabels, months, weekdays,
            guessMonths: withoutOneCharacter(months), guessWeekdays: withoutOneCharacter(weekdays),
            key: (text) => calendarKey(text, fold),
        };
    } catch {
        return null;
    }
}
