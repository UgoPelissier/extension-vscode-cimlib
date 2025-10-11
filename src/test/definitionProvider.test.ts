import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';
import { MtcDefinitionProvider } from '../extension';

suite('Definition provider', () => {
    test('resolves definitions for multiline ChampSolution entries', async () => {
    const provider = new MtcDefinitionProvider();
    const fixturePath = path.join(__dirname, '../../src/test/fixtures/multiline.mtc');
    const document = await vscode.workspace.openTextDocument(fixturePath);
    await vscode.window.showTextDocument(document);

        const target = 'Normal_Outlet';
        const index = document.getText().indexOf(target);
        assert.ok(index >= 0, `${target} should exist in fixture`);
        const position = document.positionAt(index + 2); // ensure position sits inside the word

        const cancellation = new vscode.CancellationTokenSource();
        const definition = await provider.provideDefinition(document, position, cancellation.token);
        cancellation.dispose();

        assert.ok(definition, 'Definition should be located');

        const normalizeLocation = (def: vscode.Definition): vscode.Location | undefined => {
            if (Array.isArray(def)) {
                if (def.length === 0) {
                    return undefined;
                }
                const first = def[0] as vscode.Location | vscode.LocationLink | undefined;
                if (!first) {
                    return undefined;
                }
                if ((first as any).targetUri) {
                    const link = first as any;
                    return new vscode.Location(link.targetUri, link.targetRange);
                }
                return first as vscode.Location;
            }

            if ((def as any).targetUri) {
                const link = def as any;
                return new vscode.Location(link.targetUri, link.targetRange);
            }

            return def as vscode.Location;
        };

        const location = normalizeLocation(definition!);
        assert.ok(location, 'Definition location should be resolvable');

        const definitionDoc = await vscode.workspace.openTextDocument(location!.uri);
        const matchedText = definitionDoc.getText(location!.range);
        assert.strictEqual(matchedText, target);
    });
});
