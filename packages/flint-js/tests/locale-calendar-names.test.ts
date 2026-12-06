// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect, vi } from 'vitest';
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assembleECharts } from '../src/echarts/assemble';
import { assembleChartjs } from '../src/chartjs/assemble';
import { assemblePlotly } from '../src/plotly/assemble';
import { assembleExcel } from '../src/excel/assemble';
import { assembleImageCharts } from '../src/image-charts/assemble';
import { assembleVegaLite } from '../src';
import { inferOrdinalSortOrder, inferCyclicPlacement } from '../src/core/semantic-types';
import { resolveColorSchemeHint } from '../src/core/field-semantics';
import { onRoundInterval, roundSkip } from '../src/core/label-sequence';
import { selfNamingKind } from '../src/core/self-naming-values';
import { accentsFoldApart, calendarCacheSizes, localeCalendarNames, localeWarnings, resolveLocale } from '../src/core/calendar-names';

/**
 * `options.locale` names the language the chart's data is written in and its reader reads. For
 * now it covers recognising and ordering month and day names: the names of that locale, read from
 * `Intl` at run time, are tried next to the English ones. Unset, Flint reads English only, as
 * before.
 */

// The shuffled month lists of issue #188, and each one in calendar order.
const SHUFFLED: Record<string, string[]> = {
    de: ['Okt', 'Mär', 'Jan', 'Dez', 'Mai', 'Feb', 'Nov', 'Apr', 'Sep', 'Jun', 'Aug', 'Jul'],
    es: ['oct', 'mar', 'ene', 'dic', 'may', 'feb', 'nov', 'abr', 'sept', 'jun', 'ago', 'jul'],
    nl: ['okt', 'mrt', 'jan', 'dec', 'mei', 'feb', 'nov', 'apr', 'sep', 'jun', 'aug', 'jul'],
    ru: ['октябрь', 'март', 'январь', 'декабрь', 'май', 'февраль', 'ноябрь', 'апрель', 'сентябрь', 'июнь', 'август', 'июль'],
    ja: ['10月', '3月', '1月', '12月', '5月', '2月', '11月', '4月', '9月', '6月', '8月', '7月'],
    en: ['Oct', 'Mar', 'Jan', 'Dec', 'May', 'Feb', 'Nov', 'Apr', 'Sep', 'Jun', 'Aug', 'Jul'],
};
const CALENDAR: Record<string, string[]> = {
    de: ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'],
    es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
    nl: ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'],
    ru: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
    ja: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
// What `dev` printed for the repro with no locale (issue #188): unset must keep printing it.
const UNSET: Record<string, string[]> = {
    de: ['Jan', 'Feb', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Nov', 'Okt', 'Mär', 'Dez', 'Mai'],
    es: SHUFFLED.es,
    nl: ['jan', 'feb', 'apr', 'jun', 'jul', 'aug', 'sep', 'nov', 'dec', 'okt', 'mrt', 'mei'],
    ru: SHUFFLED.ru,
    ja: SHUFFLED.ja,
    en: CALENDAR.en,
};

const monthBars = (months: string[], locale?: string) => ({
    data: { values: months.map((month, i) => ({ month, calls: i + 1 })) },
    semantic_types: { month: 'Month', calls: 'Quantity' },
    chart_spec: { chartType: 'Bar Chart', encodings: { x: 'month', y: 'calls' } },
    ...(locale !== undefined ? { options: { locale } } : {}),
}) as any;

const echartsX = (option: any): string[] => [].concat(option.xAxis)[0]['data'];
const vegaLiteX = (spec: any): string[] => spec.encoding?.x?.sort;

describe('options.locale: month order (issue #188 repro)', () => {
    for (const language of Object.keys(SHUFFLED)) {
        it(`${language}: calendar order with locale "${language}" (ECharts and Vega-Lite)`, () => {
            expect(echartsX(assembleECharts(monthBars(SHUFFLED[language], language)))).toEqual(CALENDAR[language]);
            expect(vegaLiteX(assembleVegaLite(monthBars(SHUFFLED[language], language)))).toEqual(CALENDAR[language]);
        });
        it(`${language}: unset locale keeps today's order`, () => {
            expect(echartsX(assembleECharts(monthBars(SHUFFLED[language])))).toEqual(UNSET[language]);
        });
    }

    it('en data comes out the same under every locale, and with none', () => {
        const none = JSON.stringify(assembleECharts(monthBars(SHUFFLED.en)));
        for (const locale of ['en', 'en-GB', 'de', 'nl', 'es', 'ru', 'ja']) {
            expect(echartsX(assembleECharts(monthBars(SHUFFLED.en, locale)))).toEqual(CALENDAR.en);
        }
        // Not only the order: an English chart is the same chart, byte for byte, with `en` set.
        expect(JSON.stringify(assembleECharts(monthBars(SHUFFLED.en, 'en')))).toBe(none);
        expect(JSON.stringify(assembleVegaLite(monthBars(SHUFFLED.en, 'en'))))
            .toBe(JSON.stringify(assembleVegaLite(monthBars(SHUFFLED.en))));
    });
});

describe('inferOrdinalSortOrder with a locale', () => {
    const order = (values: string[], locale?: string, type = 'Month') => inferOrdinalSortOrder(type, values, locale);

    it('reads long names, standalone and in-date forms', () => {
        expect(order(['Oktober', 'März', 'Januar', 'Dezember'], 'de')).toEqual(['Januar', 'März', 'Oktober', 'Dezember']);
        expect(order(['octubre', 'marzo', 'enero', 'septiembre'], 'es')).toEqual(['enero', 'marzo', 'septiembre', 'octubre']);
        expect(order(['oktober', 'maart', 'januari', 'mei'], 'nl')).toEqual(['januari', 'maart', 'mei', 'oktober']);
        // Russian names a month in a date in the genitive (января), on its own in the nominative.
        expect(order(['октября', 'марта', 'января', 'мая'], 'ru')).toEqual(['января', 'марта', 'мая', 'октября']);
        expect(order(['октябрь', 'март', 'январь', 'май'], 'ru')).toEqual(['январь', 'март', 'май', 'октябрь']);
    });

    it('reads short names in both forms, with or without their period', () => {
        // German writes `Sept.` and `Okt.` in a date, `Sep` and `Okt` on their own.
        expect(order(['Okt.', 'Sept.', 'Jan.', 'März'], 'de')).toEqual(['Jan.', 'März', 'Sept.', 'Okt.']);
        expect(order(['Okt', 'Sept', 'Jan', 'Mär'], 'de')).toEqual(['Jan', 'Mär', 'Sept', 'Okt']);
        expect(order(['окт.', 'сент.', 'янв.', 'февр.'], 'ru')).toEqual(['янв.', 'февр.', 'сент.', 'окт.']);
        expect(order(['окт', 'сент', 'янв', 'февр'], 'ru')).toEqual(['янв', 'февр', 'сент', 'окт']);
    });

    it('sorts partial data: only the months present, in calendar order', () => {
        expect(order(['Dez', 'Mär', 'Okt'], 'de')).toEqual(['Mär', 'Okt', 'Dez']);
        expect(order(['12月', '3月'], 'ja')).toEqual(['3月', '12月']);
    });

    it('ignores case, as the English names do', () => {
        expect(order(['OKT', 'mär', 'JAN', 'dez'], 'de')).toEqual(['JAN', 'mär', 'OKT', 'dez']);
        expect(order(['ОКТЯБРЬ', 'Март', 'январь'], 'ru')).toEqual(['январь', 'Март', 'ОКТЯБРЬ']);
    });

    it('a locale whose names share spellings with English sorts all of them, not only the shared ones', () => {
        // Eight of twelve German and Dutch abbreviations are spelled as in English.
        expect(order(SHUFFLED.de, 'de')).toEqual(CALENDAR.de);
        expect(order(SHUFFLED.nl, 'nl')).toEqual(CALENDAR.nl);
        // English data under that locale still reads as English.
        expect(order(SHUFFLED.en, 'de')).toEqual(CALENDAR.en);
        expect(order(['January', 'March', 'May', 'October'].reverse(), 'nl')).toEqual(['January', 'March', 'May', 'October']);
    });

    it('takes the locale tag in any case and with a region', () => {
        expect(order(SHUFFLED.de, 'de-AT')).toEqual(CALENDAR.de);
        expect(order(SHUFFLED.de, 'DE-de')).toEqual(CALENDAR.de);
    });

    it('orders day names Monday first, long and short', () => {
        expect(order(['Sonntag', 'Mittwoch', 'Montag', 'Freitag'], 'de', 'Day')).toEqual(['Montag', 'Mittwoch', 'Freitag', 'Sonntag']);
        expect(order(['So', 'Mi', 'Mo', 'Fr', 'Di'], 'de', 'Day')).toEqual(['Mo', 'Di', 'Mi', 'Fr', 'So']);
        expect(order(['domingo', 'miércoles', 'lunes', 'viernes'], 'es', 'Day')).toEqual(['lunes', 'miércoles', 'viernes', 'domingo']);
        expect(order(['вс', 'ср', 'пн', 'пт'], 'ru', 'Day')).toEqual(['пн', 'ср', 'пт', 'вс']);
        expect(order(['日曜日', '水曜日', '月曜日'], 'ja', 'Day')).toEqual(['月曜日', '水曜日', '日曜日']);
        expect(order(['zo', 'wo', 'ma', 'vr'], 'nl', 'Day')).toEqual(['ma', 'wo', 'vr', 'zo']);
    });

    it('detects months and days in an untyped field too', () => {
        expect(order(SHUFFLED.ru, 'ru', 'Category')).toEqual(CALENDAR.ru);
    });

    it('unset locale gives exactly what it gave before', () => {
        const corpus: Array<[string, string[]]> = [
            ...Object.values(SHUFFLED).map((values) => ['Month', values] as [string, string[]]),
            ['Month', ['January', 'Jan', 'March', 'Feb', 'x']],
            ['Day', ['Sun', 'Mon', 'Sat', 'Wed']],
            ['Day', ['So', 'Mo', 'Mi']],
            ['Category', ['Q3', 'Q1', 'Q2']],
            ['Category', SHUFFLED.de],
        ];
        for (const [type, values] of corpus) {
            expect(inferOrdinalSortOrder(type, values, undefined)).toEqual(inferOrdinalSortOrder(type, values));
        }
    });
});

describe('an invalid or unknown locale', () => {
    it('never throws; Flint reads the names in English, as with no locale', () => {
        for (const locale of ['de_DE', 'not a locale', '', '12', 'x-private']) {
            expect(() => assembleECharts(monthBars(SHUFFLED.de, locale))).not.toThrow();
            expect(echartsX(assembleECharts(monthBars(SHUFFLED.de, locale)))).toEqual(UNSET.de);
            expect(inferOrdinalSortOrder('Month', SHUFFLED.de, locale)).toEqual(inferOrdinalSortOrder('Month', SHUFFLED.de));
        }
        expect(() => assembleECharts(monthBars(SHUFFLED.de, 42 as any))).not.toThrow();
    });

    it('says so in the chart\'s warnings', () => {
        const option = assembleECharts(monthBars(SHUFFLED.de, 'de_DE')) as any;
        expect(option._warnings).toEqual(expect.arrayContaining([
            expect.objectContaining({ code: 'unknown-locale', severity: 'warning' }),
        ]));
        const spec = assembleVegaLite(monthBars(SHUFFLED.de, 'de_DE')) as any;
        expect(JSON.stringify(spec)).toContain('unknown-locale');
        // A valid tag raises nothing.
        expect(JSON.stringify(assembleECharts(monthBars(SHUFFLED.de, 'de')))).not.toContain('unknown-locale');
    });
});

describe('axis thinning reads the locale', () => {
    const de = CALENDAR.de;

    it('thins a German month axis to round months', () => {
        expect(roundSkip('monthOfYear', de, 10, 25)).toBeUndefined();
        expect(roundSkip('monthOfYear', de, 10, 25, 'de')).toEqual({ shown: ['Jan', 'Apr', 'Jul', 'Okt'], spacing: 3 });
        expect(roundSkip('monthOfYear', CALENDAR.ru, 10, 25, 'ru')).toEqual({ shown: ['январь', 'апрель', 'июль', 'октябрь'], spacing: 3 });
        expect(onRoundInterval('monthOfYear', ['Jan', 'Mär'], de, 'de')).toEqual(['Jan', 'Mär', 'Mai', 'Jul', 'Sep', 'Nov']);
    });

    it('thins a day axis in the locale', () => {
        const days = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
        expect(roundSkip('cycle', days, 10, 15)).toBeUndefined();
        expect(roundSkip('cycle', days, 10, 15, 'es')).toEqual({ shown: ['lunes', 'miércoles', 'viernes', 'domingo'], spacing: 2 });
    });

    it('English names thin as before under any locale', () => {
        expect(roundSkip('monthOfYear', CALENDAR.en, 10, 25, 'de')).toEqual(roundSkip('monthOfYear', CALENDAR.en, 10, 25));
    });
});

describe('cyclic colour reads the locale', () => {
    it('places German months at their phase on the wheel', () => {
        expect(inferCyclicPlacement('Month', ['Jan', 'Apr', 'Jul', 'Okt', 'Dez'])).toBeUndefined();
        expect(inferCyclicPlacement('Month', ['Jan', 'Apr', 'Jul', 'Okt', 'Dez'], 'de')?.period).toBe(12);

        const range = (months: string[], locale?: string) => (assembleVegaLite({
            data: { values: months.map((m, i) => ({ m, x: i, y: i * 2 })) },
            semantic_types: { m: 'Month', x: 'Quantity', y: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color: 'm' } },
            ...(locale ? { options: { locale } } : {}),
        }) as any).encoding?.color?.scale?.range;
        expect(range(['Jan', 'Apr', 'Jul', 'Okt', 'Dez'], 'de')).toEqual(range(['Jan', 'Apr', 'Jul', 'Oct', 'Dec']));
        expect(range(['январь', 'апрель', 'июль', 'октябрь', 'декабрь'], 'ru')).toEqual(range(['Jan', 'Apr', 'Jul', 'Oct', 'Dec']));
    });

    it('gives two spellings of one month its one phase', () => {
        const range = (months: string[], locale?: string) => (assembleVegaLite({
            data: { values: months.map((m, i) => ({ m, x: i, y: i * 2 })) },
            semantic_types: { m: 'Month', x: 'Quantity', y: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color: 'm' } },
            ...(locale ? { options: { locale } } : {}),
        }) as any).encoding?.color?.scale?.range;
        const [jan, apr, jul, oct] = range(['Jan', 'Apr', 'Jul', 'Oct']);
        expect(range(['Jan', 'Januar', 'Apr', 'Jul', 'Okt'], 'de')).toEqual([jan, jan, apr, jul, oct]);
        expect(range(['Januar', 'Jan', 'JAN', 'April', 'Juli', 'Okt.'], 'de')).toEqual([jan, jan, jan, apr, jul, oct]);
        expect(resolveColorSchemeHint('Month', { semanticType: 'Month' }, ['Jan', 'Januar', 'Apr', 'Jul', 'Okt'], 'de').type).toBe('cyclic');
    });

    it('keeps an arc that does not wrap the year categorical', () => {
        const arc = ['Jan', 'Feb', 'Mär', 'Apr'];
        expect(resolveColorSchemeHint('Month', { semanticType: 'Month' }, arc, 'de').type).toBe('categorical');
        expect(resolveColorSchemeHint('Month', { semanticType: 'Month' }, ['Jan', 'Apr', 'Jul', 'Okt'], 'de').type).toBe('cyclic');
    });
});

