"""Unit tests for the durable Swarm shared board (ui/swarm_board.py)."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from unittest.mock import patch
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "ui"))
import orchestration
import swarm_board


class SwarmBoardTests(unittest.TestCase):
    def test_extract_mentions_and_handles(self):
        self.assertEqual(swarm_board.normalize_handle("@Sweep Fix!"), "sweep-fix")
        self.assertEqual(swarm_board.normalize_handle("123"), "w-123")
        self.assertEqual(
            swarm_board.extract_mentions("Ask @sweep and @Tests to check foo@example.com and @sweep"),
            ["sweep", "tests"],
        )

    def test_unique_handles_prefer_explicit_then_title(self):
        tasks = [
            {"taskId": "aaaa1111", "request": {"handle": "sweep", "kind": "implementation", "title": "Fix overlap"}},
            {"taskId": "bbbb2222", "request": {"kind": "test", "title": "Sweep regression"}},
            {"taskId": "cccc3333", "request": {"kind": "review", "title": "The final review"}},
        ]
        assigned = swarm_board.unique_handles(tasks)
        self.assertEqual(assigned["aaaa1111"], "sweep")
        self.assertEqual(assigned["bbbb2222"], "sweep-2")
        self.assertEqual(assigned["cccc3333"], "review-cccc")

    def test_fit_text_marks_a_cut_and_keeps_short_text(self):
        self.assertEqual("One.\n\nTwo.", swarm_board.fit_text("  One.\n \n\n Two.  "))
        cut = swarm_board.fit_text("word " * 50, limit=40)
        self.assertTrue(cut.endswith("…"))
        self.assertLessEqual(len(cut), 40)
        self.assertNotIn("wor…", cut)

    def test_concurrent_posts_number_legacy_history_before_trimming(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(swarm_board, 'MAX_POSTS', 5):
            board = Path(tmp) / swarm_board.BOARD_FILE
            board.write_text(json.dumps({"posts": [{"id": "old"}, {"id": "older"}]}))
            self.assertEqual([1, 2], [p["seq"] for p in swarm_board.read_board(tmp)])
            self.assertNotIn("seq", board.read_text())
            with ThreadPoolExecutor(4) as pool:
                rows = list(pool.map(lambda i: swarm_board.post_message(
                    tmp, "worker", str(i), to="tests"), range(9)))
            self.assertEqual(list(range(3, 12)), sorted(row["seq"] for row in rows))
            live = swarm_board.read_board(tmp)
            self.assertEqual([7, 8, 9, 10, 11], [p["seq"] for p in live])
            latest = live[-1]
            self.assertEqual(["tests"], latest["mentions"])
            swarm_board.update_deliveries(tmp, latest["id"], [{"state": "sent"}])
            self.assertEqual(11, swarm_board.read_board(tmp)[-1]["seq"])
            self.assertEqual(12, swarm_board.post_message(tmp, "tests", "Checked")["seq"])

    def test_posts_survive_reload_and_build_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            post1 = swarm_board.post_message(
                run_dir, "coordinator", "@trace Find both triggers. @tests Reproduce overlap.", kind="message"
            )
            self.assertEqual(post1["mentions"], ["trace", "tests"])
            post2 = swarm_board.post_message(
                run_dir, "tests", "@sweep Run timer overlap test.", kind="handoff", handoff_label="Failing test"
            )
            swarm_board.update_deliveries(run_dir, post2["id"], [{"handle": "sweep", "state": "delivered"}])

            reloaded = swarm_board.read_board(run_dir)
            self.assertEqual(len(reloaded), 2)
            self.assertEqual(reloaded[1]["deliveries"], [{"handle": "sweep", "state": "delivered"}])

            tasks = [
                {
                    "taskId": "t1",
                    "state": "completed",
                    "request": {"handle": "trace", "kind": "research", "title": "Found triggers", "text": "Trace"},
                    "selection": {"agent": "claude", "model": "opus", "effort": "high"},
                },
                {
                    "taskId": "t2",
                    "state": "running",
                    "createdAt": "2026-06-01T12:00:00+00:00",
                    "updatedAt": "2026-06-01T12:05:00+00:00",
                    "request": {"handle": "sweep", "kind": "implementation", "title": "Guard retries", "files": ["sweep.ts"]},
                    "selection": {"agent": "claude", "model": "opus", "effort": "high"},
                },
                {
                    "taskId": "t3",
                    "state": "waiting",
                    "waitingForFiles": ["sweep.ts"],
                    "blockedBy": ["sweep"],
                    "request": {"handle": "check", "kind": "review", "title": "Review fix", "files": ["sweep.ts"]},
                    "selection": {"agent": "codex", "model": "astra", "effort": "high"},
                },
            ]
            snap = swarm_board.build_snapshot(
                run_dir, tasks,
                coordinator_meta={"runId": "r1", "harness": "claude", "launchModel": "opus", "status": "running", "title": "Fix"},
                profile_name="Deep work",
            )
            self.assertEqual(snap["profile"], "Deep work")
            self.assertEqual(snap["members"][0]["model"], "opus")
            self.assertEqual({"sweep": "2026-06-01T12:00:00+00:00", "trace": None, "check": None},
                             {row["handle"]: row["startedAt"] for row in snap["members"] if not row["isCoordinator"]})
            self.assertEqual(snap["progress"], {"working": 1, "waiting": 1, "done": 1, "failed": 0})
            self.assertEqual(len(snap["blockers"]), 1)
            self.assertIn("sweep.ts", snap["blockers"][0]["reason"])
            self.assertEqual(snap["handoffs"][0]["from"], "tests")
            self.assertEqual(snap["handoffs"][0]["to"], "sweep")
            self.assertEqual(snap["handoffs"][0]["label"], "Failing test")

    def test_a_planned_wait_is_shown_without_asking_for_attention(self):
        def row(task_id, state, **more):
            return {"taskId": task_id, "state": state, "request": {"handle": task_id, "kind": "test"},
                    "selection": {}, **more}

        def snapshot(build):
            with tempfile.TemporaryDirectory() as tmp:
                return swarm_board.build_snapshot(tmp, [
                    row("build", build), row("docs", "running"),
                    row("tests", "waiting", waitingForNeeds=["build", "docs"])])

        planned = snapshot("running")
        self.assertEqual("@tests starts when @build and @docs are done", planned["blockers"][0]["reason"])
        self.assertEqual(["build", "docs"], planned["members"][-1]["blockedBy"])
        self.assertEqual([], planned["overview"]["attention"])
        self.assertNotIn("starts when", planned["latest"])
        stuck = snapshot("failed")
        self.assertEqual({"stuck": True, "blockedBy": ["build"]},
                         {key: stuck["blockers"][0][key] for key in ("stuck", "blockedBy")})
        self.assertIn("@tests can't start because @build failed",
                      [item["title"] for item in stuck["overview"]["attention"]])

    def test_plan_overview_threads_and_stall_detection(self):
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            plan = swarm_board.write_plan(
                run_dir,
                goal={"title": "Fix retry alerts", "line": "Stop duplicate alerts on timeout retries."},
                phase="Verification",
                threads=[
                    {"id": "t-retry", "title": "Retry deduplication", "owners": ["trace", "review"], "stepsDone": 2, "stepsTotal": 3},
                    {"id": "t-tests", "title": "Replay tests", "owners": ["tests"], "stepsDone": 1, "stepsTotal": 2},
                ],
            )
            self.assertEqual(plan["phase"], "Verification")
            self.assertEqual(len(swarm_board.read_plan(run_dir)["threads"]), 2)

            swarm_board.post_message(run_dir, "review", "@coordinator Late receipt still duplicates", kind="handoff")
            tasks = [
                {
                    "taskId": "t1",
                    "state": "completed",
                    "updatedAt": "2026-06-01T12:00:00Z",
                    "request": {"handle": "trace", "kind": "research", "title": "Trace"},
                    "selection": {"agent": "claude", "model": "opus", "effort": "high"},
                },
                {
                    "taskId": "t2",
                    "state": "waiting",
                    "updatedAt": "2026-06-01T12:01:00Z",
                    "waitingForFiles": ["alerts.fixture.js"],
                    "request": {"handle": "tests", "kind": "test", "title": "Replay"},
                    "selection": {"agent": "claude", "model": "sonnet", "effort": "medium"},
                },
            ]
            # 10 minutes past latest activity -> stalled attention card with canNudge.
            future_now = 1_900_000_000.0
            snap = swarm_board.build_snapshot(
                run_dir, tasks,
                coordinator_meta={"runId": "r1", "harness": "claude", "status": "running", "phase": "build", "title": "Retry"},
                now=future_now,
            )
            ov = snap["overview"]
            self.assertTrue(ov["hasPlan"])
            self.assertTrue(ov["stalled"])
            self.assertEqual(ov["goal"]["title"], "Fix retry alerts")
            self.assertEqual(ov["attention"][0]["kind"], "stalled")
            self.assertTrue(ov["attention"][0]["canNudge"])
            self.assertEqual([t["id"] for t in ov["threads"]], ["t-tests", "t-retry"])

            # Completed run never reports stalled.
            done_snap = swarm_board.build_snapshot(
                run_dir, tasks,
                coordinator_meta={"runId": "r1", "harness": "claude", "status": "complete", "phase": "done"},
                now=future_now,
            )
            self.assertFalse(done_snap["overview"]["stalled"])

    def test_progress_reel_parsing_and_media_containment(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            run_dir = root / "run"
            outside = root / "secret.png"
            run_dir.mkdir()
            shot1 = run_dir / "shot1.png"
            shot2 = run_dir / "shot2.webp"
            shot1.write_bytes(b"\x89PNG\r\n\x1a\n")
            shot2.write_bytes(b"RIFF")
            outside.write_bytes(b"\x89PNG\r\n\x1a\n")

            swarm_board.post_message(
                run_dir, "ui", "Updated card header.\nScreenshot: shot1.png | Flush top header",
                screenshot="shot2.webp", screenshot_caption="Shared card frame",
            )
            swarm_board.post_message(
                run_dir, "ui", f"Screenshot: {outside} | Outside root must be blocked",
            )
            snap = swarm_board.build_snapshot(
                run_dir, [], coordinator_meta={"runId": "r-ui", "status": "running"}
            )
            frames = snap["overview"]["reel"]["frames"]
            self.assertEqual(len(frames), 3)
            self.assertEqual(frames[0]["caption"], "Shared card frame")
            self.assertEqual(frames[1]["caption"], "Flush top header")
            self.assertEqual(swarm_board.resolve_reel_media(run_dir, frames[0]["id"]), shot2.resolve())
            self.assertEqual(swarm_board.resolve_reel_media(run_dir, frames[1]["id"]), shot1.resolve())
            # Traversal outside run_dir/allowed_roots is refused.
            self.assertIsNone(swarm_board.resolve_reel_media(run_dir, frames[2]["id"]))
            self.assertIsNone(swarm_board.resolve_reel_media(run_dir, "../etc/passwd"))

    def test_worker_pictures_stay_on_the_reel_after_their_files_go(self):
        png = b"\x89PNG\r\n\x1a\n"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            runs = root / "runs"
            scratch = root / "scratch" / "lead" / "files"
            worktree = root / "worktree"
            for folder in (runs / "lead", runs / "worker", worktree):
                folder.mkdir(parents=True)
            for folder in (scratch.parent.parent, scratch.parent, scratch):
                folder.mkdir(mode=0o700)
            metas = {
                "lead": {"runId": "lead", "status": "running"},
                "worker": {"runId": "worker", "route": "orchestration-worker", "repoPath": str(worktree),
                           "orchestrationWorker": {"parentRunId": "lead", "taskId": "t1", "role": "design"}},
            }
            service = orchestration.Service({"RUNS": str(runs), "CONFIG_DIR": str(root), "run_meta": metas.get})
            shot, line = scratch / "lane" / "road.png", worktree / "wagon.png"
            shot.parent.mkdir()
            shot.write_bytes(png + b"road")
            line.write_bytes(png + b"wagon")

            def reel():
                posts = swarm_board.read_board(runs / "lead")
                roots = swarm_board.media_roots(runs, "lead", metas["lead"])
                found = [swarm_board.resolve_reel_media(runs / "lead", frame["id"], allowed_roots=roots)
                         for frame in swarm_board._collect_reel_frames(posts)]
                return [path and path.read_bytes() for path in found]

            # A board from before Orc kept copies still shows scratch pictures.
            swarm_board.post_message(runs / "lead", "old", "Earlier", screenshot=str(shot))
            self.assertEqual(reel(), [png + b"road"])
            (runs / "lead" / swarm_board.BOARD_FILE).unlink()

            service.swarm_board_post("worker", {
                "text": "Both ready.\nScreenshot: wagon.png | The wagon", "screenshot": str(shot)})
            # Mentioned teammates get this text in their own checkout.
            sent = swarm_board.extract_screenshots(swarm_board.read_board(runs / "lead")[0]["text"])
            self.assertEqual(Path(sent[0]["path"]).read_bytes(), png + b"wagon")
            self.assertTrue(Path(sent[0]["path"]).is_absolute())
            shot.write_bytes(png + b"road two")
            service.swarm_board_post("worker", {"text": "Repainted", "screenshot": str(shot)})
            shot.unlink()
            line.unlink()
            self.assertEqual(reel(), [png + b"road", png + b"wagon", png + b"road two"])

            # A picture that cannot be kept is refused, and the next try works.
            outside = root / "secret.png"
            outside.write_bytes(png)
            linked = worktree / "linked.png"
            linked.symlink_to(outside)
            shot.write_bytes(b"")
            for bad in (str(outside), "linked.png", str(shot), "gone.png", "notes.txt"):
                with self.subTest(bad), self.assertRaisesRegex(ValueError, "screenshot"):
                    service.swarm_board_post("worker", {"text": "Look", "screenshot": bad})
            with self.assertRaisesRegex(ValueError, "screenshot"):
                service.swarm_board_post("worker", {"text": "Screenshot: gone.png | Lost"})
            self.assertEqual(len(swarm_board.read_board(runs / "lead")), 2)
            shot.write_bytes(png + b"retry")
            service.swarm_board_post("worker", {"text": "Look", "screenshot": str(shot)})
            self.assertEqual(reel()[-1], png + b"retry")

            # A worker's closing report is never lost over a picture.
            report = f"Done.\nScreenshot: gone.png | Lost\nScreenshot: `{shot}` | Kept"
            kept = swarm_board.keep_text_screenshots(
                runs / "lead", report, service._media_roots("worker", "lead"), strict=False)
            self.assertIn(f"Screenshot: gone.png | Lost\nScreenshot: {runs / 'lead' / 'media' / 'progress'}/", kept)

    def test_native_gemini_swarm_policy_tools_and_snapshot(self):
        import delegation_policy
        import harnesses

        gemini_mod = harnesses.builtin("gemini")
        self.assertTrue(gemini_mod.is_native_swarm_command("/swarm Fix auth"))
        self.assertFalse(gemini_mod.is_native_swarm_command("tell me about /swarm"))
        self.assertEqual(gemini_mod.CHAT_TOOLS["swarm"]({"action": "add", "name": "parser"}, ".")[1], "Added @parser to swarm")
        self.assertEqual(gemini_mod.CHAT_TOOLS["post_message"]({"text": "@verifier check #4"}, ".")[1], "Posted to @verifier")

        policy_native = delegation_policy.hook_context({"status": "running", "harness": "gemini", "nativeSwarm": True})
        self.assertIn("Antigravity native Swarm is enabled", policy_native)
        self.assertNotIn("Use no other native subagents", policy_native)

        parent_id = "11111111-1111-4111-8111-111111111111"
        worker_id = "22222222-2222-4222-8222-222222222222"
        with tempfile.TemporaryDirectory() as root:
            root_path = Path(root)
            run_dir = root_path / "runs" / "gem-native"
            (run_dir / ".headless").mkdir(parents=True)
            brain = root_path / ".gemini" / "antigravity-cli" / "brain"
            swarm_dir = brain / parent_id / ".system_generated" / "swarm"
            swarm_dir.mkdir(parents=True)
            (brain / worker_id / ".system_generated" / "logs").mkdir(parents=True)
            shot = brain / worker_id / "ui-after.png"
            shot.write_bytes(b"\x89PNG\r\n\x1a\n")

            (run_dir / ".headless" / "turn-001.jsonl").write_text(json.dumps({
                "event": "init", "conversation_id": parent_id, "init": {"cwd": root, "model": "gemini-4-neon"},
            }) + "\n")
            (swarm_dir / "members.json").write_text(json.dumps({
                "title": "Split pane audit",
                "members": {
                    "coordinator": {"conversation_id": parent_id, "role": "coordinator"},
                    "fixer": {"conversation_id": worker_id, "role": "worker", "model": "gemini-4-neon-high", "wake_mode": "working"},
                },
            }))
            (swarm_dir / "board.jsonl").write_text(
                json.dumps({"seq": 1, "agent": "coordinator", "time": "2026-11-23 21:00:01", "text": "@fixer Fix header gap"}) + "\n"
                + json.dumps({"seq": 2, "agent": "fixer", "time": "2026-11-23 21:00:05", "text": f"@coordinator [done] Fixed.\nScreenshot: {shot} | Flush header"}) + "\n"
            )
            (swarm_dir / "plan.json").write_text(json.dumps({
                "goal": {"title": "Fix split panes", "line": "Header fix ready for review."},
                "threads": [{"id": "t-split", "title": "Split pane cards", "goal": "Clean headers", "tasks": ["fixer"]}],
            }))

            with patch.object(gemini_mod.transcript, "BRAIN", brain):
                snap = gemini_mod.transcript.native_swarm_snapshot(
                    str(run_dir), coordinator_meta={"runId": "gem-native", "harness": "gemini", "status": "running"}
                )
                self.assertIsNotNone(snap)
                self.assertTrue(snap["nativeSwarm"])
                self.assertTrue(snap["overview"]["hasPlan"])
                self.assertEqual(snap["overview"]["goal"]["title"], "Fix split panes")
                self.assertEqual(snap["overview"]["threads"][0]["title"], "Split pane cards")
                self.assertEqual(len(snap["overview"]["reel"]["frames"]), 1)
                frame_id = snap["overview"]["reel"]["frames"][0]["id"]
                roots = gemini_mod.transcript.native_swarm_media_roots(str(run_dir))
                resolved = swarm_board.resolve_reel_media(
                    run_dir, frame_id, allowed_roots=roots,
                    posts=snap["posts"], plan={"reel": snap["overview"]["reel"]},
                )
                self.assertEqual(resolved, shot.resolve())


if __name__ == "__main__":
    unittest.main()
