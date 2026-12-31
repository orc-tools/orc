"""Orc orchestration tool schemas and contracts."""
import phase_routing


def object_schema(properties=None, required=()):
    return {"type": "object", "properties": properties or {},
            "required": list(required), "additionalProperties": False}


def string_schema(description="", values=None):
    value = {"type": "string", "minLength": 1}
    if description:
        value["description"] = description
    if values:
        value["enum"] = list(values)
    return value


RUN_ID = string_schema("Run ID returned by delegation or thread listing.")
TASK_ID = string_schema("Task ID returned by delegate_task.")
LANE_ID = string_schema("Short lowercase lane identifier, e.g. river-1 or sky-biome.")
MISSION_ID = string_schema("Optional mission identifier for grouping parallel lanes.")
TIMEOUT = {"type": "number", "minimum": 0}
TARGET = object_schema({
    "providerInstanceId": string_schema("Provider instance ID advertised by orchestrator_capabilities."),
    "model": string_schema(),
    "options": object_schema({"effort": string_schema(), "fast": {"type": "boolean"}}),
}, ("providerInstanceId",))


# A coordinator picks a task's role from these words alone, so each says what
# work the role takes and what orchestration.py lets its worker write.
ROLES = {
    "implementation": "writes and tests the code for work whose design is settled, in the files you declare",
    "research": "reads code, docs or history and reports back; read-only",
    "review": "checks a change and reports findings without editing it; read-only",
    "design": ("works out how something should look or fit together, such as a UI layout, visual "
               "variants, mockups or an architecture. Declare files for mockups or variants it "
               "should commit; with none it is read-only and returns a written proposal"),
    "images": ("makes or edits pictures with its agent's own picture tool: Nano Banana on Gemini, "
               "GPT Image on Codex. Declare files for pictures it should commit; with none it is "
               "read-only in the repository, saves them in its own run folder and returns their "
               "paths. When the user asks for Nano "
               "Banana and no route sends images to Gemini, pass target.providerInstanceId gemini"),
    "test": "writes and runs checks, in the files you declare",
    "general": "takes any task the other roles do not cover, in the files you declare",
}
ROLE_GUIDE = ("The kind of work this task is. It decides whether the child may write and, for a "
              "routed role, which model runs it. "
              + " ".join("%s: %s." % item for item in ROLES.items()))


def tool(name, description, properties=None, required=(), readonly=False):
    return {"name": name, "description": description,
            "inputSchema": object_schema(properties, required),
            "annotations": {"readOnlyHint": readonly, "destructiveHint": not readonly,
                            "openWorldHint": False}}