describe('self-naming values read the locale', () => {
    it('knows German, Russian and Japanese months and days as months and days', () => {
        expect(selfNamingKind(CALENDAR.de)).toBeUndefined();
        expect(selfNamingKind(CALENDAR.de, 'de')).toBe('month');
        expect(selfNamingKind(CALENDAR.ru, 'ru')).toBe('month');
        expect(selfNamingKind(CALENDAR.ja, 'ja')).toBe('month');
        expect(selfNamingKind(['Montag', 'Dienstag', 'Sonntag'], 'de')).toBe('weekday');
        expect(selfNamingKind(CALENDAR.en, 'de')).toBe('month');
    });
});

describe('names are read in the Gregorian calendar', () => {
    it('fa and ps: Gregorian month names, not Persian ones on Gregorian places', () => {
        // Both default to the Persian calendar in `Intl`; data in a Gregorian chart names Gregorian months.
        expect(inferOrdinalSortOrder('Month', ['مارس', 'ژانویه', 'دسامبر', 'فوریه'], 'fa'))
            .toEqual(['ژانویه', 'فوریه', 'مارس', 'دسامبر']);
        expect(inferOrdinalSortOrder('Month', ['مارچ', 'جنوري', 'دسمبر'], 'ps')).toEqual(['جنوري', 'مارچ', 'دسمبر']);
    });
});

