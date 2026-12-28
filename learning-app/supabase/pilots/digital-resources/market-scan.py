"""Scan one quarantined marketplace object on the operator's computer. Default is dry-run."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
import uuid
import sys
from inspect_pdf import inspect


def query(sql):
    result = subprocess.run(["supabase", "db", "query", "--linked", sql, "-o", "json"],
                            capture_output=True, check=True, timeout=60)
    return json.loads(result.stdout)["rows"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", type=uuid.UUID)
    parser.add_argument("--record", action="store_true")
    args = parser.parse_args()
    pending = """from resource_pilot.versions v
        join resource_pilot.distribution d on d.version_id=v.id
        join resource_pilot.market m on m.channel=d.channel
        join resource_pilot.listings l on l.version_id=v.id and l.owner_id=v.declared_by
        join resource_pilot.invited i on i.instructor_id=l.owner_id
        join public.instructor_profiles p on p.user_id=l.owner_id and p.approval_status='approved'
        join storage.objects o on o.bucket_id='learning-resource-quarantine' and o.name=v.object_key
        where not exists(select from resource_pilot.inspections where version_id=v.id)
        and exists(select from resource_pilot.settings where intake)"""
    if not args.version:
        if args.record:
            raise ValueError()
        print(json.dumps(query("select v.id,v.bytes,d.channel " + pending + " limit 20")))
        return
    pending += f" and v.id='{args.version}'"
    row, = query("select v.object_key,v.bytes,v.sha256 " + pending)
    key = row["object_key"]
    if not re.fullmatch(r"[a-zA-Z0-9/_-]+[.]pdf", key) or not 0 < row["bytes"] <= 10000000:
        raise ValueError()
    # The linked CLI handles credentials. Use a relative destination for Windows.
    with tempfile.TemporaryDirectory(dir=".") as folder:
        pdf = Path(folder) / "pending.pdf"
        subprocess.run(["supabase", "--experimental", "storage", "cp", "--linked",
                        "ss:///learning-resource-quarantine/" + key,
                        "./" + pdf.resolve().relative_to(Path.cwd()).as_posix()],
                       check=True, capture_output=True, timeout=120)
        if pdf.stat().st_size != row["bytes"] or hashlib.sha256(pdf.read_bytes()).hexdigest() != row["sha256"]:
            raise ValueError()
        receipt = inspect(pdf, docker=True)
    if receipt["status"] != "needs-human-review" or receipt["sha256"] != row["sha256"]:
        raise ValueError()
    if args.record:
        digest = receipt["sha256"]
        result = query(f"select resource_pilot.inspect(v.id,'{digest}',{receipt['bytes']},'ClamAV + pypdf market',true) " + pending)
        if len(result) != 1:
            raise ValueError()
        print("Clean scan recorded. Independent review required.")
    else:
        print("Clean scan. Dry run, no database changes.")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit("Scan incomplete. No approval issued. Check quarantine and scanner status.")
