"""Unit tests for the durable Swarm shared board (ui/swarm_board.py)."""
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "ui"))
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


if __name__ == "__main__":
    unittest.main()
