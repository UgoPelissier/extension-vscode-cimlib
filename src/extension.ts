// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';

const legend = new vscode.SemanticTokensLegend(['parameter', 'class']);

// Helpers to ignore content after '//' comments when analysing files
const stripLineComment = (line: string) =>
    line.replace(/\/\/.*$/, match => ' '.repeat(match.length));
const stripComments = (text: string) =>
    text.replace(/\/\/.*$/gm, match => ' '.repeat(match.length));

export { stripLineComment, stripComments };

// This method is called when your extension is activated
export function activate(context: vscode.ExtensionContext) {
    console.log('Congratulations, your extension "cimlib" is now active!');

    const disposable = vscode.commands.registerCommand('cimlib.helloWorld', () => {
        vscode.window.showInformationMessage('Hello World from cimlib!');
    });

    const provider = new MtcDefinitionProvider();
    const selector: vscode.DocumentSelector = { scheme: 'file', language: 'mtc' };

    context.subscriptions.push(
        vscode.languages.registerDefinitionProvider(selector, provider)
    );

    context.subscriptions.push(disposable);

    const diagnosticCollection = vscode.languages.createDiagnosticCollection("mtc");
    context.subscriptions.push(diagnosticCollection);

    validateWorkspace(diagnosticCollection);

    vscode.workspace.onDidSaveTextDocument(doc => {
        if (doc.languageId === "mtc") {
            validateWorkspace(diagnosticCollection);
        }
    });
    vscode.workspace.onDidOpenTextDocument(doc => {
        if (doc.languageId === "mtc") {
            validateWorkspace(diagnosticCollection);
        }
    });
    vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document.languageId === "mtc") {
            validateWorkspace(diagnosticCollection);
        }
    });

    // Register semantic tokens provider for MTC
    context.subscriptions.push(
        vscode.languages.registerDocumentSemanticTokensProvider(
            { language: 'mtc' },
            new MtcSemanticTokensProvider(),
            legend
        )
    );
}

class MtcDefinitionProvider implements vscode.DefinitionProvider {
    async provideDefinition(
        document: vscode.TextDocument,
        position: vscode.Position,
        token: vscode.CancellationToken
    ): Promise<vscode.Definition | undefined> {
        const wordRange = document.getWordRangeAtPosition(position, /[A-Za-z0-9_]+/);
        if (!wordRange) {
            return;
        }

        const word = document.getText(wordRange);
        const line = document.lineAt(position.line).text;
        const lineStripped = stripLineComment(line);

        if (lineStripped.includes("{ Modele=")) {
            return this.findDefinition(word, new RegExp(`\\{\\s*${word}\\s*=`));
        }

        if (
            lineStripped.includes("{ Champ=") ||
            lineStripped.includes("{ ChampParametre=") ||
            lineStripped.includes("{ ChampSolution=")
        ) {
            return this.findDefinition(word, new RegExp(`\\{\\s*Nom=\\s*${word}`));
        }

        return undefined;
    }

    private async findDefinition(word: string, regex: RegExp): Promise<vscode.Location | undefined> {
        const uris = await vscode.workspace.findFiles("**/*.mtc");
        for (const uri of uris) {
            const doc = await vscode.workspace.openTextDocument(uri);
            for (let i = 0; i < doc.lineCount; i++) {
                const text = doc.lineAt(i).text;
                const textStripped = stripLineComment(text);
                if (regex.test(textStripped)) {
                    const pos = new vscode.Position(i, textStripped.indexOf(word));
                    return new vscode.Location(uri, pos);
                }
            }
        }
        return undefined;
    }
}

