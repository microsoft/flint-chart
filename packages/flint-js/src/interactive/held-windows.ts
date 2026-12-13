type Row = Readonly<Record<string, unknown>>;

/**
 * What a held window is about. A window on an index axis (dates, places) frames a stretch of
 * things; a window on a value axis frames the values the rows held when it was chosen.
 */
export type WindowAxisRole = 'index' | 'value';

/** The role of a navigable axis by the kind of scale it pans: a time or place axis is an index. */
export function windowAxisRole(type: 'linear' | 'log' | 'time' | 'utc' | 'geo'): WindowAxisRole {
    return type === 'linear' || type === 'log' ? 'value' : 'index';
}

const token = (value: unknown): string => value instanceof Date
    ? `date:${value.getTime()}`
    : `${typeof value}:${String(value)}`;

/** Each identity's encoded values, as one sorted list of tuples per identity. */
function valuesByIdentity(rows: readonly Row[], identity: readonly string[], fields: readonly string[]): Map<string, string> {
    const tuples = new Map<string, string[]>();
    for (const row of rows) {
        const key = identity.map((field) => token(row[field])).join('\u001f');
        const tuple = fields.map((field) => token(row[field])).join('\u001f');
        const list = tuples.get(key);
        if (list) list.push(tuple);
        else tuples.set(key, [tuple]);
    }
    return new Map([...tuples].map(([key, list]) => [key, list.sort().join('\u001e')]));
}

/**
 * Whether `after` continues `before`: every element present on both sides keeps every value it
 * encodes, while elements may be added or dropped. Without an identity, the rows continue only when
 * every earlier row is among the later ones.
 */
export function rowsContinue(
    before: readonly Row[],
    after: readonly Row[],
    identity: readonly string[],
    fields: readonly string[],
): boolean {
    const encoded = [...new Set([...identity, ...fields])];
    if (identity.length === 0) {
        const later = new Map<string, number>();
        for (const row of after) {
            const tuple = encoded.map((field) => token(row[field])).join('\u001f');
            later.set(tuple, (later.get(tuple) ?? 0) + 1);
        }
        return before.every((row) => {
            const tuple = encoded.map((field) => token(row[field])).join('\u001f');
            const count = later.get(tuple) ?? 0;
            if (count === 0) return false;
            later.set(tuple, count - 1);
            return true;
        });
    }
    const earlier = valuesByIdentity(before, identity, encoded);
    const later = valuesByIdentity(after, identity, encoded);
    return [...later].every(([key, values]) => !earlier.has(key) || earlier.get(key) === values);
}

/**
 * Whether a held window stays across a change of rows. It stays only while it lies inside the
 * range the new rows span, and a window on a value axis also only while the rows continue.
 */
export function keepsWindow(roles: readonly WindowAxisRole[], { inside, continues }: { inside: boolean; continues: boolean }): boolean {
    return inside && (continues || roles.every((role) => role === 'index'));
}
