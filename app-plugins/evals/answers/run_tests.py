"""Runs a candidate's tests/test_pricing.py and says how each test ended.

    python3 -I run_tests.py <the candidate's folder>

Prints a JSON object of test name to whether it passed. The key is empty when
the file has no tests or cannot be loaded.
"""
import io
import json
import sys
import unittest


class Outcomes(unittest.TestResult):
    def __init__(self):
        super().__init__()
        self.passed = {}

    def startTest(self, test):
        super().startTest(test)
        self.passed[test.id()] = True

    def addError(self, test, err):
        self.passed[test.id()] = False

    def addFailure(self, test, err):
        self.passed[test.id()] = False

    def addSubTest(self, test, subtest, err):
        if err is not None:
            self.passed[test.id()] = False

    def addUnexpectedSuccess(self, test):
        self.passed[test.id()] = False


def main():
    sys.path.insert(0, sys.argv[1])
    out, sys.stdout = sys.stdout, io.StringIO()
    outcomes = Outcomes()
    try:
        unittest.defaultTestLoader.loadTestsFromName("tests.test_pricing").run(outcomes)
    except (Exception, SystemExit):
        outcomes.passed = {}
    # A file that cannot be imported shows up as one failed test of unittest's own.
    json.dump({name: ok for name, ok in outcomes.passed.items()
               if not name.startswith("unittest.loader.")}, out)


if __name__ == "__main__":
    main()
