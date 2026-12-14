"""Own the foreground Funnel process until Orc exits or closes its control pipe."""
import select
import subprocess
import sys


def main():
    child = subprocess.Popen(sys.argv[1:], stdin=subprocess.DEVNULL)
    try:
        while child.poll() is None:
            if select.select([sys.stdin.buffer], [], [], 1)[0]:
                break
    finally:
        if child.poll() is None:
            child.terminate()
            try:
                child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                child.kill()
        child.wait()
    return child.returncode


if __name__ == "__main__":
    sys.exit(main())
