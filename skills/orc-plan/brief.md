# The build brief

The plan is for the user: one screen, no file paths. The build brief is for
the model that builds it, which may be another agent with none of this
conversation. Write down what your research found, so the build starts from
it instead of finding it again. Start work hands the brief to the build with
the plan, and the plan page links it, so the user can read what the build is
handed. Nobody has to read it.

Write `planning/build-brief.md` in the same turn as the plan, from the
research you already did. It holds at most 1,500 words, opens with
`# Build brief: <the plan's title>` and a line saying it is for the model
that builds, then these parts in this order. Write `None.` under a part that
has nothing in it.

1. `## Where it lands` — the files, functions and endpoints the change
   touches, each with what changes there.
2. `## How it works today` — the facts the approach rests on: what the code
   already does, what it leaves out, and what it reuses. Each one you checked
   in the code, never a guess.
3. `## Approach` — the order to build in, one numbered step per change.
4. `## Traps` — what a build that has not read the code would get wrong:
   time zones, caches, shared callers, states the happy path misses.
5. `## Proof` — the tests to add or change, by file and case, and the
   picture or command that shows it works.
6. `## Hand-offs` — optional. At most three pieces of work a role of the
   user's swarm profile does better than whoever writes the code (the
   profile's Implementer, or its Coordinator when it has none). The code
   itself is never a hand-off. Start each with its role in bold, one of **Research**,
   **Review**, **Design**, **Images**, **Test** or **General**, then the
   route's model in brackets as `orc-routes show` gives it, then the work and
   when it happens. Leave the part out when the plan is small or nothing is
   routed.

Paths, names and commands are fine here, unlike in the plan. Decisions are
not: the plan settles what to build, and the brief settles how. A note that
changes the plan changes the brief with it.

`orc-plan-ready` refuses a plan run with no brief, a brief that misses a part
or runs long, and a hand-off that names no role.