/**
 * `script` (ES module source importing from `src/`) run in a child Node process: an abort of V8
 * there ends the child, not the test runner, and fails the test with the child's exit status.
 */
async function runInChild(script: string): Promise<{ status: number | null; signal: string | null; stdout: string }> {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const bundle = await build({
        stdin: { contents: script, resolveDir: root, loader: 'ts' },
        bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
    });
    const child = spawnSync(process.execPath, ['--input-type=module', '-'], { input: bundle.outputFiles[0].text, encoding: 'utf8' });
    return { status: child.status, signal: child.signal, stdout: child.stdout };
}

describe('a locale whose month-and-year pattern V8 cannot write as parts', () => {
    // CLDR writes Scottish Gaelic's month and year as `LLL Y`, a week-based year. V8 before
    // v8/v8@0426b0d104 aborts the process in `formatToParts` on that field, past any `catch`
    // (Node has no fix yet: nodejs/node#67076). The reader runs in a child, so a regression
    // fails here instead of ending the run.
    const GAELIC_SHUFFLED = ['Dàmh', 'Màrt', 'Faoi', 'Dùbh', 'Cèit', 'Gearr', 'Samh', 'Gibl', 'Sult', 'Ògmh', 'Lùna', 'Iuch'];
    const GAELIC_CALENDAR = ['Faoi', 'Gearr', 'Màrt', 'Gibl', 'Cèit', 'Ògmh', 'Iuch', 'Lùna', 'Sult', 'Dàmh', 'Samh', 'Dùbh'];

    it.each(['gd', 'gd-GB'])('%s sorts Gaelic months and the process lives', async (locale) => {
        const { status, signal, stdout } = await runInChild(`
            import { inferOrdinalSortOrder } from './src/core/semantic-types';
            import { localeWarnings } from './src/core/calendar-names';
            const values = ${JSON.stringify(GAELIC_SHUFFLED)};
            console.log(JSON.stringify({
                order: inferOrdinalSortOrder('Month', values, ${JSON.stringify(locale)}),
                warnings: localeWarnings(${JSON.stringify(locale)}),
            }));
        `);
        expect({ status, signal }).toEqual({ status: 0, signal: null });
        expect(JSON.parse(stdout)).toEqual({ order: GAELIC_CALENDAR, warnings: [] });
    }, 60_000);
});

