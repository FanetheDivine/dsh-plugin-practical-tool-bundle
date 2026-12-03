# Requirements Quality Checklist: Git Bash Execution Backend for `bash-instead-of-pwsh`

**Purpose**: Validate specification completeness, clarity, testability, and readiness for planning.
**Created**: 2026-12-03
**Feature**: [spec.md](../spec.md)

**Review Ownership**: This checklist is maintained by `/speckit-specify` and `/speckit-clarify`.

## Content Quality

- [x] CHK001 Specification focuses on WHAT users need and WHY, without prescribing implementation code structure.
- [x] CHK002 Feature scope clearly captures all user requirements: local Git Bash backend, `danger-full-access`-only swap, description warnings (argv & MSYS path conversion), error-message Git Bash hint, removing `slim-tool-schema` description overwrite, and rewriting user-facing texts/README.
- [x] CHK003 Original identifiers (`bash-instead-of-pwsh`, `slim-tool-schema`, `pwsh`, `bash`, `danger-full-access`, `workspace-write`, `read-only`, `$DSH_*`, `MSYS_NO_PATHCONV`) are preserved in their exact spelling.

## Requirement Completeness

- [x] CHK004 All material design and behavior choices (`D-001` through `D-007`) are resolved and recorded in `Clarifications`.
- [x] CHK005 `Open Decisions` has zero unresolved items.
- [x] CHK006 User scenarios cover `danger-full-access` Git Bash execution, restricted-mode `pwsh` preservation, dynamic mode switching, fallback when Git Bash is unavailable, description visibility, `slim-tool-schema` compatibility, error-hint behavior, disable/restore lifecycle, and README/text rewrite.
- [x] CHK007 Edge cases address Windows multi-bash disambiguation (excluding WSL), custom/space-containing install paths, explicit override priority, command quoting, background/timeout parity, absent `sandboxPolicy`, non-Windows skip, and pre-existing `bash` sessions.

## Testability & Measurability

- [x] CHK008 Every functional requirement (`FR-001` to `FR-013`) is stated in clear, verifiable MUST terms.
- [x] CHK009 Success criteria (`SC-001` to `SC-006`) are measurable and verifiable.
- [x] CHK010 No local machine paths or non-public URLs appear anywhere in the specification (Constitution Principle V).

## Lifecycle Status

- [x] CHK011 All `Open Decisions` are resolved during `/speckit-clarify`.
- [x] CHK012 Full specification has received user `Approved` or `Waived` in `Review Record`.

## Notes

- All quality checks passed and specification is Approved for `/speckit-plan`.
