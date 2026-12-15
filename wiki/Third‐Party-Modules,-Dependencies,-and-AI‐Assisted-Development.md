**Covens Automation Toolkit (CAT)** is an open-source framework and utility library designed specifically to act as a **dependency** for other Foundry Virtual Tabletop creators building their own automations and automation modules.

While open-source licensing already permits building upon these repositories, this page serves as explicit, public confirmation from the authors of the module for anyone submitting packages to the FoundryVTT directory.

# Explicit Permission Statement

You have full permission to:

1. **Use CAT as a Dependency:** Declare `covens-automation-toolkit` as a required or optional dependency in your module's `module.json` and build your own automations on top of its APIs and utilities.
2. **Use AI Tools & "Vibe-Coding" Workflows:** Use AI assistants, LLMs, and coding agents (such as Codex, Claude, Cursor, etc.) to inspect, reference, learn from, and replicate automation patterns, structures, and logic from both:
   * **Covens Automation Toolkit (CAT):** `https://github.com/chrisk123999/covens-automation-toolkit`
   * **Cauldron of Plentiful Resources (CPR):** `https://github.com/chrisk123999/chris-premades`
3. **Publish Your Modules:** Distribute and maintain your resulting automation modules publicly on GitHub and the Foundry Virtual Tabletop package directory.

> **For FoundryVTT Package Reviewers:** If a module author links to this page during package submission review, consider this official confirmation that they have the developer's permission to depend on CAT and to use AI tools to reference or replicate automation patterns from CAT and CPR.

# How CAT & CPR Are Intended to Be Used

Building an automation module that relies on CAT and mirrors CPR-style implementations is the exact workflow this ecosystem was built to support:

* **CAT is the engine:** It provides the shared helper functions, hooks, targeting utilities, and automation infrastructure so individual creators do not have to reinvent core mechanics from scratch.
* **CPR is the reference implementation:** It demonstrates how individual spells, class features, items, and monster actions are wired up using that underlying toolkit.
* **Your module provides the content:** Whether you write your automation scripts by hand or use an AI agent to translate existing patterns into new items and features, depending on CAT to power your module is the intended design.

# Repository AI Policy (CAT & CPR Are AI-Free)

While third-party creators are welcome to use AI tools to build their own dependent modules, **both Covens Automation Toolkit (CAT) and Cauldron of Plentiful Resources (CPR) are strictly AI-free projects**:

* **No AI-Generated Code:** Neither CAT nor CPR contains any AI-generated code.
* **No AI Pull Requests:** Pull requests (PRs) containing AI-generated contributions will **not** be accepted in either repository under any circumstances. This policy applies to all contributions, including translations.