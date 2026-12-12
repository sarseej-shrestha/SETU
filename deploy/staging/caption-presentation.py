"""Assemble the presentation backup from verifyPilot's signed-in checkpoints.

Usage: python3 caption-presentation.py CLIP_DIRECTORY NEW_OUTPUT.mp4
Requires ImageMagick 7, FFmpeg and an Arial or compatible font installed.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess
import sys

clips, output = map(Path, sys.argv[1:])
if output.exists():
    raise SystemExit("Choose a new output path to preserve the previous recording.")
scenes = [
    ("01-evidence", "Commander  /  Conflicting observations",
     "Two reports, two review decisions. The record preserves the disagreement."),
    ("02-policy", "Commander  /  Compare and approve",
     "A conditional plan commits crews and water only after commander approval."),
    ("03-field", "Field operator  /  Resume distribution",
     "The assigned crew reports a blocker, then records that distribution resumed."),
    ("04-stock", "Commander  /  Reconcile water",
     "The crew recorded 2,000 mL used. 8,000 mL remain physically on hand."),
    ("05-closure", "Commander  /  Close and export",
     "The assigned follow-up is resolved. Closure freezes the after-action summary."),
]
font = os.environ.get("SETU_CAPTION_FONT", "Arial")
def run(*args):
    subprocess.run([str(x) for x in args], check=True)

with TemporaryDirectory() as temp:
    tmp = Path(temp)
    sequence = []
    for idx, (key, title, line) in enumerate(scenes):
        banner = tmp / "banner.png"
        run("magick", "-size", "1280x164", "xc:#10292d", "-font", font,
            "-fill", "#aeebdb", "-pointsize", "20", "-annotate", "+38+31",
            "SETU   ·   Robert exercise   ·   Automated public-origin walkthrough",
            "-fill", "white", "-pointsize", "32", "-annotate", "+38+79", title,
            "-pointsize", "24", "-annotate", "+38+130", line, banner)
        still = clips / (key + ".png")
        if idx in (3, 4):
            # Wait past the browser's scroll and paint before extracting stock
            # and closure text. Crop using the visible ink on the dark canvas.
            frame = tmp / "frame.png"
            still = tmp / "detail.png"
            run("ffmpeg", "-loglevel", "error", "-y", "-ss", "2", "-i",
                clips / (key + ".webm"), "-frames:v", "1", frame)
            bounds = subprocess.check_output(["magick", str(frame), "-colorspace", "gray",
                "-threshold", "65%", "-format", "%@", "info:"], text=True).strip()
            run("magick", frame, "-crop", bounds, "+repage", "-bordercolor",
                "#0b1413", "-border", "14", still)
        # Large, legible element capture followed by real interaction footage
        # for the approval and field segments. No sign-in footage is used.
        for live in ([False, True] if idx in (1, 2) else [False]):
            segment = tmp / f"scene-{idx}-{int(live)}.mp4"
            if live:
                source = ["-ss", "1.3", "-i", clips / (key + ".webm")]
            else:
                source = ["-loop", "1", "-i", still]
            run("ffmpeg", "-loglevel", "error", "-y", *source, "-i", banner,
                "-filter_complex",
                "[0:v]scale=1220:522:force_original_aspect_ratio=decrease,"
                "pad=1280:556:(ow-iw)/2:(oh-ih)/2:color=0x0b1413,setsar=1[top];"
                "[top][1:v]vstack,fps=25,format=yuv420p",
                "-t", "2.5" if live else "7", "-c:v", "libx264", "-crf", "19", segment)
            sequence.append("file '" + segment.name + "'")
    listing = tmp / "scenes.txt"
    listing.write_text("\n".join(sequence) + "\n")
    run("ffmpeg", "-loglevel", "error", "-f", "concat", "-safe", "1", "-i", listing,
        "-c", "copy", "-metadata", "artist=Sarseej Shrestha and Raman",
        "-movflags", "+faststart", output)
