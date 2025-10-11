import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Formatter Expr equals spacing', () => {
    suiteSetup(async () => {
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });

    test('spaces around = on both sides inside Expr', async () => {
        const content = `{
{ Type= Expression }
{ Vars=
  { Qm= Debit_Inlet_Moins }
  { Vm= V_Ven_Moins }
}
{ Expr=
  { Cnd= -1/(El*Dt/2+Rv+c0*Lv/Dt) }
  { QT= (Cnd * Pa + Mas) }
}
}`;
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
    // inside Expr and Vars, expect spaces on both sides around '=' for inner assignments,
    // but headers should keep default style (no space before '=')
    assert.match(formatted, /\{ Vars=\n\s*\{ Qm = Debit_Inlet_Moins \}/);
    assert.match(formatted, /\{ Expr=\n\s*\{ Cnd = -1\//);
        // outside of Expr/Vars, keep default style: no space before, one space after
        assert.match(formatted, /\{ Type= Expression \}/);
    });
});
