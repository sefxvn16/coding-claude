# Slices

Read by the architect for every design. A slice is one thickening of one module (on a layer axis, of every module it crosses): a builder, a set of acceptance criteria, a commit range.

- Every complex task is cut into slices.
- Module axis, judged from the directory tree: **feature** (each module owns its whole vertical: UI, logic, data) or **layer** (modules are ui, api, db...). Feature axis: a slice stays inside one module; slices of different modules may run in parallel, slices of one module run in order. Layer axis: a slice is scoped to every module it crosses, one builder, slices in order; regrouping the code by feature is proposed in the dossier as its own task, never done inside this one.
- Slice 0 is the skeleton: the minimal core (ports, and the cross-cutting concerns auth, logging, transactions, error handling), the owner module of each data table, the contract files (public signatures at module boundaries), and one real flow end to end through one real module. Typecheck, lint and the test of that flow pass. A task of one slice with no interface change needs no skeleton.
- Cross-cutting concerns live behind core ports; modules call the port and never re-implement them.
- Each data table has one owner module. Only that module writes the table and its migrations; slices that add migrations run in order, never in parallel.
- Core has no slices of its own. It grows only when a slice needs it, as a **port-change** slice: it runs alone, blocks every slice that uses that port until merged, and is always an M2 change (`modular-design.md` section 3).
- A slice that touches 2+ modules in a feature-axis project is a design signal: split it into slices joined through a port, or make it a port-change slice.
- Stack without a typecheck: keep the contract with an import test (imports every public symbol of each contract file and checks its call shape) and the contract tests of each port; both are part of slice 0.
