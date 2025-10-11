import * as assert from 'assert';
import { stripComments, stripLineComment } from '../extension';

suite('Comment helpers', () => {
    test('stripComments preserves layout while removing comment content', () => {
        const input = '{ Modele=Foo }\n// comment with braces { } and equals =\n{ Modele=Bar }\n';
        const processed = stripComments(input);

        assert.strictEqual(processed.length, input.length, 'Processed text should keep original length');
        assert.strictEqual(processed.includes('//'), false, 'Comments should be removed');
        assert.ok(processed.includes('{ Modele=Foo }'), 'Code before comments should remain');
        assert.ok(processed.includes('{ Modele=Bar }'), 'Code after comments should remain');
    });

    test('stripLineComment keeps code portion intact and indices stable', () => {
        const line = '{ Modele=Foo } // comment';
        const processed = stripLineComment(line);

        assert.ok(processed.startsWith('{ Modele=Foo }'), 'Code before comment should remain');
        assert.strictEqual(processed.indexOf('Modele'), line.indexOf('Modele'), 'Identifier position should not shift');
        assert.strictEqual(processed.length, line.length, 'Line length should remain constant');
    });
});
