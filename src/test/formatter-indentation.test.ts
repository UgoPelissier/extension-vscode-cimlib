import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter indentation', () => {
    suiteSetup(async () => {
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });

    test('indents based on braces and dedents on closing', async () => {
        const content = `{
Type= "Model"
{ Nom= A }
{ Nom= B }
}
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
        assert.strictEqual(
            formatted,
            `{
  Type= "Model"
  { Nom= A }
  { Nom= B }
}
`
        );
    });
});