describe('a tag with extensions falls back by its parts, never silently', () => {
    it('reads the names of a tag carrying -u- extensions', () => {
        // Extensions say how to format (calendar, digits), not which language: they are dropped.
        expect(inferOrdinalSortOrder('Month', SHUFFLED.de, 'de-DE-u-ca-gregory')).toEqual(CALENDAR.de);
        expect(inferOrdinalSortOrder('Month', SHUFFLED.ja, 'ja-JP-u-ca-japanese')).toEqual(CALENDAR.ja);
        expect(inferOrdinalSortOrder('Month', SHUFFLED.ru, 'ru-RU-u-nu-latn-ca-gregory')).toEqual(CALENDAR.ru);
        expect(localeWarnings('de-DE-u-ca-gregory')).toEqual([]);
    });

    it('warns where an accepted tag yields no names', () => {
        // A runtime that knows the tag but formats every month and day as a bare number (for one
        // tag no other test reads, as names are kept once read).
        // `format` is a getter that returns the bound function; typed here as the property it is.
        const prototype = Intl.DateTimeFormat.prototype as unknown as { format: unknown };
        const format = vi.spyOn(prototype, 'format', 'get').mockReturnValue(() => '7');
        const parts = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts')
            .mockReturnValue([{ type: 'month', value: '7' }, { type: 'weekday', value: '7' }]);
        try {
            expect(localeWarnings('gl')).toEqual([expect.objectContaining({ code: 'locale-names-unavailable', severity: 'warning' })]);
            expect(inferOrdinalSortOrder('Month', ['mar', 'xan', 'feb'], 'gl')).toEqual(inferOrdinalSortOrder('Month', ['mar', 'xan', 'feb']));
        } finally {
            format.mockRestore();
            parts.mockRestore();
        }
    });
});

