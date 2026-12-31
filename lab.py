import socket
import sys

def is_open(port):
    try:
        socket.create_connection(("127.0.0.1", port), timeout=2).close()
        return True
    except OSError:
        return False

def start():
    if is_open(8000):
        sys.exit("The lab is already running. Open http://localhost:8000")
    from core.emulator import start_emulator
    from core.deploy import deploy
    from core.viewer import serve
    process = start_emulator()
    try:
        deploy()
        serve()
    except KeyboardInterrupt:
        pass
    finally:
        process.terminate()

command = sys.argv[1] if len(sys.argv) > 1 else "help"
if command in ("deploy", "send", "check") and not is_open(4566):
    sys.exit("The lab isn't running. Start it with: uv run lab.py start")

if command == "start":
    start()
elif command == "deploy":
    from core.deploy import deploy
    deploy()
elif command == "send":
    from core.data import send
    print("sent", send(sys.argv[2] if len(sys.argv) > 2 else "good"))
elif command == "check":
    from core.checks import check
    sys.exit(0 if check(int(sys.argv[2])) else 1)
else:
    print("use: uv run lab.py start | deploy | send good | send bad | check 1 to 4")