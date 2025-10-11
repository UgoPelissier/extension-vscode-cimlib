import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from '../extension';

suite('Count mismatch diagnostics', () => {
    suiteSetup(async () => {
        // Activate extension once for this suite
        const ctx: any = { subscriptions: [] };
        await activate(ctx);
    });

    test('warns when NbChampParametre does not match ChampParametre list', async () => {
        const content = `
{ NbChampParametre= 3 }
{ ChampParametre= A B }
{ Nom= A }
{ Nom= B }
`;
    const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
    await vscode.window.showTextDocument(doc);

    const diagnostics = vscode.languages.getDiagnostics(doc.uri);
        const hasWarning = diagnostics.some(d => d.severity === vscode.DiagnosticSeverity.Warning && /NbChampParametre=.*detected 2/.test(d.message));
        assert.ok(hasWarning, 'Should warn about NbChampParametre mismatch');
    });

    test('warns when NbChampSolution does not match ChampSolution list', async () => {
        const content = `
{ NbChampSolution= 1 }
{ ChampSolution= X Y }
{ Nom= X }
{ Nom= Y }
`;
    const doc = await vscode.workspace.openTextDocument({ language: 'mtc', content });
    await vscode.window.showTextDocument(doc);

    const diagnostics = vscode.languages.getDiagnostics(doc.uri);
        const hasWarning = diagnostics.some(d => d.severity === vscode.DiagnosticSeverity.Warning && /NbChampSolution=.*detected 2/.test(d.message));
        assert.ok(hasWarning, 'Should warn about NbChampSolution mismatch');
    });
});
