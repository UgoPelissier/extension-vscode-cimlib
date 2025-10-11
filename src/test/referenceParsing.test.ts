import * as assert from 'assert';
import { extractReferences, stripComments } from '../extension';

suite('Reference extraction', () => {
    test('handles multiline ChampSolution blocks without field counts', () => {
        const snippet = `{ ChampSolution= Appartient_Inlet   Normal_Inlet
                        Appartient_Outlet  Normal_Outlet
                        Appartient_BrC     Normal_BrC
                        Appartient_Car     Normal_Car
                        Appartient_Sub     Normal_Sub
}`;
        const processed = stripComments(snippet);
        const refs = extractReferences(processed, /\{ *ChampSolution= *([^}]+)/g);
        const names = refs.map(ref => ref.name);

        assert.deepStrictEqual(names, [
            'Appartient_Inlet',
            'Normal_Inlet',
            'Appartient_Outlet',
            'Normal_Outlet',
            'Appartient_BrC',
            'Normal_BrC',
            'Appartient_Car',
            'Normal_Car',
            'Appartient_Sub',
            'Normal_Sub'
        ]);

        const first = refs[0];
        const last = refs[refs.length - 1];
        assert.strictEqual(first.index, processed.indexOf('Appartient_Inlet'));
        assert.strictEqual(last.index, processed.indexOf('Normal_Sub'));
        assert.strictEqual(first.length, 'Appartient_Inlet'.length);
        assert.strictEqual(last.length, 'Normal_Sub'.length);
    });
});
