import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter quoted equals', () => {
    suiteSetup(async () => {
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });

    test('no spaces around = when value starts with quote', async () => {
        const content = `{  Type =  "MyType" }\n{ Nom = A }\n`;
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
                `{ Type= "MyType" }\n{ Nom= A }\n`
            );
    });
});
