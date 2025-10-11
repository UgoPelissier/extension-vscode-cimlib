// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';

// Token types legend: 0=parameter (existing), 1=class (existing), 2=variable (new for local vars in Expr models)
const legend = new vscode.SemanticTokensLegend(['parameter', 'class', 'variable']);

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

// Mask strings and numeric literals (incl. scientific notation) by replacing them with spaces
// This helps identifier scanning avoid false positives like 'e3' in 1.23e3 or names inside strings.
export function maskStringsAndNumbers(text: string): string {
    let out = '';
    let i = 0;
    let inString = false;
    let escape = false;
    const pushSpaces = (count: number) => { out += ' '.repeat(count); };
    const isDigit = (c: string) => c >= '0' && c <= '9';
    const isIdentChar = (c: string) => (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '_';
    while (i < text.length) {
        const ch = text[i];
        if (escape) {
            // Inside string, previous char was a backslash
            out += ' ';
            escape = false;
            i++;
            continue;
        }
        if (inString) {
            if (ch === '\\') { escape = true; }
            else if (ch === '"') { inString = false; }
            out += ' ';
            i++;
            continue;
        }
        if (ch === '"') {
            inString = true;
            out += ' ';
            i++;
            continue;
        }
        // Detect number: (digits[.digits]? | .digits) ( [eE][+-]?digits )?
        const start = i;
        let j = i;
        let sawDigits = false;
        const prev = i > 0 ? text[i - 1] : '';
        const canStartNumberHere = !isIdentChar(prev);
        // Case 1: leading digits
        if (canStartNumberHere) {
            while (j < text.length && isDigit(text[j])) { j++; sawDigits = true; }
        }
        // Optional fractional
        if (j < text.length && text[j] === '.' && canStartNumberHere) {
            let k = j + 1;
            let fracDigits = 0;
            while (k < text.length && isDigit(text[k])) { k++; fracDigits++; }
            if (fracDigits > 0 || sawDigits) {
                j = k; sawDigits = true;
            }
        } else if (!sawDigits && ch === '.' && canStartNumberHere && i + 1 < text.length && isDigit(text[i + 1])) {
            // Case 2: starts with dot then digits
            j = i + 2;
            while (j < text.length && isDigit(text[j])) { j++; }
            sawDigits = true;
        }
        if (sawDigits) {
            // Optional exponent
            if (j < text.length && (text[j] === 'e' || text[j] === 'E')) {
                let k = j + 1;
                if (k < text.length && (text[k] === '+' || text[k] === '-')) { k++; }
                let expDigits = 0;
                while (k < text.length && isDigit(text[k])) { k++; expDigits++; }
                // Ensure not followed immediately by an identifier char (to avoid masking in cases like e2Var)
                const after = k < text.length ? text[k] : '';
                if (expDigits > 0) { j = k; }
                if (isIdentChar(after)) {
                    // This would blend into an identifier; do not mask as a number here.
                    j = start; // cancel masking
                    sawDigits = false;
                }
            }
        }
        if (j > start) {
            // We found a number token spanning [start, j)
            pushSpaces(j - start);
            i = j;
            continue;
        }
        // default: copy single char
        out += ch;
        i++;
    }
    return out;
}

let alreadyActivated = false;

// This method is called when your extension is activated
export function activate(context: vscode.ExtensionContext) {
    if (alreadyActivated) {
        return;
    }
    alreadyActivated = true;
    console.log('Congratulations, your extension "cimlib" is now active!');

    const disposable = vscode.commands.registerCommand('cimlib.helloWorld', () => {
        vscode.window.showInformationMessage('Hello World from cimlib!');
    });

    const provider = new MtcDefinitionProvider();
    const selector: vscode.DocumentSelector = [
        { scheme: 'file', language: 'mtc' },
        { scheme: 'untitled', language: 'mtc' }
    ];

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

    // Register formatter for MTC
    context.subscriptions.push(
        vscode.languages.registerDocumentFormattingEditProvider(
            { language: 'mtc' },
            new MtcFormattingProvider()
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

        // Vars RHS field reference: inside a Vars block and current line is an assignment
        // e.g., { BN = BordNoeud } -> link BordNoeud to its { Nom= BordNoeud }
        const fullText = document.getText();
        const processedDoc = stripComments(fullText);
        const offset = document.offsetAt(position);
        const findBlockContent = (src: string, openIndex: number): { content: string; end: number } | undefined => {
            let depth = 0;
            let inString = false;
            let escape = false;
            let start = -1;
            for (let i = openIndex; i < src.length; i++) {
                const ch = src[i];
                if (escape) { escape = false; continue; }
                if (ch === '\\') { escape = true; continue; }
                if (ch === '"') { inString = !inString; continue; }
                if (inString) { continue; }
                if (ch === '{') { depth++; if (depth === 1) { start = i + 1; } }
                else if (ch === '}') { depth--; if (depth === 0) { return { content: src.slice(start, i), end: i }; } }
            }
            return undefined;
        };
        const isInsideNamedBlock = (name: string) => {
            const re = new RegExp(`\\{\\s*${name}\\s*=`, 'g');
            let m: RegExpExecArray | null;
            while ((m = re.exec(processedDoc)) !== null) {
                const open = m.index;
                const blk = findBlockContent(processedDoc, open);
                if (!blk) { break; }
                if (offset > open && offset <= blk.end) { return true; }
                re.lastIndex = blk.end + 1;
            }
            return false;
        };
        if (isInsideNamedBlock('Vars')) {
            const assignMatch = stripLineComment(line).match(/\{\s*[A-Za-z0-9_]+\s*(?:\[[^\]]+\]\s*)*=\s*([A-Za-z0-9_]+)\s*\}/);
            if (assignMatch && assignMatch[1] === word) {
                return this.findDefinition(word, new RegExp(`\\{\\s*Nom=\\s*${word}`));
            }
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

        // Local variables diagnostics inside Expression models
        const builtins = new Set<string>([
            'sin','cos','tan','asin','acos','atan','sinh','cosh','tanh',
            'exp','log','ln','sqrt','abs','min','max','floor','ceil','round','pow',
            'pi','Pi','PI','e','E', 'true', 'false', 'True', 'False'
        ]);
        // Default identifiers available in expressions and not redefinable
        const defaultIdentifiers = new Set<string>(['x']);

        // Utility: from an index at a '{', return content inside matching braces and end index (inclusive)
        const findBlockContent = (src: string, openIndex: number): { content: string; end: number } | undefined => {
            let depth = 0;
            let inString = false;
            let escape = false;
            let start = -1;
            for (let i = openIndex; i < src.length; i++) {
                const ch = src[i];
                if (escape) { escape = false; continue; }
                if (ch === '\\') { escape = true; continue; }
                if (ch === '"') { inString = !inString; continue; }
                if (inString) { continue; }
                if (ch === '{') {
                    depth++;
                    if (depth === 1) {
                        start = i + 1; // after '{'
                    }
                } else if (ch === '}') {
                    depth--;
                    if (depth === 0) {
                        const end = i; // index of matching '}'
                        const content = src.slice(start, end);
                        return { content, end };
                    }
                }
            }
            return undefined;
        };

        // Sequentially scan Vars and Expr sibling blocks, assuming usual order Vars then Expr
        const blockHeaderRe = /\{\s*(Vars|Expr)\s*=/g;
        let lastVars: Set<string> = new Set();
        let m: RegExpExecArray | null;
        while ((m = blockHeaderRe.exec(processed)) !== null) {
            const kind = m[1];
            const openBraceIndex = m.index;
            const block = findBlockContent(processed, openBraceIndex);
            if (!block) { continue; }
            const { content, end } = block;
            if (kind === 'Vars') {
                // Collect LHS names defined in Vars
                lastVars = new Set<string>();
                for (const mm of content.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]+\]\s*)*=\s*[^}]*\}/g)) {
                    const name = mm[1];
                    if (!name) { continue; }
                    // Forbid redefining default identifiers in Vars
                    if (defaultIdentifiers.has(name)) {
                        const absIndex = openBraceIndex + 1 + (mm.index ?? 0) + mm[0].indexOf(name);
                        const startPos = doc.positionAt(absIndex);
                        const range = new vscode.Range(startPos, startPos.translate(0, name.length));
                        diagnostics.push(new vscode.Diagnostic(
                            range,
                            `Cannot redefine default identifier: ${name}`,
                            vscode.DiagnosticSeverity.Error
                        ));
                        continue;
                    }
                    lastVars.add(name);
                }
            } else if (kind === 'Expr') {
                // Walk assignments in order, check RHS tokens against local and global definitions
                const localSet = new Set<string>(lastVars);
                for (const mm of content.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]+\]\s*)*=\s*([^}]*)\}/g)) {
                    const lhs = mm[1];
                    const rhs = mm[2] ?? '';
                    const rhsMasked = maskStringsAndNumbers(rhs);
                    // Tokenize RHS identifiers
                    for (const tm of rhsMasked.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
                        const name = tm[0];
                        if (builtins.has(name) || defaultIdentifiers.has(name)) { continue; }
                        // Ignore boolean ops written as words
                        if (/^(and|or|not)$/i.test(name)) { continue; }
                        if (!localSet.has(name)) {
                            // Compute absolute position
                            const relativeIndexInBlock = mm.index! + mm[0].indexOf(rhs) + (tm.index ?? 0);
                            const absoluteIndex = openBraceIndex + 1 + relativeIndexInBlock; // +1 after '{'
                            const startPos = doc.positionAt(absoluteIndex);
                            const range = new vscode.Range(startPos, startPos.translate(0, name.length));
                            diagnostics.push(new vscode.Diagnostic(
                                range,
                                `Undefined variable in current expression: ${name}`,
                                vscode.DiagnosticSeverity.Error
                            ));
                        }
                    }
                    // After checking, LHS becomes available for subsequent expressions
                    if (lhs) {
                        // Forbid redefining default identifiers in Expr
                        if (defaultIdentifiers.has(lhs)) {
                            const absIndex = openBraceIndex + 1 + (mm.index ?? 0) + mm[0].indexOf(lhs);
                            const startPos = doc.positionAt(absIndex);
                            const range = new vscode.Range(startPos, startPos.translate(0, lhs.length));
                            diagnostics.push(new vscode.Diagnostic(
                                range,
                                `Cannot redefine default identifier: ${lhs}`,
                                vscode.DiagnosticSeverity.Error
                            ));
                        } else {
                            localSet.add(lhs);
                        }
                    }
                }
                // Reset vars after an Expr block; next model will set its own Vars
                lastVars = new Set();
            }
            // Advance regex index to after block end to continue scanning
            blockHeaderRe.lastIndex = end + 1;
        }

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

        // Highlight local variables in Vars and Expr blocks
        const varTokenType = 2; // variable
        const blockHeaderRe = /\{\s*(Vars|Expr)\s*=/g;
        const findBlockContent = (src: string, openIndex: number): { content: string; end: number } | undefined => {
            let depth = 0;
            let inString = false;
            let escape = false;
            let start = -1;
            for (let i = openIndex; i < src.length; i++) {
                const ch = src[i];
                if (escape) { escape = false; continue; }
                if (ch === '\\') { escape = true; continue; }
                if (ch === '"') { inString = !inString; continue; }
                if (inString) { continue; }
                if (ch === '{') {
                    depth++;
                    if (depth === 1) { start = i + 1; }
                } else if (ch === '}') {
                    depth--;
                    if (depth === 0) {
                        return { content: src.slice(start, i), end: i };
                    }
                }
            }
            return undefined;
        };
        const builtins = new Set<string>([
            'sin','cos','tan','asin','acos','atan','sinh','cosh','tanh',
            'exp','log','ln','sqrt','abs','min','max','floor','ceil','round','pow',
            'pi','Pi','PI','e','E', 'true', 'false', 'True', 'False'
        ]);
        const defaultIdentifiers = new Set<string>(['x']);

        let m: RegExpExecArray | null;
        let lastVars: Set<string> = new Set();
        while ((m = blockHeaderRe.exec(processed)) !== null) {
            const kind = m[1];
            const openBraceIndex = m.index;
            const block = findBlockContent(processed, openBraceIndex);
            if (!block) { continue; }
            const { content, end } = block;
            if (kind === 'Vars') {
                lastVars = new Set<string>();
                for (const mm of content.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]+\]\s*)*=\s*[^}]*\}/g)) {
                    const name = mm[1];
                    if (!name || defaultIdentifiers.has(name)) { continue; }
                    lastVars.add(name);
                    // highlight LHS
                    const absIndex = openBraceIndex + 1 + (mm.index ?? 0) + mm[0].indexOf(name);
                    const pos = document.positionAt(absIndex);
                    builder.push(pos.line, pos.character, name.length, varTokenType);
                }
                // Additionally, highlight simple RHS identifiers (fields) as parameters if they exist globally
                for (const mm of content.matchAll(/\{\s*[A-Za-z_][A-Za-z0-9_]*\s*(?:\[[^\]]+\]\s*)*=\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}/g)) {
                    const rhs = mm[1];
                    if (!rhs) { continue; }
                    if (definitions.has(rhs)) {
                        const absIndex = openBraceIndex + 1 + (mm.index ?? 0) + mm[0].lastIndexOf(rhs);
                        const pos = document.positionAt(absIndex);
                        builder.push(pos.line, pos.character, rhs.length, 0); // parameter token
                    }
                }
            } else if (kind === 'Expr') {
                const localSet = new Set<string>(lastVars);
                for (const mm of content.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]+\]\s*)*=\s*([^}]*)\}/g)) {
                    const lhs = mm[1];
                    const rhs = mm[2] ?? '';
                    const rhsMasked = maskStringsAndNumbers(rhs);
                    // highlight LHS
                    if (lhs && !defaultIdentifiers.has(lhs)) {
                        const absIndex = openBraceIndex + 1 + mm.index! + mm[0].indexOf(lhs);
                        const pos = document.positionAt(absIndex);
                        builder.push(pos.line, pos.character, lhs.length, varTokenType);
                    }
                    // highlight RHS references that are local vars
                    for (const tm of rhsMasked.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
                        const name = tm[0];
                        if (builtins.has(name) || defaultIdentifiers.has(name) || /^(and|or|not)$/i.test(name)) { continue; }
                        if (localSet.has(name)) {
                            const rel = mm.index! + mm[0].indexOf(rhs) + (tm.index ?? 0);
                            const absIndex = openBraceIndex + 1 + rel;
                            const pos = document.positionAt(absIndex);
                            builder.push(pos.line, pos.character, name.length, varTokenType);
                        }
                    }
                    if (lhs && !defaultIdentifiers.has(lhs)) { localSet.add(lhs); }
                }
                lastVars = new Set();
            }
            blockHeaderRe.lastIndex = end + 1;
        }

        return builder.build();
    }
}

