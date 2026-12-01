# Gobo Eiffel for Visual Studio Code

Bring the power of the
[*Gobo Eiffel*](https://www.gobosoft.com) toolchain directly into
Visual Studio Code, providing full language support for the
[Eiffel programming language](https://en.wikipedia.org/wiki/Eiffel_%28programming_language%29).
This extension lets you **edit, navigate, compile, run and debug Eiffel
programs** seamlessly — ideal for both **beginners discovering
Eiffel** and **experienced developers** who want an efficient workflow.

## 🚀 Quick Start

Start coding in Eiffel **instantly** — from a single file to full
multi-library projects.  
Gobo Eiffel supports both a simple **Beginner workflow** and an
advanced **Workspace + ECF workflow**.

### 1️⃣ Beginner: Hello World

New to Eiffel? Start with a minimal project in seconds:

1. Open an empty folder in VS Code.

2. Create a new Eiffel project:
   * Open the *Command Palette* with `Ctrl+Shift+P` (or `Cmd+Shift+P`
     on MacOS).
   * Type `Gobo Eiffel` and select
     [**Gobo Eiffel: Create Eiffel Project...**](https://gobo-eiffel.github.io/gobo-vscode/doc/create_eiffel_project.html).
   * Enter a project name such as `hello_world` and press
     `Enter`.

3. If this is your first time using the extension, VS Code will guide you through
   [installing Gobo Eiffel](https://gobo-eiffel.github.io/gobo-vscode/doc/select_gobo_eiffel_installation.html).

4. A ready-to-run Eiffel project is created automatically, including
   its ECF configuration file.

You can now edit, customize, [compile and run](https://gobo-eiffel.github.io/gobo-vscode/doc/hello_world.html)
your Eiffel program directly from VS Code.

### 2️⃣ Advanced: Workspace with ECF File

For larger Eiffel projects with multiple classes, libraries, or
targets:

1. Open your Eiffel project folder in VS Code.

2. When prompted, select the **workspace ECF file**, target,
   and optional environment variables used by the project.

3. The extension automatically enables advanced Eiffel tooling
   across the workspace, including:

   * **Code navigation** (definitions, implementations, type definitions)
   * **Feature callers/callees exploration**
   * **Client/supplier relationship analysis**
   * **Inheritance hierarchy exploration**
   * **Contract view**
   * **Context-aware code completion**
   * **Inline error reporting**
   * **Compilation, execution and debugging**

## 🧩 At a Glance

| Capability | Description |
| ---------- | ----------- |
| Syntax highlighting | Full Eiffel syntax grammar with modern highlighting |
| Code completion | Context-aware completion for classes and features |
| Navigation | Jump to definitions, implementations and types |
| Hierarchy exploration | Call hierarchy, client/supplier relationships and inheritance trees |
| Contract view | Class text with no implementation details |
| Compilation | Compile, run and debug Eiffel programs directly from VS Code |
| Error reporting | Inline errors and integration with the Problems panel |
| Execution | Launch configurations |
| Integrated terminal | Preconfigured Gobo Eiffel command-line environment |

## ✨ Features

* **Syntax highlighting & language support**

  Eiffel keywords, comments and strings are highlighted using an
  up-to-date Eiffel grammar.

  ![Syntax highlighting example](images/syntax_highlighting.png)

* **Code completion**

  Intelligent auto-completion for Eiffel code as you type, including
  class names, feature names, and context-aware suggestions based on
  the current scope and static type information.

  ![Code Completion](images/code_completion.gif)

* **Feature navigation**

  Quickly jump to a feature or feature clause within the current
  class from the *Outline* panel.

  ![Feature Navigation](images/feature_navigation.gif)

* **Feature signatures**

  Hover to view variable types and feature signatures and contracts directly in
  tooltips.

  ![Feature Signature](images/feature_signature.gif)

* **Go to definition**

  Navigate instantly to the definition of variables and features
  using the contextual menu.

  ![Go To Definition](images/go_to_definition.gif)

* **Inline error reporting**

  Compilation errors appear as you type, with red squiggles in the
  *Editor* and entries in the *Problems* panel.
  Click an error to jump directly to its location.

  ![Errors in Problems panel](images/problems.png)

* **Integrated Eiffel Terminal**

  Open a preconfigured terminal with *Gobo Eiffel*'s environment
  set up automatically, ready for command-line use.

  ![Integrated terminal](images/new_gobo_eiffel_terminal.gif)

* **Compile & run from VS Code**

  * Command to
    [compile the current Eiffel file](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html)
    from the *Command Palette* or contextual menus.
  * Automatically run after compilation in the *Terminal* panel.
  * Set arguments and environment variables using *Launch
    Configurations*.
  * Generate and use ECF files for more advanced compilation
    settings.

  ![Compile & Run Eiffel File](images/compile_and_run_in_terminal.gif)

* **Debugging support**

  Easily create
  [launch configurations](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_debug_console.html)
  for your Eiffel programs.
  Pass custom arguments and environment variables, and choose
  between compile & run, compile-only or run-only modes from the
  *Run And Debug* panel or by pressing `F5`. The Eiffel debugger
  lets you:
  * Set breakpoints to pause execution at specific locations in the
    source code.
  * Step through the program one statement at a time, with support for
    stepping into, over, and out of features.
  * Pause and resume program execution.
  * Stop on Eiffel exceptions, with configurable exception breakpoints,
    including precondition and postcondition violations.
  * Inspect the call stack, feature arguments, local variables, and object
    attributes while execution is paused.
  * Expand objects to explore their attributes and inspect their values.

  ![Compile & run Eiffel in Debugger](images/compile_and_run_in_debugger.gif)

* **Automatic installation of Gobo Eiffel binaries**

  If needed, the extension can
  [download and install](https://gobo-eiffel.github.io/gobo-vscode/doc/select_gobo_eiffel_installation.html)
  *Gobo Eiffel* and automatically check for updates.

## 🧭 Code Navigation

The Gobo Eiffel extension provides rich navigation features that are
fully integrated with standard VS Code commands and tailored to the
Eiffel language.

You can quickly explore classes, features, inheritance hierarchies,
and type relationships across your entire workspace, including
library code.

### Symbol Navigation

* [Go to Definition](https://gobo-eiffel.github.io/gobo-vscode/doc/go_to_definition.html):
  Navigate to the declaration of features, variables, classes,
  arguments, locals, and other Eiffel symbols.
* [Go to Type Definition](https://gobo-eiffel.github.io/gobo-vscode/doc/go_to_type_definition.html):
  Jump directly to the class that defines the type of a symbol.
* [Go to Implementations](https://gobo-eiffel.github.io/gobo-vscode/doc/go_to_implementations.html):
  Explore precursors and redeclarations of features across ancestor
  and descendant classes.
* [Class and Feature Search](https://gobo-eiffel.github.io/gobo-vscode/doc/class_and_feature_search.html):
  Quickly search for classes and features using the VS Code search
  bar and symbol navigation commands.

### Hierarchy Exploration

Understand relationships between features and classes through
call hierarchies, dependency relationships, and inheritance trees.

* [Feature Callers/Callees](https://gobo-eiffel.github.io/gobo-vscode/doc/feature_callers_callees.html):
  Explore features that call or are called by a given feature.
* [Client/Supplier Classes](https://gobo-eiffel.github.io/gobo-vscode/doc/client_supplier_classes.html):
  Explore the client and supplier relationships of a given class.
* [Ancestor/Descendant Classes](https://gobo-eiffel.github.io/gobo-vscode/doc/ancestor_descendant_classes.html):
  Navigate the inheritance hierarchy of a class.

### Contract View

* [Show Contract View](https://gobo-eiffel.github.io/gobo-vscode/doc/contract_view.html): Show interface representation of the class with no implementation details.
* [Show Flat Contract View](https://gobo-eiffel.github.io/gobo-vscode/doc/contract_view.html#flat-contract-view): Show contract view which also includes inherited features and invariants.

## ⚙️ User Settings

You can customize the extension in VS Code's **Settings**
(File → Preferences → Settings → Extensions → Gobo Eiffel)
or via `settings.json`.

| Setting | Description | Default |
| ------- | ----------- | ------- |
| **`gobo-eiffel.automaticUpdateCheck`** | Automatically checks for new Gobo Eiffel releases. | `true` |
| **`gobo-eiffel.ignoreClassesNotInSystem`** | Disable reporting of validity errors in classes that are not reachable from the root class. | `false` |
| **`gobo-eiffel.ignoreUnusedLocalVariables`** | Disable reporting of unused local variable warnings. | `false` |
| **`gobo-eiffel.useNightlyBuild`** | Use Gobo Eiffel nightly build instead of the latest release. | `false` |
| **`gobo-eiffel.workspaceEcfFile`** | ECF file to analyze Eiffel classes in current workspace. | `null` |
| **`gobo-eiffel.workspaceEcfTarget`** | Target in ECF file to analyze Eiffel classes in current workspace. | `null` |
| **`gobo-eiffel.workspaceEnvironmentVariables`** | Environment variables used when resolving ECF files. | `{}` |

The last three settings are *workspace-specific settings* used to
specify the [workspace ECF file](https://gobo-eiffel.github.io/gobo-vscode/doc/workspace_ecf_file.html),
which allows the Eiffel analyzer to discover and analyze the
classes used in the current project.

> You can also create multiple launch configurations in
> `.vscode/launch.json` with different arguments or environment
> variables for each program.

## 📦 Commands

All commands are available from the **Command Palette** or
contextual menus:

* [Compile & Run With Workspace ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#compile--run-with-workspace-ecf-file)
* [Compile With Workspace ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#compile-with-workspace-ecf-file)
* [Run With Workspace ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#run-with-workspace-ecf-file)
* [Lint With Workspace ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#lint-with-workspace-ecf-file)
* [Compile & Run With Current ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#compile--run-with-current-ecf-file)
* [Compile With Current ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#compile-with-current-ecf-file)
* [Run With Current ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#run-with-current-ecf-file)
* [Lint With Current ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#lint-with-current-ecf-file)
* [Compile & Run Eiffel File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#compile--run-eiffel-file)
* [Compile Eiffel File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#compile-eiffel-file)
* [Run Eiffel File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#run-eiffel-file)
* [Lint Eiffel File](https://gobo-eiffel.github.io/gobo-vscode/doc/compile_and_run_in_terminal.html#lint-eiffel-file)
* [Show Contract View](https://gobo-eiffel.github.io/gobo-vscode/doc/contract_view.html)
* [Show Flat Contract View](https://gobo-eiffel.github.io/gobo-vscode/doc/contract_view.html#flat-contract-view)
* [Create Eiffel Project](https://gobo-eiffel.github.io/gobo-vscode/doc/create_eiffel_project.html)
* [Create ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/create_ecf_file.html)
* [Select Workspace ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/workspace_ecf_file.html#select-workspace-ecf-file)
* [Select Current File as Workspace ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/workspace_ecf_file.html#select-current-file-as-workspace-ecf-file)
* [Show Workspace ECF File](https://gobo-eiffel.github.io/gobo-vscode/doc/workspace_ecf_file.html#show-workspace-ecf-file)
* [Set Environment Variables](https://gobo-eiffel.github.io/gobo-vscode/doc/workspace_ecf_file.html#set-environment-variables)
* [New Gobo Eiffel Terminal](https://gobo-eiffel.github.io/gobo-vscode/doc/new_gobo_eiffel_terminal.html)

## 📚 More Information

* [Gobosoft](https://www.gobosoft.com)
* [Gobo Eiffel Documentation](https://www.gobosoft.com/eiffel/gobo)
* [Gobo Eiffel Code Repository](https://github.com/gobo-eiffel/gobo)
* [Eiffel Language Reference](https://www.eiffel.org)

---

Happy Eiffel coding in VS Code! 🚀
