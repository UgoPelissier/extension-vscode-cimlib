import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter align inner braces on Champ lines', () => {
    suiteSetup(async () => {
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });

    test('aligns inner { across consecutive Champ lines', async () => {
        const content = `
{ Champ= { Type= P0_Scalaire_Par } { Nom= BordElement }       { Data= ValeurItem 1 0 } }
{ Champ= { Type= P1_Scalaire_Par } { Nom= BordNoeud }         { Data= ValeurItem 1 0 } }
{ Champ= { Type= P1_Vecteur_Par }  { Nom= Coordonnees }       { Data= ValeurItem 3 0.0 0.0 0.0 } }
{ Champ= { Type= P1_Vecteur_Par }  { Nom= CoordonneesDiff }   { Data= ValeurItem 3 0.0 0.0 0.0 } }
`;
        const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
        const editor = await vscode.window.showTextDocument(doc);

        const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
            'vscode.executeFormatDocumentProvider',
            doc.uri,
            { insertSpaces: true, tabSize: 2 }
        );
        assert.ok(edits && edits.length > 0, 'Formatter should return edits');

        await editor.edit(editBuilder => {
            for (const e of edits!) {
                editBuilder.replace(e.range, e.newText);
            }
        });

    const formatted = editor.document.getText();
    // Validate that the columns of the first three inner braces match across non-empty lines
    const lines = formatted.trimEnd().split('\n').filter(l => l.trim() !== '');
    const braceColsPerLine = lines.map(l => {
        const positions: number[] = [];
        let idx = l.indexOf('{');
        while (idx !== -1) {
            positions.push(idx);
            idx = l.indexOf('{', idx + 1);
        }
        // Drop the outermost opening brace at index 0
        if (positions[0] === 0) { positions.shift(); }
        return positions;
    });
    // Determine common count to compare (min across lines)
    const common = Math.min(...braceColsPerLine.map(p => p.length));
    assert.ok(common >= 1, 'Expected at least one inner brace');
    for (let k = 0; k < Math.min(common, 3); k++) {
        const cols = braceColsPerLine.map(p => p[k]);
        assert.ok(cols.every(c => c === cols[0] && c > 0), `Inner brace ${k + 1} should align across lines`);
    }
    });
});
