import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Vars RHS definition', () => {
  suiteSetup(async () => {
    const ctx: any = { subscriptions: [] };
    await activate(ctx);
  });

  test('BordNoeud on RHS resolves to { Nom= BordNoeud }', async () => {
    const content = `{
{ Nom= BordNoeud }
{ Type= Expression }
{ Vars=
  { BN = BordNoeud }
}
{ Expr=
}
}`;
    const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
    const editor = await vscode.window.showTextDocument(doc);
    const text = editor.document.getText();
    const target = 'BordNoeud';
    const idx = text.lastIndexOf(target);
    assert.ok(idx > 0, 'RHS identifier should exist');
    const pos = editor.document.positionAt(idx + 2);

    const def = await vscode.commands.executeCommand<vscode.Location | vscode.Location[] | vscode.LocationLink[]>(
      'vscode.executeDefinitionProvider',
      editor.document.uri,
      pos
    );

    const normalize = (d: any): vscode.Location | undefined => {
      if (Array.isArray(d)) {
        const first: any = d[0];
        if (!first) { return undefined; }
        if (first.targetUri) { return new vscode.Location(first.targetUri, first.targetRange); }
        return first as vscode.Location;
      }
      if (d && (d as any).targetUri) {
        const link: any = d;
        return new vscode.Location(link.targetUri, link.targetRange);
      }
      return d as vscode.Location;
    };

    const loc = normalize(def);
    assert.ok(loc, 'Definition should be found');
    const defDoc = await vscode.workspace.openTextDocument(loc!.uri);
    const matched = defDoc.getText(loc!.range);
    assert.strictEqual(matched, target);
  });
});
