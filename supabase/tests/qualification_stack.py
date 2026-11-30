"""Provision a new local CLI project for independent recovery and latency drills."""

import argparse
import os
import re
import shutil
import subprocess
from pathlib import Path
from uuid import uuid4

parser = argparse.ArgumentParser()
parser.add_argument(
    "directory", type=Path, help="New private directory outside the repository"
)
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
stack = args.directory.resolve()
if stack.is_relative_to(root):
    raise ValueError("Use a directory outside the checkout")
stack.mkdir(mode=0o700)
project = "setu-quality-" + uuid4().hex[:10]
config = (root / "supabase/config.jsonc").read_text()
config = config.replace('"project_id": "setu-december"', f'"project_id": "{project}"')
if project not in config:
    raise ValueError("Unrecognized project configuration")
config = re.sub(r"\b5432([0-9])\b", r"5632\1", config)
(stack / "supabase").mkdir()
(stack / "supabase/config.jsonc").write_text(config)
shutil.copytree(root / "supabase/migrations", stack / "supabase/migrations")
cli = os.environ.get("SUPABASE_CLI", "supabase")
with (stack / "start.private").open("x") as log:
    subprocess.run(
        [
            cli,
            "start",
            "--workdir",
            str(stack),
            "-x",
            "studio,inbucket,logflare,vector,storage-api,imgproxy,realtime,edge-runtime,supavisor,postgres-meta",
        ],
        stdout=log,
        stderr=log,
        check=True,
    )
with (stack / "config.private").open("x") as f:
    os.chmod(f.name, 0o600)
    subprocess.run(
        [cli, "status", "--workdir", str(stack), "-o", "json"], stdout=f, check=True
    )
(stack / "project").write_text(project + "\n")