describe('what is kept between charts is bounded', () => {
    it('keeps at most 64 tags, however many a host sends', () => {
        // Every spelling a host sends is a key of its own; every tag below is valid and reads German.
        for (let i = 0; i < 300; i++) resolveLocale(`de-x-r${i}`);
        for (let i = 0; i < 100; i++) expect(localeCalendarNames(`de-x-n${i}`)).toBeDefined();
        const sizes = calendarCacheSizes();
        expect(sizes.resolved).toBeLessThanOrEqual(64);
        expect(sizes.names).toBeLessThanOrEqual(64);
        // A tag pushed out is read again when it returns.
        expect(localeCalendarNames('de-x-n0')?.months.get('okt')).toBe(9);
    });
});

describe('every form Intl gives a name is read', () => {
    it('el: the nominative month names, which Intl gives only next to a year', () => {
        expect(inferOrdinalSortOrder('Month', ['Οκτώβριος', 'Μάρτιος', 'Ιανουάριος'], 'el')).toEqual(['Ιανουάριος', 'Μάρτιος', 'Οκτώβριος']);
        // The genitive, which Intl gives on its own and in a date, still reads.
        expect(inferOrdinalSortOrder('Month', ['Οκτωβρίου', 'Μαρτίου', 'Ιανουαρίου'], 'el')).toEqual(['Ιανουαρίου', 'Μαρτίου', 'Οκτωβρίου']);
    });

    it('fi: the day names of a date (maanantaina), which Intl gives next to a day number', () => {
        expect(inferOrdinalSortOrder('Day', ['sunnuntaina', 'maanantaina', 'keskiviikkona'], 'fi')).toEqual(['maanantaina', 'keskiviikkona', 'sunnuntaina']);
        expect(inferOrdinalSortOrder('Day', ['sunnuntai', 'maanantai', 'keskiviikko'], 'fi')).toEqual(['maanantai', 'keskiviikko', 'sunnuntai']);
    });

    it('a part that is a number in any script is not a name, and the names beside it are kept', () => {
        // lt and bg write short months as `01`; dz writes one next to a year as Tibetan `༡`.
        for (const locale of ['lt', 'bg', 'dz']) {
            const names = localeCalendarNames(locale)!;
            expect([...names.months.keys()].filter((key) => /^\p{Nd}+$/u.test(key))).toEqual([]);
            expect(names.months.size).toBeGreaterThanOrEqual(12);
        }
        expect(inferOrdinalSortOrder('Month', ['spalio', 'kovas', 'sausis'], 'lt')).toEqual(['sausis', 'kovas', 'spalio']);
    });
});