async function validateWorkspace(diagnosticCollection: vscode.DiagnosticCollection) {
    const diagnosticsMap: Map<string, vscode.Diagnostic[]> = new Map();

    const uris = await vscode.workspace.findFiles("**/*.mtc");
    const definitions = new Set<string>();

    const documents: vscode.TextDocument[] = [];
    for (const uri of uris) {
        const doc = await vscode.workspace.openTextDocument(uri);
        documents.push(doc);

        const text = doc.getText();
        const processed = stripComments(text);

        // Model definitions: { MyModel=
        for (const match of processed.matchAll(/\{ *([A-Za-z0-9_]+) *=/g)) {
            definitions.add(match[1]);
        }

        // Parameter definitions: { Nom= MyParameter
        for (const match of processed.matchAll(/\{ *Nom= *([A-Za-z0-9_]+)/g)) {
            definitions.add(match[1]);
        }
    }

    for (const doc of documents) {
        const diagnostics: vscode.Diagnostic[] = [];
    const text = doc.getText();
    const processed = stripComments(text);

    // References (comments stripped)
    const modeleRefs = [...processed.matchAll(/\{ *Modele= *([A-Za-z0-9_]+)/g)];
    const champRefs = [...processed.matchAll(/\{ *Champ= *([A-Za-z0-9_]+)/g)];
    const champParamRefs = [...processed.matchAll(/\{ *ChampParametre= *([A-Za-z0-9_ ]+)/g)];
    const champSolRefs = [...processed.matchAll(/\{ *ChampSolution= *([A-Za-z0-9_ ]+)/g)];

        const checkRefs = (refs: RegExpMatchArray[]) => {
            for (const ref of refs) {
                const names = ref[1].split(/\s+/).filter(Boolean);
                for (const name of names) {
                    if (!definitions.has(name)) {
                        const startPos = doc.positionAt(ref.index! + ref[0].indexOf(name));
                        const endPos = startPos.translate(0, name.length);
                        const range = new vscode.Range(startPos, endPos);
                        diagnostics.push(
                            new vscode.Diagnostic(
                                range,
                                `Undefined identifier: ${name}`,
                                vscode.DiagnosticSeverity.Error
                            )
                        );
                    }
                }
            }
        };

        checkRefs(modeleRefs);
        checkRefs(champRefs);
        checkRefs(champParamRefs);
        checkRefs(champSolRefs);

        diagnosticsMap.set(doc.uri.toString(), diagnostics);
    }

    diagnosticCollection.clear();
    diagnosticsMap.forEach((diags, uriString) => {
        diagnosticCollection.set(vscode.Uri.parse(uriString), diags);
    });
}

class MtcSemanticTokensProvider implements vscode.DocumentSemanticTokensProvider {
    async provideDocumentSemanticTokens(
        document: vscode.TextDocument
    ): Promise<vscode.SemanticTokens> {
        const builder = new vscode.SemanticTokensBuilder(legend);

        const uris = await vscode.workspace.findFiles("**/*.mtc");
        const definitions = new Set<string>();

        for (const uri of uris) {
            const doc = await vscode.workspace.openTextDocument(uri);
            const text = doc.getText();

            for (const match of text.matchAll(/\{ *([A-Za-z0-9_]+) *=/g)) {
                definitions.add(match[1]);
            }
            for (const match of text.matchAll(/\{ *Nom= *([A-Za-z0-9_]+)/g)) {
                definitions.add(match[1]);
            }
        }

    const text = document.getText();
    const processed = stripComments(text);

    const modeleRefs = [...processed.matchAll(/\{ *Modele= *([A-Za-z0-9_]+)/g)];
    const champRefs = [...processed.matchAll(/\{ *Champ= *([A-Za-z0-9_]+)/g)];
    const champParamRefs = [...processed.matchAll(/\{ *ChampParametre= *([A-Za-z0-9_ ]+)/g)];
    const champSolRefs = [...processed.matchAll(/\{ *ChampSolution= *([A-Za-z0-9_ ]+)/g)];

        const markTokens = (refs: RegExpMatchArray[], tokenType: number) => {
            for (const ref of refs) {
                const names = ref[1].split(/\s+/).filter(Boolean);
                for (const name of names) {
                    if (definitions.has(name)) {
                        const start = document.positionAt(ref.index! + ref[0].indexOf(name));
                        const length = name.length;
                        builder.push(start.line, start.character, length, tokenType);
                    }
                }
            }
        };

        markTokens(modeleRefs, 1); // model
        markTokens(champRefs, 0); // parameter
        markTokens(champParamRefs, 0);
        markTokens(champSolRefs, 0);

        return builder.build();
    }
}

export function deactivate() {}