TOOLS = [
    tool("orchestrator_capabilities",
         "List the coordinator's own provider instance, its models, model options, inherited runtime "
         "settings, orchestration capabilities, `roles`: the task roles and the work each is for, and "
         "`routes`: the roles the user's Orchestrate rules send to a set provider and model. Choose "
         "delegate_task roles and targets from this catalog.", readonly=True),
    tool("delegate_task",
         "Delegate a self-contained task to an Orc-owned child of this run without copying parent "
         "conversation history. A role listed under routes in orchestrator_capabilities runs on its "
         "route's provider and model whatever target says, at an effort held inside the route's "
         "range and in Fast mode only when the route says so. For any other role, choose model/options from orchestrator_capabilities; the child "
         "runs on the coordinator's provider, omitted model/effort use Orc's own default model at medium, "
         "and explicit choices win. Permissions and Fast inherit. State the child's file "
         "ownership and deliverable in the task. Shared isolation uses the parent checkout; worktree isolation starts "
         "from its current commit, with the commits of any tasks it needs, and does not copy uncommitted changes. Prefer async for independent "
         "work. Child completion automatically notifies the parent, so continue useful work or end "
         "the turn instead of polling. Wait timeout is a parent wait budget and does not cancel the "
         "child. Keep the returned taskId after waitTimedOut. Review the result yourself; delegate "
         "at most one review task per run for a second opinion. Use a distinct "
         "clientRequestId per task, stable across retries. Runtime permissions inherit; request "
         "only modes advertised by the selected provider.",
         {"task": string_schema("Complete brief, ownership, constraints and expected result."),
          "target": TARGET,
          "role": string_schema(ROLE_GUIDE, values=tuple(ROLES)),
          "files": {"type": "array", "items": string_schema("Relative file owned by this child.")},
          "isolation": string_schema(values=("shared", "worktree")),
          "mode": string_schema(values=("async", "wait")), "timeoutMs": TIMEOUT,
          "clientRequestId": string_schema(),
          "needs": {"type": "array", "items": string_schema("taskId or @handle of a task delegated earlier."),
                    "description":
                        "Tasks that must complete before this one starts, such as the build a review "
                        "checks. Orc starts it then, from their commits and with their reports, so queue "
                        "a whole chain at once. If one fails this task stays waiting and you are told."},
          "replaces": string_schema("taskId or @handle of a failed task this one redoes. Tasks that "
                                    "needed the failed one wait for this one instead."),
          "title": string_schema("Short topic-specific title for the child run, at most 60 characters. "
                                 "Describe the work, for example Compare OSRS item data sources."),
          "requestedByUser": {"type": "boolean", "description":
              "True only when the user's own message in this chat asked for this piece of work or for an "
              "agent to do it, such as another few variants or a second opinion. Its row then stays in "
              "the sidebar while it works. Leave it out for work you chose to split off yourself, "
              "including your own reviews and research."},
          "handle": string_schema("Optional short @name handle for the Swarm map and board, e.g. sweep, tests, trace, check."),
          "thread": string_schema("Optional outcome thread ID from swarm_plan_set that this worker contributes to."),
          "handoffTo": string_schema("Optional @name handle this worker hands off to when done."),
          "handoffLabel": string_schema("Optional short label for the handoff arrow on the Swarm map."),
          "phase": string_schema(
              "Optional execution phase; mechanical phases (check, postcard, manifest, verify, ship) "
              "route to fast low-effort models unless explicitly overridden.",
              values=phase_routing.ALL_PHASES),
          "runtimeMode": string_schema(values=("inherit", "default", "auto", "bypassPermissions", "danger-full-access"))},
         ("task", "role")),
    tool("add_design_variant",
         "Design runs only, and only when the user asks for it: add one more variant to this run's "
         "comparison on the agent, model, effort and Fast they name, such as Astra 6.3 on codex at "
         "max effort. Orc checks it as the composer would and answers with its letter; delegate it "
         "with role design and a target matching the returned variant, from the next round on. A "
         "refusal names the reason: say it to the user as written.",
         {"agent": string_schema("Agent that draws the variant, such as claude or codex."),
          "model": string_schema("Model id, as the composer lists it."),
          "effort": string_schema(), "fast": {"type": ["boolean", "string"]},
          "variation": string_schema(values=("subtle", "balanced", "bold", "wild")),
          "note": string_schema("Extra direction for this variant."),
          "label": string_schema("Short name shown on the variant, such as Astra 6.3.")},
         ("agent", "model")),
    tool("task_status",
         "Read a delegated task belonging to this parent. A completed turn with live nested tasks "
         "is not task completion. The final summary remains stable after publication. Reading a "
         "terminal result acknowledges its automatic parent delivery. Use only when the result "
         "is needed during this turn; async completion already wakes the parent.",
         {"taskId": TASK_ID}, ("taskId",), readonly=True),
    tool("task_cancel",
         "Stop a delegated task, its descendant work and the tasks still waiting for it "
         "(alsoCancelled), interrupt its active turn, and dispose "
         "automatic parent delivery. Published results remain readable; a terminal task keeps "
         "its existing status.",
         {"taskId": TASK_ID, "reason": string_schema(), "clientRequestId": string_schema()}, ("taskId",)),
    tool("task_complete",
         "Child runs only: publish your final summary and completed or failed status after your "
         "assigned work is finished. Include actual checks and commit head when available. "
         "This wakes the parent automatically; do not report completion while children still work.",
         {"summary": string_schema(), "status": string_schema(values=("completed", "failed")),
          "checks": {"type": "array", "items": object_schema({
              "command": string_schema(), "exitCode": {"type": "integer"},
              "result": string_schema()}, ("command", "exitCode", "result"))},
          "head": string_schema()}, ("summary", "status")),
    tool("orc_thread_list",
         "List runs accessible to this caller, with durable statuses "
         "and IDs usable by the Orc thread tools.", readonly=True),
    tool("orc_thread_read",
         "Read an accessible run's conversation and task results. "
         "Use the returned cursor for further pages.",
         {"runId": RUN_ID, "cursor": string_schema()}, ("runId",), readonly=True),
    tool("orc_thread_send",
         "Send a follow-up to an accessible run. It is delivered "
         "at once, stopping the run's active turn when its agent cannot take input mid-turn. "
         "Reuse clientRequestId on retries. Start the one delegated review task with delegate_task.",
         {"runId": RUN_ID, "text": string_schema(), "clientRequestId": string_schema()},
         ("runId", "text", "clientRequestId")),
    tool("orc_thread_wait",
         "Wait for an accessible run to settle. Timeout does not "
         "interrupt work. Reports status and does not acknowledge a delegated result.",
         {"runId": RUN_ID, "timeoutMs": TIMEOUT}, ("runId",), readonly=True),
    tool("orc_thread_interrupt",
         "Interrupt an accessible run's active turn. "
         "Use task_cancel to stop a delegated task and all its descendants.",
         {"runId": RUN_ID}, ("runId",)),
    tool("launch_lanes",
         "Decompose a multi-target mission into 3-5 concurrent disjoint-file CoW worktree lanes "
         "with 45-60 minute budgets. Validates disjoint file ownership across all lanes and active "
         "mission lanes before spawning any worker. Clean completed lanes auto-merge into the "
         "parent integration branch before final QA.",
         {"missionId": MISSION_ID,
          "autoMergeClean": {"type": "boolean"},
          "lanes": {"type": "array", "items": object_schema({
              "laneId": LANE_ID,
              "task": string_schema("Self-contained lane brief, acceptance criteria, and constraints."),
              "files": {"type": "array", "items": string_schema("Disjoint repository-relative path owned by this lane.")},
              "role": string_schema("Writing role for this lane.", values=("implementation", "test", "general", "design", "images")),
              "title": string_schema("Short lane title (at most 60 characters)."),
              "budgetMinutes": {"type": "number", "minimum": 15},
              "checks": {"type": "array", "items": string_schema("Targeted check command for this lane.")},
              "target": TARGET,
              "runtimeMode": string_schema(values=("inherit", "default", "auto", "bypassPermissions", "danger-full-access")),
          }, ("laneId", "task", "files"))}},
         ("lanes",)),
    tool("merge_lanes",
         "Merge completed clean mission lanes into the parent integration branch using --no-ff "
         "after a read-only merge-tree pre-check, leaving conflicts isolated and cleaning up "
         "merged lane worktrees and temporary branches.",
         {"laneIds": {"type": "array", "items": LANE_ID},
          "dryRun": {"type": "boolean"},
          "cleanup": {"type": "boolean"}},
         ()),
    tool("lane_status",
         "Inspect mission lane state, active counts, merge status, and readiness for final QA.",
         {"missionId": MISSION_ID,
          "checkMergeability": {"type": "boolean"}},
         (), readonly=True),
    tool("swarm_board_read",
         "Read the Swarm's durable shared board messages, active members, handoffs, and blockers.",
         {}, (), readonly=True),
    tool("swarm_board_post",
         "Post a message, handoff, or blocker to the Swarm's durable shared board. Mentioning "
         "@name wakes the named worker or coordinator so teammates can coordinate across restarts. "
         "For UI progress, pass screenshot and screenshotCaption (or include a `Screenshot: <path> | <caption>` line).",
         {"text": string_schema("Message text; use @name to mention and wake a worker or @coordinator."),
          "kind": string_schema("Post kind.", values=("message", "handoff", "blocker", "status")),
          "to": string_schema("Optional @name target handle to wake."),
          "handoffLabel": string_schema("Optional short label shown on the map arrow for handoffs."),
          "file": string_schema("Optional repository-relative file this note refers to."),
          "thread": string_schema("Optional outcome thread ID this update belongs to."),
          "screenshot": string_schema("Optional path to a UI progress screenshot (.png/.jpg/.webp) in the run folder, the worktree or the folder orc-scratch prints. Orc keeps its own copy."),
          "screenshotCaption": string_schema("Optional short caption (<=120 chars) for the Progress reel.")},
         ("text",)),
    tool("swarm_plan_set",
         "Publish or update the Swarm Overview's goal and outcome threads (saved in swarm-plan.json). "
         "Group threads by user-facing outcome rather than by agent; Orc derives live progress and attention cards automatically.",
         {"goal": object_schema({
              "title": string_schema("Short goal title (4-8 words)."),
              "line": string_schema("One-line summary of the goal or current state."),
          }, ("title",)),
          "phase": string_schema("Optional short phase label, e.g. Build, Verification, Review."),
          "threads": {"type": "array", "items": object_schema({
              "id": string_schema("Stable slug id, e.g. t-retry."),
              "title": string_schema("Outcome title (1-5 words)."),
              "goal": string_schema("Short outcome target."),
              "now": string_schema("Short current status note."),
              "owners": {"type": "array", "items": string_schema("Worker @handle owning this outcome.")},
              "taskIds": {"type": "array", "items": string_schema("Optional taskId values in this outcome.")},
              "stepsDone": {"type": "integer", "minimum": 0},
              "stepsTotal": {"type": "integer", "minimum": 1},
          }, ("title",))}},
         ()),
]
TOOLS_BY_NAME = {item["name"]: item for item in TOOLS}