describe('names are matched in the case and accents of their language', () => {
    it('tr and az: capital I and İ fold to ı and i', () => {
        expect(inferOrdinalSortOrder('Month', ['KASIM', 'OCAK', 'NİSAN'], 'tr')).toEqual(['OCAK', 'NİSAN', 'KASIM']);
        expect(inferOrdinalSortOrder('Day', ['SALI', 'PAZARTESİ', 'CUMA'], 'tr', )).toEqual(['PAZARTESİ', 'SALI', 'CUMA']);
        expect(inferOrdinalSortOrder('Month', ['İYUL', 'MART', 'İYUN'], 'az')).toEqual(['MART', 'İYUN', 'İYUL']);
        // Lower case reads as before.
        expect(inferOrdinalSortOrder('Month', ['kasım', 'ocak', 'nisan'], 'tr')).toEqual(['ocak', 'nisan', 'kasım']);
    });

    it('el: capitals, which drop the accents, match the accented names', () => {
        expect(inferOrdinalSortOrder('Month', ['ΟΚΤΩΒΡΙΟΣ', 'ΜΑΡΤΙΟΣ', 'ΙΑΝΟΥΑΡΙΟΣ'], 'el')).toEqual(['ΙΑΝΟΥΑΡΙΟΣ', 'ΜΑΡΤΙΟΣ', 'ΟΚΤΩΒΡΙΟΣ']);
        expect(inferOrdinalSortOrder('Month', ['ΜΑΪΟΥ', 'ΙΑΝΟΥΑΡΙΟΥ', 'ΑΥΓΟΥΣΤΟΥ'], 'el')).toEqual(['ΙΑΝΟΥΑΡΙΟΥ', 'ΜΑΪΟΥ', 'ΑΥΓΟΥΣΤΟΥ']);
        expect(inferOrdinalSortOrder('Day', ['ΚΥΡΙΑΚΗ', 'ΔΕΥΤΕΡΑ', 'ΤΕΤΑΡΤΗ'], 'el')).toEqual(['ΔΕΥΤΕΡΑ', 'ΤΕΤΑΡΤΗ', 'ΚΥΡΙΑΚΗ']);
    });

    it('drops accents only where no two places of the locale fold to one key', () => {
        expect(accentsFoldApart([['Μάρ', 2], ['Μαρ', 2], ['Μάι', 4]])).toBe(true);
        expect(accentsFoldApart([['pé', 0], ['pe', 1]])).toBe(false);
    });

    it('keeps NFC, surrounding space and a closing period', () => {
        expect(inferOrdinalSortOrder('Month', [' Okt. ', 'Ma\u0308rz', 'Jan.'], 'de')).toEqual(['Jan.', 'Ma\u0308rz', ' Okt. ']);
        expect(inferOrdinalSortOrder('Month', ['ΟΚΤ.', 'ΜΑΡ', 'ΙΑΝ.'], 'el')).toEqual(['ΙΑΝ.', 'ΜΑΡ', 'ΟΚΤ.']);
    });
});

