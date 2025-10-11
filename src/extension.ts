// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';

const legend = new vscode.SemanticTokensLegend(['parameter', 'class']);

// Helpers to ignore content after '//' comments when analysing files
const stripLineComment = (line: string) =>
    line.replace(/\/\/.*$/, match => ' '.repeat(match.length));
const stripComments = (text: string) =>
    text.replace(/\/\/.*$/gm, match => ' '.repeat(match.length));

interface ReferenceOccurrence {
    name: string;
    index: number;
    length: number;
}

const extractReferences = (text: string, regex: RegExp): ReferenceOccurrence[] => {
    const results: ReferenceOccurrence[] = [];
    for (const match of text.matchAll(regex)) {
        if (!match[1]) {
            continue;
        }
        const matchIndex = match.index ?? 0;
        const captured = match[1];
        const captureOffset = match[0].indexOf(captured);
        let cursor = 0;
        for (const name of captured.split(/\s+/).filter(Boolean)) {
            const relativeIndex = captured.indexOf(name, cursor);
            if (relativeIndex === -1) {
                continue;
            }
            results.push({
                name,
                index: matchIndex + captureOffset + relativeIndex,
                length: name.length,
            });
            cursor = relativeIndex + name.length;
        }
    }
    return results;
};

export { stripLineComment, stripComments, extractReferences };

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

export class MtcDefinitionProvider implements vscode.DefinitionProvider {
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

        const isReferenceLine = (text: string) =>
            text.includes("{ Modele=") ||
            text.includes("{ Champ=") ||
            text.includes("{ ChampParametre=") ||
            text.includes("{ ChampSolution=");

        let contextLine = lineStripped;
        if (!isReferenceLine(contextLine)) {
            for (let i = position.line - 1; i >= 0; i--) {
                const candidate = stripLineComment(document.lineAt(i).text);
                if (candidate.includes('}')) {
                    break;
                }
                if (isReferenceLine(candidate)) {
                    contextLine = candidate;
                    break;
                }
            }
        }

        if (contextLine.includes("{ Modele=")) {
            return this.findDefinition(word, new RegExp(`\\{\\s*${word}\\s*=`));
        }

        if (
            contextLine.includes("{ Champ=") ||
            contextLine.includes("{ ChampParametre=") ||
            contextLine.includes("{ ChampSolution=")
        ) {
            return this.findDefinition(word, new RegExp(`\\{\\s*Nom=\\s*${word}`));
        }

        return undefined;
    }

    private findInDocument(
        doc: vscode.TextDocument,
        word: string,
        regex: RegExp
    ): vscode.Location | undefined {
        for (let i = 0; i < doc.lineCount; i++) {
            const text = doc.lineAt(i).text;
            const textStripped = stripLineComment(text);
            if (regex.test(textStripped)) {
                const column = textStripped.indexOf(word);
                if (column >= 0) {
                    const start = new vscode.Position(i, column);
                    const end = start.translate(0, word.length);
                    return new vscode.Location(doc.uri, new vscode.Range(start, end));
                }
            }
        }
        return undefined;
    }

    private async findDefinition(word: string, regex: RegExp): Promise<vscode.Location | undefined> {
        const seen = new Set<string>();

        for (const doc of vscode.workspace.textDocuments) {
            const key = doc.uri.toString();
            if (seen.has(key)) {
                continue;
            }
            seen.add(key);
            const location = this.findInDocument(doc, word, regex);
            if (location) {
                return location;
            }
        }

        const uris = await vscode.workspace.findFiles("**/*.mtc");
        for (const uri of uris) {
            const key = uri.toString();
            if (seen.has(key)) { continue; }
            const doc = await vscode.workspace.openTextDocument(uri);
            const location = this.findInDocument(doc, word, regex);
            if (location) {
                return location;
            }
        }
        return undefined;
    }
}

