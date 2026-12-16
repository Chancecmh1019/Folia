import contextlib
import hashlib
import importlib.util
import io
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from xml.etree.ElementTree import Element

spec = importlib.util.spec_from_file_location('stock', Path(__file__).with_name('stock-install-smoke.py'))
stock = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stock)
APK = b'fake signed bytes for offline test'
FILES = 'com.google.android.documentsui'
INSTALLER = 'com.google.android.packageinstaller'
APP = stock.PACKAGE
ENV = dict(GITHUB_ACTIONS='true', RUNNER_ENVIRONMENT='github-hosted',
           GITHUB_REPOSITORY='Chancecmh1019/Folia', ANDROID_SERIAL=stock.SERIAL)

def node(text, pkg, enabled='true'):
    return Element('node', text=text, package=pkg, enabled=enabled)

class StockTest(unittest.TestCase):
    def run_flow(self, consent=False, data=APK, launchable=True, env=ENV):
        calls, taps = [], []
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'fixture.apk'
            file.write_bytes(APK)
            def adb(*args):
                calls.append(args)
                if args[:3] == ('emu', 'avd', 'name'):
                    return 'folia-smoke\nOK'
                if args[:2] == ('shell', 'sha256sum'):
                    return hashlib.sha256(APK).hexdigest() + '  fixture.apk'
                if args[:5] == ('shell', 'pm', 'list', 'packages', '-i'):
                    return f'package:{APP} installer={INSTALLER}'
                if args[:3] == ('shell', 'pm', 'path'):
                    return 'package:/data/app/unique/base.apk'
                return ''
            after = ([node('Settings', INSTALLER)] if consent else
                     [node('Install', INSTALLER), node('Folia' if launchable else 'Different app', INSTALLER)])
            tree = iter([[node(stock.FIXTURE_APK, FILES)], after])
            ui = SimpleNamespace(adb=adb, screen=lambda: next(tree), tap=lambda n: taps.append(n.get('text')),
                                 await_node=lambda label: node(label, INSTALLER))
            loader = SimpleNamespace(loader=SimpleNamespace(exec_module=lambda _: None))
            with patch.dict('os.environ', env, clear=True), patch.object(stock.importlib.util, 'spec_from_file_location', return_value=loader), patch.object(stock.importlib.util, 'module_from_spec', return_value=ui), patch.object(stock.subprocess, 'check_output', return_value=data), contextlib.redirect_stdout(io.StringIO()):
                stock.main(file)
        return calls, taps

    def test_confirm_stock_flow(self):
        calls, taps = self.run_flow()
        self.assertEqual(taps, [stock.FIXTURE_APK, 'Install', 'Done'])
        self.assertFalse(any(c[0] == 'install' or 'appops' in c for c in calls))

    def test_consent_fails_closed(self):
        with self.assertRaisesRegex(AssertionError, 'per-source consent'):
            self.run_flow(consent=True)

    def test_unexpected_candidate_rejected(self):
        with self.assertRaisesRegex(AssertionError, 'showing Folia'):
            self.run_flow(launchable=False)

    def test_wrong_installed_bytes_rejected(self):
        with self.assertRaisesRegex(AssertionError, 'exact APK'):
            self.run_flow(data=b'other artifact')

    def test_non_host_environment_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'dedicated'):
            self.run_flow(env={})

    def test_not_ordinary_installer(self):
        with self.assertRaisesRegex(AssertionError, 'not attributed'):
            stock.check_attribution(f'package:{APP} installer=com.android.shell')

    def test_no_ambiguous_system_actions(self):
        with self.assertRaisesRegex(AssertionError, 'Ambiguous'):
            stock.unique_control([node('Install', INSTALLER), node('Install', INSTALLER)], 'Install', {INSTALLER})
        self.assertIsNone(stock.unique_control([node('Install', INSTALLER, 'false')], 'Install', {INSTALLER}))

    def test_reject_traversal_and_splits(self):
        for path in ('package:/data/app/../base.apk',
                     'package:/data/app/app/base.apk\npackage:/data/app/app/split.apk'):
            with self.assertRaises(AssertionError):
                stock.installed_path(path)

if __name__ == '__main__':
    unittest.main()
