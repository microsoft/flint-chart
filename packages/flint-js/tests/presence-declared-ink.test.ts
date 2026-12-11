// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { resolvePresenceInk, parseColor, lightness, mixHex } from '../src/core/theme/presence';

/**
 * Presence scales a full-strength structure ink toward the surface. A house that declares the light
 * grey it samples from its own charts, and calls the grid quiet, means that grey: pulled back again,
 * Material's #e8eaed grid faded to #f5f6f7 on white, past what any house draws.
 */
const depth = (hex: string, surface = '#ffffff') => lightness(parseColor(surface)!) - lightness(parseColor(hex)!);
const resolve = (presence: 'hairline' | 'quiet' | 'full', roleInk: string, surface = '#ffffff') =>
    resolvePresenceInk({ presence, surface, roleInk, foreground: '#212121' })!;

describe('a declared structure ink under a presence', () => {
    it('draws a light ink as declared where it is already as light as the presence asks', () => {
        expect(resolve('quiet', '#e8eaed')).toBe('#e8eaed');
        expect(resolve('quiet', '#eeeeee')).toBe('#eeeeee');
    });

    it('pulls a strong ink back, but no lighter than the presence asks', () => {
        // What each presence asks: its share of the foreground over the surface.
        const asked = depth(mixHex('#ffffff', '#212121', 0.12));
        const drawn = resolve('quiet', '#808080');
        expect(depth(drawn)).toBeLessThan(depth('#808080'));
        expect(depth(drawn)).toBeGreaterThanOrEqual(asked - 0.5);
        // A light ink under a hairline keeps at least a hairline's depth.
        expect(depth(resolve('hairline', '#e8eaed'))).toBeGreaterThanOrEqual(depth(mixHex('#ffffff', '#212121', 0.06)) - 0.5);
    });

    it('draws a full ink as declared', () => {
        expect(resolve('full', '#808080')).toBe('#808080');
    });
});
