import shutil
import tempfile
import unittest
from pathlib import Path

from validate_vault import validate


class InvalidVaultTests(unittest.TestCase):
    def test_corrupt_copies(self):
        for old, new, error in [
            ("[[05-Repository-Audit]]", "[[Missing]]", "Missing"),
            ("dependencies: []", 'dependencies: ["SETU-001"]', "invalid dependency"),
            ("estimated_hours: 6", "estimated_hours: 7", "budget"),
            ("status: blocked", "status: done", "completion evidence"),
        ]:
            with self.subTest(error=error), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp) / "vault"
                shutil.copytree(Path(__file__).parent, root)
                card = root / "05-Tasks/SETU-000.md"
                contents = card.read_text().replace(old, new)
                if error == "completion evidence":
                    contents = "\n".join("evidence: []" if line.startswith("evidence:") else line for line in contents.splitlines())
                card.write_text(contents)
                with self.assertRaisesRegex(ValueError, error):
                    validate(root)
