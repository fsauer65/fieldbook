"""Portability checks with small synthetic Apple LLVM import and export tables."""
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

package = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/package-portable.py'))


class Dependencies(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.tables = {}
        self.binary('router.exe', """    DLL Name: KERNEL32.dll
    Hint/Ord  Name
           1  GetLastError

    DLL Name: Runtime.DLL
    Hint/Ord  Name
           0  route
           4
""")
        self.binary('runtime.dll', """Export Table:
       1   0x1000  route
       4           calculate (forwarded to mathlib.calculate)
       5           unused (forwarded to optional.unused)
""")
        self.binary('mathlib.dll', 'Export Table:\n       2   0x1200  calculate\n')

    def binary(self, name, table, machine=0x8664):
        self.tables[name] = table
        header = bytes(60) + (64).to_bytes(4, 'little') + b'PE\0\0'
        (self.root / name).write_bytes(header + machine.to_bytes(2, 'little'))

    def verify(self):
        with patch('subprocess.check_output', side_effect=lambda args, **kw: self.tables[args[-1].name]):
            package['verify_windows_imports'](self.root, 'objdump', 0x8664)

    def test_named_ordinal_and_forwarded_imports(self):
        self.verify()

    def test_missing_transitive_dependency(self):
        (self.root / 'mathlib.dll').unlink()
        with self.assertRaisesRegex(ValueError, 'missing app-local library mathlib'):
            self.verify()

    def test_wrong_symbol(self):
        self.tables['runtime.dll'] = self.tables['runtime.dll'].replace('route', 'other')
        with self.assertRaisesRegex(ValueError, 'route missing'):
            self.verify()

    def test_wrong_machine(self):
        self.binary('mathlib.dll', self.tables['mathlib.dll'], 0xaa64)
        with self.assertRaisesRegex(ValueError, 'PE machine'):
            self.verify()

    def test_bad_dump(self):
        self.tables['router.exe'] = ''
        with self.assertRaisesRegex(ValueError, 'Cannot verify'):
            self.verify()

    def test_missing_intel_export(self):
        with patch('subprocess.check_output', return_value=''):
            with self.assertRaisesRegex(ValueError, 'new_delete_resource'):
                package['intel_routing_libraries'](self.root)


if __name__ == '__main__':
    unittest.main()
