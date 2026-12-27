"""Starts MiniStack. On Windows it first fixes two things MiniStack 1.6.4 assumes about Linux."""
import os
import subprocess
import sys
from types import SimpleNamespace

from ministack.app import main

def fix_windows():
    import msvcrt
    from ministack.core import lambda_runtime as runtime
    from ministack.services import glue

    # 1. Lambda workers answer through a pipe. Linux passes its number, Windows needs its handle.
    def popen(command, pass_fds=(), env=None, **options):
        handle = msvcrt.get_osfhandle(pass_fds[0])
        os.set_handle_inheritable(handle, True)
        startup = subprocess.STARTUPINFO(lpAttributeList={"handle_list": [handle]})
        return subprocess.Popen(command, startupinfo=startup,
                                env={**env, runtime.RESPONSE_FD_ENV: str(handle)}, **options)

    runtime.subprocess = SimpleNamespace(**{**vars(subprocess), "Popen": popen})
    old = f'int(os.environ.pop("{runtime.RESPONSE_FD_ENV}"))'
    assert old in runtime._PYTHON_WORKER_SCRIPT, "MiniStack changed: use version 1.6.4"
    runtime._PYTHON_WORKER_SCRIPT = runtime._PYTHON_WORKER_SCRIPT.replace(
        old, f'__import__("msvcrt").open_osfhandle({old}, 0)')

    # 2. Glue scripts run with a command named python3, which Windows does not have.
    def run(command, **options):
        return subprocess.run([sys.executable, *command[1:]], **options)

    glue.subprocess = SimpleNamespace(**{**vars(subprocess), "run": run})

if __name__ == "__main__":
    if sys.platform == "win32":
        fix_windows()
    main()