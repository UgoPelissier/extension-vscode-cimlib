import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter collapses multi-line Champ blocks', () => {
    suiteSetup(async () => {
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });

    test('collapses Champ block to one line', async () => {
        const content = `
{ Champ=
  { Type= P1_Vecteur_Par }
  { Nom= Coordonnees }
  { Data= ValeurItem 3 0.0 0.0 0.0 }
}
`;
        const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
        const editor = await vscode.window.showTextDocument(doc);

        const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
            'vscode.executeFormatDocumentProvider',
            doc.uri,
            { insertSpaces: true, tabSize: 2 }
        );
        if (edits && edits.length) {
            await editor.edit(editBuilder => {
                for (const e of edits!) {
                    editBuilder.replace(e.range, e.newText);
                }
            });
        }

        const formatted = editor.document.getText().trim();
        const lines = formatted.split('\n').filter(l => l.trim() !== '');
        assert.strictEqual(lines.length, 1, 'Champ block should collapse to one line');
        assert.ok(/\{\s*Champ=\s*\{\s*Type=\s*P1_Vecteur_Par\s*\}\s*\{\s*Nom=\s*Coordonnees\s*\}\s*\{\s*Data=\s*ValeurItem/.test(lines[0]), 'Collapsed line should include Type, Nom, and Data blocks');
    });

    test('does not collapse when inner comments exist', async () => {
        const content = `
{ Champ=
  { Type= P1_Vecteur_Par } // comment
  { Nom= Coordonnees }
  { Data= ValeurItem 3 0.0 0.0 0.0 }
}
`;
        const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
        const editor = await vscode.window.showTextDocument(doc);

        const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
            'vscode.executeFormatDocumentProvider',
            doc.uri,
            { insertSpaces: true, tabSize: 2 }
        );
        if (edits && edits.length) {
            await editor.edit(editBuilder => {
                for (const e of edits!) {
                    editBuilder.replace(e.range, e.newText);
                }
            });
        }

        const formatted = editor.document.getText().trim();
        const lines = formatted.split('\n').filter(l => l.trim() !== '');
        assert.ok(lines.length > 1, 'Champ block should not collapse if it has inner comments');
    });
});
