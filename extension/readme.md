# MTC Language Support for VS Code

This extension adds basic navigation features for the **MTC** language in Visual Studio Code.

## Features

- **Go to Definition**  
  - Definitions are written as:
    ```mtc
    { MyModel= ... }
    ```
  - References are written as:
    ```mtc
    { Modele= MyModel }
    ```
  - You can `Ctrl+Click` (or `F12`) on `MyModel` in a reference, and VS Code will jump to its definition.

- Works across the entire workspace (searches `.mtc` files).

---

## Installation

### From VSIX
1. Build the extension:
   ```bash
   npm install
   npm run compile
   vsce package
