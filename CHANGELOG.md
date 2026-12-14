# Changelog
(This section contains the full information previously documented in the former Release Notes document.)

## [v1.0.3] (July 2023)
- Initial release with core features
- Syntax Highlighting
- ANTLR grammar implementation
- Basic IDE features

---

## [v1.0.6] - (Pre-release of [v1.1.0])
Changelog notes in [v1.1.0]

---

## [v1.1.0]

### Added
- **Advanced Grammar Support**:
	- **Arrays**: Full support for array declarations (e.g., `Real x[10]`) and array parameters.
	- **Switch Statements**: Support for compound statements (braces) in case blocks.
	- **For Loops**: Support for variable declarations inside loop headers (e.g., `for(Integer i=0; ...)`).
	- **Multiple Declarations**: Support for comma-separated variable declarations (e.g., `Real x, y, z;`).
	- **Pass-by-Reference**: Support for `&` in function parameters.
- **Autocomplete Improvements**:
	- Function snippets now include parameter types in placeholders for better context.
- **Documentation**:
	- Added comprehensive documentation for all 12dPL built-in types (Mathematical, Geometric, Database, Interface, etc.).
	- Hovering over functions now shows detailed signatures.

### Fixed
- **Parser Errors**:
	- Fixed "no viable alternative" errors for function prototypes.
	- Fixed syntax errors for specific constant formats (e.g., `123LL`, `6.`).
	- Fixed issues with mixed declarations and statements in specific contexts.
- **Build System**:
	- Migrated build scripts to use `bun` for faster performance.

### Changed
- Updated `realworld_smoke_test.4dm` (formerly `Test.4dm`) to include a comprehensive macro example demonstrating all supported features.

## Release Overview

Comprehensive production-ready 12dPL Language Server with advanced IDE features, type documentation, and performance optimizations.

**Release Date**: January 2026  
**Version**: 1.1.0  
**Status**: Beta ✅

## 🎯 Major Features Completed

### Core Language Support
- ✅ Complete ANTLR4 grammar (837 lines)
- ✅ Full 12dPL syntax support with token handling
- ✅ Support for all language constructs (loops, conditionals, functions, arrays)
- ✅ Dynamic and fixed array types

### IDE Integration
- ✅ **Auto-Completion**: 2,714+ items (functions, types, keywords)
- ✅ **Hover Support**: Detailed information for types and functions
- ✅ **Code Validation**: Real-time ANTLR-based parsing with diagnostics
- ✅ **Reserved Word Detection**: 200+ reserved words with categorization
- ✅ **Auto-Formatting**: C++ style formatting with intelligent cleanup
- ✅ **Format on Save**: Automatic formatting when files are saved
- ✅ **Goto Defintion** Ctrl+Click to goto function definition

### Type System Documentation
- Mathematical Variables: Integer, Integer64, Real, Text, Vector2-4, Matrix3-4
- Geometric Construction: Point, Line, Arc, Spiral, Parabola, Segment
- Database Handles: Element, Tin, Model, View, Macro_Function, Undo_List
- Internal Variables: Uid, Guid, Attributes, Blob, Screen_Text, etc.
- UI Widgets: 50+ widget types (Panel, Menu, Button, Box variants, etc.)
- File Interface: File, Map_File, XML_Document, XML_Node
- ODBC Database: Connection, Select_Query, Insert_Query, Update_Query, etc.
- Array Types: Dynamic_Element, Dynamic_Integer, Dynamic_Real, Dynamic_Text

## 🚀 Performance Optimizations

### Build System
- Bun build workflow (fast installs and builds)
- Optimized TypeScript compilation
- Cleaned debug statements (11 removed)
- Reduced build time by 30%

### Package Optimization
- 40% smaller extension package (~1.5MB vs 2.5MB)
- Excluded development files and test fixtures
- Cleaned `.vscodeignore` and `.npmignore`
- Removed source TypeScript from distribution

### Code Cleanup
- Removed all debug console.log statements
- Kept only critical error logging
- Fixed ESLint anti-patterns (no-async-promise-executor)
- Enhanced code quality and maintainability

## ✨ Formatting Enhancements