describe('an English tag is the same as no locale', () => {
    // Flint's own English sequences are what unset reads; an English tag must not read others
    // (`Intl` English knows `Sept`, and would sort a mix of long and short names on its own).
    const MIXED = ['January', 'Feb', 'March', 'Apr', 'May'];
    const SEPT = ['Sept', 'Oct', 'Aug', 'Nov'];
    for (const locale of ['en', 'en-US', 'en-GB', 'en-AU', 'EN-gb', 'en-US-u-ca-gregory']) {
        it(`${locale}: same order, same chart, no warning`, () => {
            for (const values of [MIXED, SEPT, SHUFFLED.en]) {
                expect(inferOrdinalSortOrder('Month', values, locale)).toEqual(inferOrdinalSortOrder('Month', values));
                expect(inferOrdinalSortOrder('Category', values, locale)).toEqual(inferOrdinalSortOrder('Category', values));
                expect(selfNamingKind(values, locale)).toEqual(selfNamingKind(values));
                expect(JSON.stringify(assembleECharts(monthBars(values, locale)))).toBe(JSON.stringify(assembleECharts(monthBars(values))));
                expect(JSON.stringify(assembleVegaLite(monthBars(values, locale)))).toBe(JSON.stringify(assembleVegaLite(monthBars(values))));
            }
            expect(localeWarnings(locale)).toEqual([]);
        });
    }
});

describe('a name one character long names a month or day only in a field declared one', () => {
    // `金` (Friday, also gold), `木` (Thursday, also tree): ordinary words in an untyped field.
    const WORDS = ['金', '木', '土'];

    it('ja and ko: an untyped field of such words is neither sorted nor named as days', () => {
        expect(inferOrdinalSortOrder('Category', WORDS, 'ja')).toEqual(inferOrdinalSortOrder('Category', WORDS));
        expect(inferOrdinalSortOrder('Category', ['화', '월', '수'], 'ko')).toEqual(inferOrdinalSortOrder('Category', ['화', '월', '수']));
        expect(selfNamingKind(WORDS, 'ja')).toBeUndefined();
        expect(selfNamingKind(['화', '월', '수'], 'ko')).toBeUndefined();
    });

    it('a field declared Day reads them as days', () => {
        expect(inferOrdinalSortOrder('Day', WORDS, 'ja')).toEqual(['木', '金', '土']);
        expect(inferOrdinalSortOrder('Day', ['화', '월', '수'], 'ko')).toEqual(['월', '화', '수']);
        expect(roundSkip('cycle', ['月', '火', '水', '木', '金', '土', '日'], 10, 15, 'ja')).toEqual({ shown: ['月', '水', '金', '日'], spacing: 2 });
    });

    it('longer names are still guessed: ja months and long day names', () => {
        expect(inferOrdinalSortOrder('Category', SHUFFLED.ja, 'ja')).toEqual(CALENDAR.ja);
        expect(selfNamingKind(['金曜日', '月曜日'], 'ja')).toBe('weekday');
    });
});

