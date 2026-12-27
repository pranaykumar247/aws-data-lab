import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

def start_emulator():
    env = {**os.environ, "PYTHONUTF8": "1", "LAMBDA_EXECUTOR": "local",
           "AWS_ENDPOINT_URL": "http://localhost:4566",
           "AWS_DEFAULT_REGION": "us-east-1", "AWS_ACCESS_KEY_ID": "test", "AWS_SECRET_ACCESS_KEY": "test"}
    process = subprocess.Popen([sys.executable, "-m", "core.run_ministack"], env=env)
    for _ in range(30):
        try:
            urllib.request.urlopen("http://localhost:4566", timeout=2)
            break
        except urllib.error.HTTPError:
            break                      # any HTTP answer means it is up
        except OSError:
            time.sleep(1)
    return process

if __name__ == "__main__":
    process = start_emulator()
    print("local AWS is running, press Ctrl+C to stop")
    try:
        process.wait()
    except KeyboardInterrupt:
        process.terminate()