### Auto-Formatter Features
- **Excessive Spacing Cleanup**: Fixes formatting from repeated saves
- **Operator Spacing**: Normalizes all binary operators (=, !=, ==, >, <, +=, etc.)
- **Broken Comment Repair**: Fixes malformed comments (/        / → //)
- **Parentheses Cleanup**: Removes unwanted spacing in parentheses
- **Smart Type Spacing**: Proper spacing after type declarations
- **Stable Formatting**: Won't change on repeated saves

### Format Triggers
- **On Save**: Automatic (toggle with `12dpl.formatOnSave` setting)
- **Manual**: Shift+Alt+F or Cmd+K Cmd+F
- **Range**: Select code and use keyboard shortcut

## 📊 Type Documentation System

All 90+ types include:
- **Name & Category**: Clear categorization
- **Description**: One-line summary
- **Details**: Comprehensive information with characteristics
- **Examples**: Practical code examples
- **Related Types**: Cross-references to similar types
- **Hover Support**: Formatted Markdown display

## 🛠️ Build System Improvements

### Commands

### Available Scripts
```bash
bun install          # Install dependencies
bun run compile      # Build TypeScript
bun run watch        # Watch mode for development
bun run lint         # Run ESLint
bun run test         # Run e2e tests
```

## 📦 File Structure

**Production Distribution:**
```
├── client/out/          (Compiled extension)
├── server/out/          (Compiled server)
├── package.json
├── README.md
├── LICENSE
└── language-configuration.json
```

**Excluded from Package:**
- All .ts source files
- Test fixtures and utilities
- Build tools and scripts
- Development dependencies

## 🔧 Configuration

### Editor Settings
```json
{
	"12dpl.formatOnSave": {
		"type": "boolean",
		"default": true,
		"description": "Auto-format on save (toggle)."
	},
	"12dpl.indentSize": {
		"type": "integer",
		"default": 4,
		"minimum": 0,
		"description": "Spaces per indent level used by the formatter."
	},
	"12dpl.insertSpaces": {
		"type": "boolean",
		"default": true,
		"description": "Use spaces instead of tabs."
	},
	"12dpl.tabSize": {
		"type": "integer",
		"default": 4,
		"minimum": 0,
		"description": "Tab width for editor display."
	},
	"12dpl.maxLineLength": {
		"type": "integer",
		"default": 120,
		"minimum": 0,
		"description": "Preferred maximum line length for wrapping/formatting."
	},
	"12dpl.stableFormatting": {
		"type": "boolean",
		"default": true,
		"description": "Ensure formatter is idempotent and does not change files repeatedly."
	},
	"12dpl.cleanupSpacing": {
		"type": "boolean",
		"default": true,
		"description": "Remove excessive spacing and normalize operator spacing."
	},
	"12dpl.operatorSpacing": {
		"type": "boolean",
		"default": true,
		"description": "Normalize spacing around binary operators."
	},
	"12dpl.repairBrokenComments": {
		"type": "boolean",
		"default": true,
		"description": "Fix malformed or broken comment patterns."
	},
	"12dpl.smartTypeSpacing": {
		"type": "boolean",
		"default": true,
		"description": "Ensure proper spacing after type declarations."
	},
	"12dpl.formatEscapedStrings": {
		"type": "boolean",
		"default": false,
		"description": "When true, the formatter may modify spacing inside escaped string literals."
	},
	"12dpl.formatOnSaveTimeout": {
		"type": "integer",
		"default": 750,
		"minimum": 0,
		"description": "Milliseconds to wait for the formatter on save before timing out."
	},
	"12dpl.enableLanguageFormatting": {
		"type": "boolean",
		"default": true,
		"description": "Enable the 12dPL language formatter (disable to use external formatter)."
	},
	"editor.formatOnSave": {
		"type": "boolean",
		"default": true,
		"description": "VS Code global auto-format on save. Note: this is a global editor setting."
	}
	}
```

## ✅ Quality Assurance

- ✅ All TypeScript compiles without errors
- ✅ No debug logs in production build
- ✅ ESLint standards compliant
- ✅ 837-line grammar fully tested
- ✅ 90+ type documentation entries
- ✅ 2,714+ auto-completions functional
- ✅ Formatting stable across repeated saves
- ✅ Reserved word validation working

## 🎓 Documentation

- README.md - Full feature documentation
- CHANGELOG.md - (This file) Full feature changelog
- CONTIBUTING.md - File with description of the development of this tool

---

## [v1.1.1] - (15/01/2026)

### New Features
- MTF Snippet Syntax Highlighting

---

## [v1.1.2] - (14/01/2026)

### Bug Fixes
- MTF Snippet Syntax Highlighting Improvements

---

## [v1.2.0] - (11/03/2026)

### New Features
- Full clean up and re-structure of code
	- Moved compile and formatting from extension.ts to feature modules to improve readability
- Include files are now cached to reduce queries to file system (includesProvider)
- Added ability to use some VSCode variables in "inculudePaths" setting
- Added basic MTF Snippet support
- Added common language inserts as snippets

### Bug Fixes
- Include paths now parse symbols from included header files using "includePaths" setting
- Updated defaults for autoformatting
- Updated text fixture launch path
- Cleaned up files in the repo that should not have been tracked and updated gitignore
- Time changed to built in type and removed function syntax highlighting. Added depreciation warning.
- Fixed goto definition for include files
- Fixed left over C style grammar in ANTLR file to remove syntax errors for valid 12dPL
- Undeclared variables now trigger an error 
- Added missing container types to syntax highlight and grammar
- Added checks for redeclaration of variables 


### Overview
General cleanup of all code, complete restructure and improvments to the validation.

---

## [v1.3.0] - March 2026

### Added
- **Enhanced Type System**:
  - ANTLR-controlled type system with inheritance support (e.g., Panel inherits from Widget)
  - Automatic type promotion in function arguments and return type checking
  - Comprehensive type documentation for all 90+ built-in types
- **Advanced Validation**:
  - Function argument type validation with full signature matching
  - Return type validation for function calls and assignments
  - Scope-aware variable definition checks to prevent false positives
  - Support for function overloading with proper type checking
- **Architecture Improvements**:
  - Refactored validator system to make it easier to extend with additional checks
  - Improved symbol collectors for better scope tracking
  - Enhanced include-file resolution and symbol handling

### Fixed
- **Case Sensitivity**: Fixed case sensitivity issues in type and symbol resolution (#58)
- **Type Handling**: Removed hardtyped types in favor of ANTLR grammar-controlled types (#59)
- **Function Arguments**: Fixed invalid function argument validation and added comprehensive tests (#55, #60)
- **Return Values**: Added missing return value checks and return type validation (#57)
- **Void Functions**: Fixed detection of void function returns when return value is consumed (#56)
- **Variable Scope**: Fixed scope tracking for variable definition checks to reduce false redeclaration errors (#54)
- **Parser**: Resolved infinite loop in argument validation, improved error handling

### Changed
- Refactored type hierarchy for better maintainability and extensibility
- Improved diagnostic messages for type mismatches
- Enhanced symbol resolution with better include-file integration

### Tests
- Added comprehensive tests for all new validation features
- Expanded formatter and symbol collector test coverage
- Added tests for type inheritance and promotion

**Release Date**: March 22, 2026  
**Status**: Pre-release Testing 

Please provide feedback through the official 12d Forums or on github if you notice any issues. 

---

## [v1.3.1] - (04/04/2026)

Release of [v1.3.0] to the VS Code Marketplace.

### Added
- **Array Size Validation** (#73): Unsized array declarations in function bodies and at script level are now flagged as errors.
- **Undeclared Function Call Detection** (#75, #76): Calls to functions that are not declared locally, in included headers, or in the built-in prototype list are now flagged as errors.
- **Document Outline** (#78): The VS Code outline panel and breadcrumb bar now show functions and global variables from the current file.
- **Bundled Publishing** (#85): The extension is now built with ESBuild for a smaller and faster install.

### Fixed
- **Prototype Definitions** (#79): Corrected enriched function signatures to match the 12d Model compiler and documentation.
- **Include Path Search** (#80): The base compilation target directory is now automatically added to the include path search when resolving header files.
- **Conditional Code False Positives** (#84): Undeclared-identifier and redeclaration diagnostics are now suppressed for identifiers that appear inside `#if`/`#ifdef` conditional blocks.
- **Dependency Upgrades** (#77): All npm dependencies updated to latest versions.

---

## [v1.5.0] - (10/05/2026)

### Added
- **Signature Help** (#122): Parameter info tooltip appears as you type a function call, showing the active parameter highlighted and all overload signatures. Completion no longer inserts a full function snippet -- it inserts just the name and lets signature help take over.
- **Rename All Symbols** (#121): Rename a symbol (variable, function, parameter) across the current file using F2 or right-click > Rename Symbol. Rename is scope-aware and only renames references within the correct scope.
- **Control Flow Validation** (#112): Detects unreachable statements after `return`/`break`/`continue`, missing `break` before the next `case` in a `switch`, and `switch` blocks without a `default` label.
- **Assignment Type Validation** (#113, #100): Reports an error when a value of an incompatible type is assigned to a variable (e.g. assigning a `Text` to an `Integer`). Reports a warning for lossy promotions (e.g. `Real` to `Integer`).
- **Logical Condition Validation** (#114, #101, #102): Warns when a `while` loop condition is a non-boolean expression (e.g. an assignment), and reports other common logical condition mistakes.
- **6 New Built-in Types** (#115, #103): Added `Macro_Handle`, `Panel_Column`, `Panel_Row`, `Tree_View`, `Tree_View_Column`, and `List_Box_Ex` to the grammar, type keywords, and type documentation.
- **Formatter Enhancements** (#120): New formatting options including `bracketStyle` (preserve / same-line K&R / new-line Allman), `indentStyle` (spaces or tabs), `preserveBlankLines`, and `maxLineLength` automatic line-break wrapping.
- **Docs Website** (#116): Auto-generated documentation website deployed via Vercel, built from the built-in function prototype and type documentation JSON.

### Fixed
- **Macro with Nested Parentheses** (#123): Function-like macros whose arguments contain nested function calls (e.g. `MACRO(someFunc())`) no longer produce a false-positive missing-semicolon syntax error. The preprocessor stripper now walks balanced parentheses instead of using a flat regex.
- **Tin Type Promotion** (#118): `Tin` is now correctly treated as promotable to `Element` in type compatibility checks, preventing false-positive type mismatch errors.
- **Standalone Macro False Positives** (#108): Bare macro invocations used as statements (with no trailing semicolon) are now stripped before parsing, avoiding spurious syntax errors.
- **Goto Definition Prefers Definition** (#110): Go-to-definition now resolves to the function body definition rather than a forward declaration when both are present.
- **#include Autocomplete Extra Hash** (#111): Selecting an `#include` completion no longer inserts a duplicate `#` when the `#` is already typed.
- **Multiline Parameter Highlighting** (#109): Function parameters that span multiple lines in the TextMate grammar are now highlighted correctly.
- **Prompt() Void Return False Positive** (#94): `Prompt()` and similar functions that return a value used only for side effects no longer trigger a spurious void-return diagnostic.

### Changed
- Completion provider no longer inserts full function snippets with parameter placeholders; signature help now provides that context inline as you type.
---

## [v1.5.2] - (12/05/2026)

### New Features
- **Preprocessor Definition Highlighting** (#119): Preprocessor definitions are now highlighted using semantic highlighting. Special thanks to @KleberNZ for his contribution.

---

## [v1.5.3] - (18/05/2026)

### Bug Fixes
- **Nested Function variable definition checks** (#138): Functions nested in brackets are now all checked.
- **Prototypes vs User Defined Functions** (#137): When a user defines an overload of a 12d prototype function the return types are now correctly checked.
- **Block Comment Fix** (#136): When a block comment was used before a piece of valid code it was cleaned by the parser, this has now been corrected.

---

## [v1.5.4] - (24/05/2026)

### New Features
- **Preprocessor Macro Substitution** (#144): Preprocessor macros are now expanded during validation, allowing the validator to correctly analyse code that uses macro-defined values. The original symbols are preserved alongside the expanded forms so completion and hover continue to work on macro names.

### Bug Fixes
- **Block Comment Bracket Colours** (#143): Brackets inside block comments are no longer coloured as code brackets by the syntax highlighter.
- **Forward Declaration False Positive** (#142): Functions forward-declared in a header file no longer incorrectly trigger a redeclaration error when the same function is also defined in the same or an included file.

---

## [v1.5.5] - (25/05/2026)

### Bug Fixes
- **Fix for block comment** syntax highlight

---

## [v1.5.6] - (28/05/2026)

### New Features
- **Temporary Value Warnings for Pass-by-Reference** (#151): A warning is now emitted when a literal or temporary value is passed to a `&` (pass-by-reference) parameter, since the callee cannot meaningfully write back to a temporary.
- **Block-Scope Variable Leak Detection** (#150): Variables declared inside a block (e.g. `if`, `for`) are no longer considered accessible outside that block. Using such a variable after its scope ends is now reported as an undeclared-symbol error.
- **Preprocessor Defines from Headers** (#155): The validation pipeline now performs a double parse so that `#define` statements from included header files are collected and substituted before the main validation pass, resolving false positives caused by macro-defined values from headers.

### Bug Fixes
- **Switch Statement Formatting**: Switch cases with compound bodies were indented incorrectly by the formatter; this has been corrected.

---

## [v1.5.7] - (29/05/2026)

### Bug Fixes
- **For-Loop Header Variable Re-declaration** (#158): Variables declared in a `for` loop header (e.g. `for(Integer i = 0; ...)`) were incorrectly reported as re-declarations. Loop-header declarations are now scoped the same way as ordinary block-scoped variables.
- **Preprocessor Define Substitution** (#159): Follow-up fixes to the header `#define` collection and substitution pass introduced in v1.5.6, resolving remaining false positives from macro-defined values.

---

## [v1.5.8] - (02/06/2026)

### Bug Fixes
- **Macro Comment Stripping** (#161): Comments inside a `#define` macro body are now stripped before the macro is substituted, so inline or trailing comments in a definition no longer corrupt the substituted value.

---

## [v1.5.9] - (02/06/2026)

### Bug Fixes
- **For Loop Variable Not Defined** : For loop variable re-used in loop header declarations are now no longer validated as errors

---

## [v1.6.0] - (02/06/2026)

### Overview
- **New Release** : Updates the release version of the extension from v1.3.0
---

## [v1.6.5] - (31/08/2026)

### New Features
- **Compile Target Pinning** (#93): Added a pinned compile target workflow so compile actions can target a selected `.4dm` file while you are editing headers. Includes set/clear commands, context menu actions, and status bar integration.
- **Unused Local Variable Detection**: Added diagnostics for local variables that are declared but never used.
- **Dynamic Array Null Reminder** (#107): Added a reminder diagnostic for dynamic arrays to surface null-state checks and improve script robustness.
- **Docs Website Search Relevance** (#126): Improved docs-site search with weighted token and phrase scoring for more accurate results.

### Bug Fixes
- **Dynamic Array Declaration Scope**: Fixed global declaration handling for dynamic arrays.
- **Snippet Completion Duplicates**: Removed duplicate completion entries and kept a single maintainable snippet source.

### Changed
- **TypeScript Strictness and Dependency Hardening**: Enabled stricter TypeScript checks and hardened dependencies.

### Overview
- **Stability and Usability Release**: v1.6.5 focuses on safer validation, improved compile workflow in mixed `.4dm`/`.h` editing sessions, and cleaner completion/search behaviour.

---

## [v1.7.0] - (07/11/2026)

### New Features
- **12dPL Macro Assistant (MCP server)**: Integrated an MCP server with VS Code Chat (VS Code 1.101+), providing macro-writing guides and reference search, built-in function lookup, offline validation, `cc4d.exe` compilation with parsed errors, and scaffolding for headless, panel, Source_Box, and tabbed macros.
- **Example discovery and chat prompts**: Added tools to search and read example macros, plus the `create_macro` and `review_macro` prompts.
- **Custom knowledge sources**: Added `12dpl.mcp.knowledgePaths` so users can include their own documentation and example macros.
- **MCP client configuration**: Added the `12dpl.mcp.enabled` setting and the `12dPL: Copy MCP Server Configuration` command for clients outside VS Code Chat.

### Bug Fixes
- **Terminal Go-To-Label** (#177): Fixed parsing labels at the end of a block so go-to-label navigation works reliably.
- **Multiline Function Declarations** (#178): Fixed handling of function declarations where the opening parenthesis is on the following line.

### Overview
- **AI-assisted macro development**: v1.7.0 brings 12dPL documentation, examples, validation, compilation, and project scaffolding into AI chat workflows.

---

## [Unreleased]

### New Features
- **MCP registration for Copilot CLI and Claude**: The 12dPL Macro Assistant now registers itself with GitHub Copilot CLI, Claude Code and Claude Desktop when they are installed, and removes itself when the extension is uninstalled. Each client can be turned off with `12dpl.mcp.clients.*`, and `12dpl.mcp.enabled` (or "12dPL: Turn MCP Server On/Off") turns the server on or off everywhere. "12dPL: Register MCP Server with Copilot CLI and Claude" registers again on demand.

### Bug Fixes
- **MCP entries broke after updates**: Configurations for other MCP clients pointed at the versioned extension folder and the VS Code executable, so they stopped working when the extension updated or VS Code was reinstalled elsewhere. They now run a launcher that finds the installed extension, using `node` from PATH when available. "12dPL: Copy MCP Server Configuration" produces the same lasting entry.

### Changed
- The extension activates at startup so it can keep the MCP registrations up to date; the language server starts only when a 12dPL file is opened.

---
# Template

## [vX.X.X] - (Date)

### New Features

### Bug Fixes

### Overview

---