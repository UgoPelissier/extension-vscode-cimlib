import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter', () => {
    suiteSetup(async () => {
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });
    test('normalizes spacing around equals and braces without touching comments', async () => {
        const content = `// header\n{   NbChampSolution=2 }//inline\n{ChampSolution=  A   B}\n{Nom=  A}\n{  Nom=B } // keep comment\n`;
        const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
        const editor = await vscode.window.showTextDocument(doc);

        const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
            'vscode.executeFormatDocumentProvider',
            doc.uri,
            {}
        );
        assert.ok(edits && edits.length > 0, 'Formatter should return edits');

        await editor.edit(editBuilder => {
            for (const e of edits!) {
                editBuilder.replace(e.range, e.newText);
            }
        });

        const formatted = editor.document.getText();
        assert.strictEqual(
            formatted,
            `// header\n{ NbChampSolution= 2 }//inline\n{ ChampSolution= A B }\n{ Nom= A }\n{ Nom= B } // keep comment\n`
        );
    });
});
