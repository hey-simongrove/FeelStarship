import gzip
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import pull


class TestPull(unittest.TestCase):
    def test_approval_and_replay(self):
        data = b'<!doctype html><canvas id="world"></canvas>'
        package = gzip.compress(data)
        item = dict(environment=pull.ENV, task="deploy", id=42, sha="a"*40,
                    description="sha256:"+hashlib.sha256(package).hexdigest(),
                    creator={"id":pull.OWNER_ID})
        records = [dict(item, id=43, creator={"id":1}), item]
        def fetch(url, limit):
            if "api.github.com" in url:
                return json.dumps(records).encode()
            return package
        with TemporaryDirectory() as d, patch.object(pull, "ROOT", Path(d)), patch.object(pull, "fetch", fetch):
            target = Path(d) / "index.html"
            pull.update()
            self.assertEqual(target.read_bytes(), data)
            self.assertEqual((Path(d)/".deployment").read_text(), "42")
            item["id"] = 44
            package = gzip.compress(b"bad")
            with self.assertRaises(ValueError):
                pull.update()
            self.assertEqual(target.read_bytes(), data)
            self.assertEqual((Path(d)/".deployment").read_text(), "42")
            item["id"] = 41
            pull.update()
            records.pop()
            with self.assertRaises(ValueError):
                pull.update()


if __name__ == "__main__":
    unittest.main()
