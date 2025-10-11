import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter comparators', () => {
  suiteSetup(async () => {
    const ctx: any = { subscriptions: [] };
    await activate(ctx);
  });

  test('does not split >= inside Expr', async () => {
    const content = `{
{ Type= Expression }
{ Vars=
}
{ Expr=
  { ARI= (x[2]>= -5.0)*BN - AS }
}
}`;
    const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
    const editor = await vscode.window.showTextDocument(doc);

    const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
      'vscode.executeFormatDocumentProvider',
      doc.uri,
      {}
    );
    assert.ok(edits && edits.length > 0);

    await editor.edit(editBuilder => {
      for (const e of edits!) { editBuilder.replace(e.range, e.newText); }
    });

    const formatted = editor.document.getText();
    assert.match(formatted, /\(x\[2\]>= -5\.0\)\*BN - AS/);
  });
});