export function deactivate() {}

class MtcFormattingProvider implements vscode.DocumentFormattingEditProvider {
    provideDocumentFormattingEdits(
        document: vscode.TextDocument,
        options: vscode.FormattingOptions,
        token: vscode.CancellationToken
    ): vscode.ProviderResult<vscode.TextEdit[]> {
        const edits: vscode.TextEdit[] = [];
        const fullRange = new vscode.Range(
            document.positionAt(0),
            document.positionAt(document.getText().length)
        );
        const original = document.getText();
        const formatted = formatMtcText(original, options);
        if (formatted !== original) {
            edits.push(vscode.TextEdit.replace(fullRange, formatted));
        }
        return edits;
    }
}

function formatMtcText(text: string, options?: vscode.FormattingOptions): string {
    const useTabs = options?.insertSpaces === false;
    const tabSize = typeof options?.tabSize === 'number' && options!.tabSize > 0 ? options!.tabSize : 2;
    const indentUnit = useTabs ? '\t' : ' '.repeat(tabSize);

    const lines = text.split(/\r?\n/);
    const out: string[] = [];
    type LinePiece = {
        indent: string;
        code: string; // normalized, trimmed code (no leading whitespace)
        comment: string;
        spaceBeforeComment: boolean;
        originalLine: string;
        isAlignCandidate: boolean;
    };

    const pieces: LinePiece[] = [];
    let depth = 0;
    // Track current named block context (e.g., Expr, Vars)
    const contextStack: (string | null)[] = [];
    for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const idx = findLineCommentStart(line);
        const code = idx >= 0 ? line.slice(0, idx) : line;
        const comment = idx >= 0 ? line.slice(idx) : '';

        // Determine if this line should be dedented first (starts with closing brace)
        const codeNoLead = code.replace(/^\s+/, '');
        const startsWithClosing = codeNoLead.startsWith('}');
        const appliedDepth = Math.max(0, depth - (startsWithClosing ? 1 : 0));

        // Collapse multi-line Champ blocks into a single line when safe (no inner comments)
    const startsChamp = /^\{\s*Champ=/.test(codeNoLead);
        if (startsChamp) {
            let combined = codeNoLead;
            let totalDelta = braceDelta(codeNoLead);
            let endLine = li;
            let hasInnerComment = false;
            while (totalDelta > 0 && endLine + 1 < lines.length) {
                endLine++;
                const nextLine = lines[endLine];
                const idx2 = findLineCommentStart(nextLine);
                const code2 = idx2 >= 0 ? nextLine.slice(0, idx2) : nextLine;
                const comment2 = idx2 >= 0 ? nextLine.slice(idx2) : '';
                const code2NoLead = code2.replace(/^\s+/, '');
                if (comment2.trim().length > 0) {
                    hasInnerComment = true;
                }
                combined += ' ' + code2NoLead;
                totalDelta += braceDelta(code2NoLead);
            }

            if (!hasInnerComment && endLine > li) {
                // Normalize the whole combined block and emit a single piece
                // Do not alter '=' spacing for Expr/Vars here; this path is for Champ collapsing.
                const normalizedBlock = normalizeCodeSegment(combined, { equalsMode: 'default' });
                const trimmedBlock = normalizedBlock.replace(/[\t ]+$/g, '');
                const indent = indentUnit.repeat(appliedDepth);
                const isAlignCandidate = /^\{\s*Champ=\s/.test(trimmedBlock) && trimmedBlock.indexOf('{', 1) !== -1;
                pieces.push({
                    indent,
                    code: trimmedBlock,
                    comment, // keep only the first line's comment, if any
                    spaceBeforeComment: idx >= 0 ? (idx > 0 && /[\t ]/.test(line[idx - 1])) : false,
                    originalLine: line,
                    isAlignCandidate,
                });
                // Update depth once using the net delta across the block
                depth = Math.max(0, depth + totalDelta);
                li = endLine; // skip consumed lines
                continue;
            }
        }

    // Determine if we should use both-side spacing around '=' for this line
    const inExprOrVars = contextStack.includes('Expr') || contextStack.includes('Vars');
    const isExprOrVarsHeader = /^\{\s*(Expr|Vars)\s*=/.test(codeNoLead);
    const bothSidesForLine = inExprOrVars && !isExprOrVarsHeader;

        // Normalize code segment (spacing around '=' and braces) after trimming leading whitespace
    const normalized = normalizeCodeSegment(codeNoLead, { equalsMode: bothSidesForLine ? 'both-sides' : 'default' });
        // Trim trailing whitespace before comment
        const trimmed = normalized.replace(/[\t ]+$/g, '');

        const indent = indentUnit.repeat(appliedDepth);
        const isAlignCandidate = /^\{\s*Champ=\s/.test(trimmed) && trimmed.indexOf('{', 1) !== -1;
        pieces.push({
            indent,
            code: trimmed,
            comment,
            spaceBeforeComment: idx >= 0 ? (idx > 0 && /[\t ]/.test(line[idx - 1])) : false,
            originalLine: line,
            isAlignCandidate,
        });

        // Update depth based on brace counts in the code portion (ignore comments)
        const delta = braceDelta(codeNoLead);
        depth = Math.max(0, depth + delta);

        // Update context stack for named blocks on this line
        updateContextStack(contextStack, codeNoLead);
    }
    // Post-process to align inner "{" across consecutive Champ= lines
    let i = 0;
    while (i < pieces.length) {
        if (!pieces[i].isAlignCandidate) {
            // Compose directly
            const { indent, code, comment, spaceBeforeComment } = pieces[i];
            const needsSpaceBeforeComment = comment && code.trim().length > 0 && spaceBeforeComment;
            const composed = indent + code + (comment ? (needsSpaceBeforeComment ? ' ' : '') + comment : '');
            out.push(composed);
            i++;
            continue;
        }

        // Collect group
        const groupStart = i;
        let j = i;
        while (j < pieces.length && pieces[j].isAlignCandidate) { j++; }
        const group = pieces.slice(groupStart, j);

        // Find inner brace positions for each line (excluding the very first brace at index 0)
        const bracePositionsPerLine: number[][] = group.map(p => {
            const positions = getBracePositionsOutsideStrings(p.code);
            if (positions.length > 0 && positions[0] === 0) { positions.shift(); }
            return positions;
        });

        // Determine how many inner braces we can align safely across all lines
        const counts = bracePositionsPerLine.map(arr => arr.length).filter(n => n > 0);
        const count = counts.length ? Math.min(...counts) : 0;
        if (count <= 0) {
            // Nothing to align, just output as-is
            for (const p of group) {
                const needsSpaceBeforeComment = p.comment && p.code.trim().length > 0 && p.spaceBeforeComment;
                out.push(p.indent + p.code + (p.comment ? (needsSpaceBeforeComment ? ' ' : '') + p.comment : ''));
            }
            i = j;
            continue;
        }

        // Recompose each line by aligning braces cumulatively per index
        const cursors = group.map(() => 0);
        const cols = group.map(p => p.indent.length);
        const rebuiltArr = group.map(() => '');

        for (let k = 0; k < count; k++) {
            // Compute current column at the k-th brace for each line if we appended without padding now
            let target = 0;
            const braceCols: number[] = [];
            for (let gi = 0; gi < group.length; gi++) {
                const p = group[gi];
                const bpos = bracePositionsPerLine[gi][k];
                const segLen = bpos - cursors[gi];
                const c = cols[gi] + segLen;
                braceCols.push(c);
                if (c > target) { target = c; }
            }

            // Append segments and pad to target, then append brace
            for (let gi = 0; gi < group.length; gi++) {
                const p = group[gi];
                const bpos = bracePositionsPerLine[gi][k];
                const segment = p.code.slice(cursors[gi], bpos);
                rebuiltArr[gi] += segment;
                cols[gi] += segment.length;
                if (cols[gi] < target) {
                    rebuiltArr[gi] += ' '.repeat(target - cols[gi]);
                    cols[gi] = target;
                }
                rebuiltArr[gi] += '{';
                cols[gi] += 1;
                cursors[gi] = bpos + 1;
            }
        }

        // Finish each line with the remainder and emit
        for (let gi = 0; gi < group.length; gi++) {
            const p = group[gi];
            const tail = p.code.slice(cursors[gi]);
            const rebuilt = rebuiltArr[gi] + tail;
        const needsSpaceBeforeComment = p.comment && rebuilt.trim().length > 0 && p.spaceBeforeComment;
        const composed = p.indent + rebuilt + (p.comment ? (needsSpaceBeforeComment ? ' ' : '') + p.comment : '');
            out.push(composed);
        }

        i = j;
    }

    // Ensure trailing newline at EOF
    return out.join('\n');
}

function findLineCommentStart(line: string): number {
    let inString = false;
    let escape = false;
    for (let i = 0; i < line.length; i++) {
            const ch = line.charAt(i);
        if (escape) {
            escape = false;
            continue;
        }
        if (ch === '\\') {
            escape = true;
            continue;
        }
        if (ch === '"') {
            inString = !inString;
            continue;
        }
            if (!inString && ch === '/' && i + 1 < line.length && line.charAt(i + 1) === '/') {
            return i;
        }
    }
    return -1;
}

type EqualsMode = 'default' | 'both-sides';

function normalizeCodeSegment(code: string, opts?: { equalsMode?: EqualsMode }): string {
    const equalsMode: EqualsMode = opts?.equalsMode ?? 'default';
    // State-machine to normalize around '=' and preserve strings
    let out = '';
    let inString = false;
    let escape = false;
    for (let i = 0; i < code.length; i++) {
            const ch = code.charAt(i);
        if (escape) {
            out += ch;
            escape = false;
            continue;
        }
        if (ch === '\\') {
            out += ch;
            escape = true;
            continue;
        }
        if (ch === '"') {
            out += ch;
            inString = !inString;
            continue;
        }
        // Replace tabs by spaces outside strings to make alignment deterministic
        if (!inString && ch === '\t') {
            out += ' ';
            continue;
        }
        if (!inString && ch === '=') {
            const lastNonSpace = (() => {
                for (let k = out.length - 1; k >= 0; k--) {
                    const c = out.charAt(k);
                    if (c !== ' ' && c !== '\t') { return c; }
                }
                return '';
            })();
            const isComparator = lastNonSpace === '>' || lastNonSpace === '<' || lastNonSpace === '!' || lastNonSpace === '=';
            if (equalsMode === 'both-sides' && !isComparator) {
                // Exactly one space before and after assignment '='
                out = out.replace(/[ \t]+$/g, '');
                if (out.length === 0 || !/[ \t]$/.test(out)) {
                    out += ' ';
                }
                out += '=';
                while (i + 1 < code.length && /[ \t]/.test(code[i + 1])) { i++; }
                out += ' ';
                continue;
            } else if (isComparator) {
                // Glue comparator pairs like ">=", "<=", "==", "!=" without inserting spaces between the two chars
                // Remove any spaces immediately before '=' to glue previous operator
                out = out.replace(/[ \t]+$/g, '');
                out += '=';
                // Do not force a space after; preserve following spaces (collapsed later if multiple)
                continue;
            } else {
                // Default: no space before '=', exactly one space after
                out = out.replace(/[ \t]+$/g, '');
                out += '= ';
                // Skip any number of spaces after '=' so we end up with one
                while (i + 1 < code.length && /[ \t]/.test(code[i + 1])) { i++; }
                continue;
            }
        }
        out += ch;
    }

    // Brace spacing (outside strings already handled above)
    // '{X' -> '{ X'
    out = out.replace(/\{\s*(?=\S)/g, '{ ');
    // 'Y}' -> 'Y }'
    out = out.replace(/(\S)\s*\}/g, '$1 }');
    // Ensure adjacent braces are separated by exactly one space, handling overlaps
    out = ensureBraceSeparation(out);
    // Collapse multiple spaces around keywords like '{  Champ' -> '{ Champ'
    out = out.replace(/\{\s{2,}/g, '{ ');
    // Collapse inner repeated spaces between non-space tokens: 'A   B' -> 'A B'
    out = out.replace(/(\S)[ \t]{2,}(\S)/g, '$1 $2');

    return out;
}

function braceDelta(code: string): number {
    let inString = false;
    let escape = false;
    let open = 0;
    let close = 0;
    for (let i = 0; i < code.length; i++) {
        const ch = code[i];
        if (escape) { escape = false; continue; }
        if (ch === '\\') { escape = true; continue; }
        if (ch === '"') { inString = !inString; continue; }
        if (!inString) {
            if (ch === '{') { open++; }
            else if (ch === '}') { close++; }
        }
    }
    return open - close;
}

function getBracePositionsOutsideStrings(code: string): number[] {
    const positions: number[] = [];
    let inString = false;
    let escape = false;
    for (let i = 0; i < code.length; i++) {
        const ch = code[i];
        if (escape) { escape = false; continue; }
        if (ch === '\\') { escape = true; continue; }
        if (ch === '"') { inString = !inString; continue; }
        if (!inString && ch === '{') { positions.push(i); }
    }
    return positions;
}

function updateContextStack(stack: (string | null)[], code: string): void {
    let inString = false;
    let escape = false;
    for (let i = 0; i < code.length; i++) {
        const ch = code[i];
        if (escape) { escape = false; continue; }
        if (ch === '\\') { escape = true; continue; }
        if (ch === '"') { inString = !inString; continue; }
        if (inString) { continue; }
        if (ch === '{') {
            // Look ahead for identifier before '='
            let j = i + 1;
            while (j < code.length && /\s/.test(code[j])) { j++; }
            let k = j;
            while (k < code.length && /[A-Za-z0-9_]/.test(code[k])) { k++; }
            const ident = code.slice(j, k);
            let m = k;
            while (m < code.length && /\s/.test(code[m])) { m++; }
            if (ident && m < code.length && code[m] === '=') {
                stack.push(ident);
            } else {
                stack.push(null);
            }
        } else if (ch === '}') {
            if (stack.length > 0) { stack.pop(); }
        }
    }
}

function ensureBraceSeparation(text: string): string {
    let res = '';
    let i = 0;
    while (i < text.length) {
        const ch = text[i];
        res += ch;
        if (ch === '{' || ch === '}') {
            let j = i + 1;
            while (j < text.length && (text[j] === ' ' || text[j] === '\t')) { j++; }
            const next = j < text.length ? text[j] : '';
            if (next === '{' || next === '}') {
                // ensure exactly one space between braces (always append one and skip existing spaces)
                res += ' ';
                // skip over any spaces so next loop processes the next brace
                i = j - 1;
            }
        }
        i++;
    }
    return res;
}
