import * as assert from 'assert';
import { maskStringsAndNumbers } from '../extension';

suite('Scientific notation handling', () => {
    test('does not treat exponent as identifier', () => {
        const rhs = '1.333e3 + 2E-2 + .5e+10 + 42';
        const masked = maskStringsAndNumbers(rhs);
        // After masking, scanning identifiers should find none
        const ids = Array.from(masked.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)).map(m => m[0]);
        assert.deepStrictEqual(ids, []);
    });

    test('keeps T2 as an identifier next to numbers', () => {
        const rhs = 'T2 + 1.0e-3 * (T2 - 1)';
        const masked = maskStringsAndNumbers(rhs);
        const ids = Array.from(masked.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)).map(m => m[0]);
        // T2 should be found twice
        assert.deepStrictEqual(ids.filter(x => x === 'T2').length, 2);
    });
});
