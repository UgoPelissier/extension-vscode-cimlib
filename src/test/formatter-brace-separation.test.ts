import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter brace separation', () => {
    suiteSetup(async () => {
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });

    test('separates adjacent braces with spaces', async () => {
        const content = `{A}{B}\n{{ X }}\n{Y}}{Z}\n{ }\n`;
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
    // '} {' between blocks
    assert.match(formatted, /\{ A \} \{ B \}/);
    // For '}}{', ensure there are spaces between the braces
    assert.match(formatted, /\{ Y \} \} \{ Z \}/);
    // already spaced remains unchanged for empty braces
    assert.match(formatted, /\{ \}/);
    });
});