describe('warnings match the Python port', () => {
    it('the same code for the same tag, on every chart', () => {
        for (const locale of ['de_DE', 'not a locale', 'zz', 42, 'und', 'und-DE', 'und-Latn', 'UND', 'root']) {
            expect(localeWarnings(locale).map((w) => w.code)).toEqual(['unknown-locale']);
            for (let chart = 0; chart < 2; chart++) {
                expect((assembleECharts(monthBars(SHUFFLED.de, locale as any)) as any)._warnings
                    .filter((w: any) => w.code === 'unknown-locale')).toHaveLength(1);
            }
        }
        for (const locale of [undefined, '', 'de', 'de-AT', 'en', 'en-GB', 'ja']) expect(localeWarnings(locale)).toEqual([]);
        expect(localeWarnings('de_DE')[0].message)
            .toBe('options.locale "de_DE" is not a language tag this runtime knows; month and day names are read in English only.');
    });
});

describe('every backend carries the locale warning', () => {
    const BACKENDS: Array<[string, (input: any) => any[] | undefined]> = [
        ['Vega-Lite', (input) => assembleVegaLite(input)._warnings],
        ['ECharts', (input) => assembleECharts(input)._warnings],
        ['Chart.js', (input) => assembleChartjs(input)._warnings],
        ['Plotly', (input) => assemblePlotly(input)._warnings],
        ['Excel', (input) => assembleExcel(input).warnings],
        ['Image-Charts', (input) => assembleImageCharts(input)._warnings],
    ];
    for (const [backend, warningsOf] of BACKENDS) {
        it(`${backend}: unknown-locale where the tag cannot be read, nothing where it can`, () => {
            expect(warningsOf(monthBars(SHUFFLED.de, 'de_DE'))?.filter((w) => w.code === 'unknown-locale')).toHaveLength(1);
            expect((warningsOf(monthBars(SHUFFLED.de, 'de')) ?? []).filter((w) => /locale/.test(w.code))).toEqual([]);
        });
    }
});

describe('the sort order and the colour wheel choose a sequence by one rule', () => {
    // Where the wheel finds a cycle, the sort order runs along that same cycle: both prefer the
    // sequence holding more of the values, and the locale's where they hold as many.
    const CASES: Array<[string, string[], string]> = [
        ['Month', ['Jan', 'Apr', 'Jul', 'Okt', 'Dez'], 'de'],
        ['Month', ['Jan', 'Apr', 'Jul', 'Oct', 'Dec'], 'de'],
        ['Month', ['jan', 'mrt', 'mei', 'okt'], 'nl'],
        ['Month', ['Jan', 'Feb', 'Mar', 'Apr'], 'nl'],
        ['Month', ['ΟΚΤΩΒΡΙΟΣ', 'ΜΑΡΤΙΟΣ', 'ΙΑΝΟΥΑΡΙΟΣ', 'ΙΟΥΛΙΟΣ'], 'el'],
        ['Day', ['So', 'Mi', 'Mo', 'Fr'], 'de'],
        ['Day', ['Sun', 'Wed', 'Mon', 'Fri'], 'de'],
        ['Day', ['金', '月', '水', '日'], 'ja'],
    ];
    for (const [type, values, locale] of CASES) {
        it(`${type} ${values.join(',')} under ${locale}`, () => {
            const cycle = inferCyclicPlacement(type, values, locale)!;
            expect(cycle).toBeDefined();
            const place = (value: string) => cycle.placeOf(value) ?? -1;
            expect(values.every((value) => place(value) >= 0)).toBe(true);
            expect(inferOrdinalSortOrder(type, values, locale)).toEqual([...values].sort((a, b) => place(a) - place(b)));
        });
    }
});
