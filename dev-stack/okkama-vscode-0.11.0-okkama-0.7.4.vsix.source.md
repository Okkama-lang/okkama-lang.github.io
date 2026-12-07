# Okkama VS Code extension for Dev Stack 0.7.4

This VSIX was built from [Okkama v0.7.4, pinned source](https://github.com/Okkama-lang/okkama/tree/ff74aa0aaf2ef922e3928179ca26634ef4c72faf/vscode-okkama) and its checked-in npm lockfile. It includes the project's GPL-3.0 license and the bundled dependencies' license files. Packaging adds the upstream repository pointer to the manifest and copies the upstream root LICENSE; extension code and grammar are unchanged.

Build from the pinned source directory with `npm ci --omit=dev --ignore-scripts --no-audit --no-fund`, then `npx --yes @vscode/vsce@3.7.1 package` after the two packaging metadata steps above. The SHA-256 of this published binary is `7044f39c369fa7b3f6844d5a334aa80fbfd808b50c18f188c13988ab56e737c7`.

To install manually, open the project **in the Dev Container**, then select **Extensions: Install from VSIX…** and choose this file.