async function validateWorkspace(diagnosticCollection: vscode.DiagnosticCollection) {
    const diagnosticsMap: Map<string, vscode.Diagnostic[]> = new Map();

    const definitions = new Set<string>();

    // Collect documents: start with open text documents, then add on-disk .mtc files not already open
    const documents: vscode.TextDocument[] = [];
    const seen = new Set<string>();
    for (const doc of vscode.workspace.textDocuments) {
        if (doc.languageId === 'mtc') {
            documents.push(doc);
            seen.add(doc.uri.toString());
            const processedOpen = stripComments(doc.getText());
            for (const match of processedOpen.matchAll(/\{ *([A-Za-z0-9_]+) *=/g)) {
                definitions.add(match[1]);
            }
            for (const match of processedOpen.matchAll(/\{ *Nom= *([A-Za-z0-9_]+)/g)) {
                definitions.add(match[1]);
            }
        }
    }

    const uris = await vscode.workspace.findFiles("**/*.mtc");
    for (const uri of uris) {
        if (seen.has(uri.toString())) { continue; }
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

    const modeleRefs = extractReferences(processed, /\{\s*Modele=\s*([A-Za-z0-9_]+)/g);
    const champRefs = extractReferences(processed, /\{\s*Champ=\s*([A-Za-z0-9_]+)/g);
    const champParamRefs = extractReferences(processed, /\{\s*ChampParametre=\s*([^}]+)/g);
    const champSolRefs = extractReferences(processed, /\{\s*ChampSolution=\s*([^}]+)/g);

        const checkRefs = (refs: ReferenceOccurrence[]) => {
            for (const ref of refs) {
                if (!definitions.has(ref.name)) {
                    const startPos = doc.positionAt(ref.index);
                    const endPos = startPos.translate(0, ref.length);
                    const range = new vscode.Range(startPos, endPos);
                    diagnostics.push(
                        new vscode.Diagnostic(
                            range,
                            `Undefined identifier: ${ref.name}`,
                            vscode.DiagnosticSeverity.Error
                        )
                    );
                }
            }
        };

        checkRefs(modeleRefs);
        checkRefs(champRefs);
        checkRefs(champParamRefs);
        checkRefs(champSolRefs);

        // Helper to compute the number of fields in the next list after a given index
        const countFollowingList = (kind: 'ChampParametre' | 'ChampSolution', fromIndex: number): number | undefined => {
            const re = new RegExp(`\\{\\s*${kind}\\s*=\\s*([^}]+)\\}`, 'g');
            re.lastIndex = fromIndex;
            const found = re.exec(processed);
            if (!found) { return undefined; }
            const captured = found[1] || '';
            const names = captured.split(/\s+/).filter(Boolean);
            return names.length;
        };

        // Validate NbChampParametre against following ChampParametre list
        for (const m of processed.matchAll(/\{\s*NbChampParametre\s*=\s*([0-9]+)\s*\}/g)) {
            const declared = parseInt(m[1], 10);
            const idx = m.index ?? 0;
            const actual = countFollowingList('ChampParametre', idx);
            if (typeof actual === 'number' && actual !== declared) {
                const numStart = doc.positionAt(idx + m[0].indexOf(m[1]));
                const range = new vscode.Range(numStart, numStart.translate(0, m[1].length));
                diagnostics.push(new vscode.Diagnostic(
                    range,
                    `NbChampParametre=${declared} but detected ${actual} in ChampParametre`,
                    vscode.DiagnosticSeverity.Warning
                ));
            }
        }

        // Validate NbChampSolution against following ChampSolution list
        for (const m of processed.matchAll(/\{\s*NbChampSolution\s*=\s*([0-9]+)\s*\}/g)) {
            const declared = parseInt(m[1], 10);
            const idx = m.index ?? 0;
            const actual = countFollowingList('ChampSolution', idx);
            if (typeof actual === 'number' && actual !== declared) {
                const numStart = doc.positionAt(idx + m[0].indexOf(m[1]));
                const range = new vscode.Range(numStart, numStart.translate(0, m[1].length));
                diagnostics.push(new vscode.Diagnostic(
                    range,
                    `NbChampSolution=${declared} but detected ${actual} in ChampSolution`,
                    vscode.DiagnosticSeverity.Warning
                ));
            }
        }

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

    const modeleRefs = extractReferences(processed, /\{\s*Modele=\s*([A-Za-z0-9_]+)/g);
    const champRefs = extractReferences(processed, /\{\s*Champ=\s*([A-Za-z0-9_]+)/g);
    const champParamRefs = extractReferences(processed, /\{\s*ChampParametre=\s*([^}]+)/g);
    const champSolRefs = extractReferences(processed, /\{\s*ChampSolution=\s*([^}]+)/g);

        const markTokens = (refs: ReferenceOccurrence[], tokenType: number) => {
            for (const ref of refs) {
                if (definitions.has(ref.name)) {
                    const start = document.positionAt(ref.index);
                    builder.push(start.line, start.character, ref.length, tokenType);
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
