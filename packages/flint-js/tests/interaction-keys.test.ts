import { describe, expect, it } from 'vitest';
import { valueNames } from '../src/core/interaction-semantics';

describe('identity names', () => {
    it('names identity columns as a mark\'s value reports them', () => {
        expect(valueNames(['__flintCalendarWeek', '__flintCalendarDate', 'Region'], {
            week: '__flintCalendarWeek', Day: '__flintCalendarDate',
        })).toEqual(['week', 'Day', 'Region']);
        expect(valueNames(['__bin_start', '__bin_end'], { range: { start: '__bin_start', end: '__bin_end' } })).toEqual(['range']);
        expect(valueNames(['Region'], undefined)).toEqual(['Region']);
    });
});
