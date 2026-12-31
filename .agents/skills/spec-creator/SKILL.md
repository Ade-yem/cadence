---
name: spec-creator
description: >-
  Create or improve right-sized, repository-grounded feature specifications and
  implementation plans. Use when a user asks to plan a feature, create or
  review a spec, or prepare a substantial change for implementation.
---

# Specification Authoring

Create specifications that help a person or agent make and verify a change.
Prefer the smallest useful set of documents over a fixed paperwork process.
A specification describes intended work; it does not prove that the work is
implemented or approved.

## 1. Choose the right level of detail

1. Classify the request: feature, bug fix, refactor, research, or architecture
   change.
2. Check for an existing spec and the repository's spec conventions before
   creating files. Follow the established location and format. If none exist,
   use `.specs/<kebab-case-name>/` unless the user or repository directs
   otherwise. Never overwrite an existing spec without checking its purpose.
3. Right-size the deliverable:
   - Small, well-understood changes may need only a concise plan or checklist.
   - Substantial features should normally use the complete bundle below.
   - Include only sections and artifacts that help with this request. State
     briefly when an expected artifact is omitted and why.
4. Read applicable repository instructions and relevant source, tests, and
   product/design documents. Follow repository-specific skills and conventions.
   Treat source and tests as evidence of implemented behavior; label product
   documents as requirements or proposals when they are not implemented.

## 2. Resolve uncertainty without blocking unnecessarily

- Ask focused questions only when the answer materially changes scope,
  architecture, user-visible behavior, data handling, or acceptance.
- If an answer is not essential to proceed, record a reasonable assumption and
  continue. Keep unresolved decisions visible; do not silently make irreversible
  choices.
- Separate **observed evidence**, **assumptions**, **proposed decisions**, and
  **open questions**. Cite repository evidence with paths and relevant symbols
  or line numbers when available. Do not invent existing capabilities.
- Do not require the user to approve test cases before implementation. Treat
  test plans as proposals unless the user asks for a review or approval gate.

## 3. Complete spec bundle

For substantial features, create the following in the repository's established
spec directory:

1. `.config` — JSON metadata, copied from
   [the config template](./templates/config.json).
2. `requirements.md` — outcomes, boundaries, glossary as needed, and
   testable acceptance criteria.
3. `design.md` — evidence-based design decisions, contracts, boundaries, and
   relevant user flows.
4. `test-spec.md` — focused test strategy and observable scenarios.
5. `tasks.md` — ordered, actionable tasks with dependencies and verification.

Use the templates in `templates/` as starting points, not mandatory checklists.
Remove irrelevant placeholders and sections rather than filling them with
"N/A" boilerplate. Do not introduce a database, service, framework, or
architecture solely because a template mentions one.

### Metadata

The `.config` file is JSON with:

- `specId`: a newly generated UUID v4.
- `workflowType`: `requirements-first` for this workflow.
- `specType`: `feature` for a feature spec.

If a repository already defines a different metadata contract, follow that
contract and document any incompatibility rather than silently changing it.

### Requirements

- Give requirements stable, unique IDs, such as `FEAT-01`, and phrase acceptance
  criteria so they can be observed or tested.
- Use EARS forms where they improve clarity; do not force every requirement
  into a user story or a particular sentence pattern.
- Include explicit scope boundaries and important failure, authorization, data
  integrity, and accessibility requirements when they apply.

### Design

- Ground design choices in the repository's current architecture and identify
  evidence separately from proposed changes.
- Include contracts, persistence, API/security boundaries, UI behavior, a
  diagram, and operational concerns only when relevant.
- Prefer concrete interfaces and state transitions over speculative detail.
- Record consequential decisions and alternatives briefly; leave unresolved
  choices marked as open questions.

### Tests and tasks

- Choose test layers and locations that exist in the project. Identify
  scenarios by stable IDs such as `TEST-FEAT-001` and link them to requirements
  where useful.
- Include happy paths, important edge cases, and failure/security cases when
  relevant. Do not prescribe universal coverage percentages or test layers.
- Make tasks small enough to execute and verify. Link tasks to requirement and
  test IDs when practical; capture real dependencies rather than relying on
  list order.
- Specify existing validation commands and expected outcomes when known. Do
  not claim that a test passed unless it was run; mark unknown commands or
  outcomes as unverified.

## 4. Consistency and handoff

Before handing off a spec:

- Check that file paths and internal links are correct and no template
  placeholders remain.
- Check that requirements are in scope, acceptance criteria are verifiable,
  and planned tests/tasks cover the important behavior.
- Check that assumptions, open questions, risks, and out-of-scope work are
  visible.
- Summarize the deliverables, important decisions, unresolved questions, and
  validation performed or not performed.

If asked to implement from a spec, first confirm the requested scope and
repository instructions, then execute the tasks and report actual validation.
Do not treat writing or reviewing a spec as authorization to implement it.
