import contextlib
import hashlib
import importlib.util
import io
from pathlib import Path
from subprocess import CalledProcessError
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

def node(text, pkg, enabled='true', **kwargs):
    return Element('node', text=text, package=pkg, enabled=enabled, **kwargs)

def files_settings(source='Files', checked='false'):
    p = 'com.android.settings'
    return [node('Install unknown apps', p), node(source, p), node('Allow from this source', p),
            node('Source switch', p, **{'class': 'android.widget.Switch', 'checkable': 'true', 'checked': checked})]

class StockTest(unittest.TestCase):
    def run_flow(self, consent=False, data=APK, launchable=True, env=ENV, source="Files"):
        calls, taps = [], []
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'fixture.apk'
            file.write_bytes(APK)
            def adb(*args):
                calls.append(args)
                if args[:5] == ("shell", "pm", "list", "packages", "-s"):
                    return "package:" + stock.DOWNLOADS
                if args[:4] == ("shell", "cmd", "appops", "get"):
                    mode = "allow" if "Allow from this source" in taps else "default"
                    return f"REQUEST_INSTALL_PACKAGES: {mode}; time=+1s"
                if args[:3] == ('emu', 'avd', 'name'):
                    return 'folia-smoke\nOK'
                if args[:2] == ('shell', 'sha256sum'):
                    return hashlib.sha256(APK).hexdigest() + '  fixture.apk'
                if args[:5] == ('shell', 'pm', 'list', 'packages', '-i'):
                    return f'package:{APP} installer={INSTALLER}'
                if args[:3] == ('shell', 'pm', 'path'):
                    return 'package:/data/app/unique/base.apk'
                return ''
            install = [node('Install', INSTALLER, **{'resource-id': 'android:id/button1'}),
                       node('Folia' if launchable else 'Different app', INSTALLER, **{'resource-id': 'android:id/alertTitle'}),
                       node('Do you want to install this app?', INSTALLER,
                            **{'resource-id': 'com.android.packageinstaller:id/install_confirm_question'})]
            after = [[node('Settings', INSTALLER)], files_settings(source),
                     files_settings(source, 'true'), [node(stock.FIXTURE_APK, FILES)], install] if consent else [install]
            tree = iter([[node(stock.FIXTURE_APK, FILES)]] + after)
            ui = SimpleNamespace(adb=adb, screen=lambda: next(tree, []), tap=lambda n: taps.append(n.get('text')),
                                 await_node=lambda label: node(label, INSTALLER))
            loader = SimpleNamespace(loader=SimpleNamespace(exec_module=lambda _: None))
            with patch.dict('os.environ', env, clear=True), patch.object(stock.importlib.util, 'spec_from_file_location', return_value=loader), patch.object(stock.importlib.util, 'module_from_spec', return_value=ui), patch.object(stock.subprocess, 'check_output', return_value=data), contextlib.redirect_stdout(io.StringIO()):
                stock.main(file)
        return calls, taps

    def test_confirm_stock_flow(self):
        calls, taps = self.run_flow()
        self.assertEqual(taps, [stock.FIXTURE_APK, 'Install', 'Done'])
        self.assertFalse(any(c[0] == 'install' or 'appops' in c for c in calls))

    def test_downloads_not_ready_then_recovers(self):
        actions = []
        pauses = []
        sha = hashlib.sha256(APK).hexdigest()
        def adb(*args):
            actions.append(args)
            if args[0] == "push" and sum(a[0] == "push" for a in actions) == 1:
                raise CalledProcessError(1, args)
            if args[:2] == ("shell", "sha256sum"):
                return sha + "  fixture.apk"
        stock.stage_download(adb, Path("fixture.apk"), sha, attempts=2, pause=pauses.append)
        self.assertEqual(pauses, [2])
        self.assertEqual(sum(a[0] == "push" for a in actions), 2)

    def test_downloads_denied_stops_and_does_not_install(self):
        actions = []
        def adb(*args):
            actions.append(args)
            if args[0] == "push":
                raise CalledProcessError(1, args)
        with self.assertRaises(CalledProcessError):
            stock.stage_download(adb, Path("fixture.apk"), "", attempts=2, pause=lambda _: None)
        self.assertEqual(sum(a[0] == "push" for a in actions), 2)
        self.assertFalse(any(a[:2] == ("shell", "am") for a in actions))

    def test_invalid_download_digest_fails_without_retry(self):
        actions = []
        def adb(*args):
            actions.append(args)
            return "wrong  fixture.apk"
        with self.assertRaisesRegex(AssertionError, "does not match"):
            stock.stage_download(adb, Path("fixture.apk"), "expected", pause=lambda _: self.fail("unexpected retry"))
        self.assertEqual(sum(a[0] == "push" for a in actions), 1)

    def test_consent_uses_normal_files_ui(self):
        calls, taps = self.run_flow(consent=True)
        self.assertEqual(taps, [stock.FIXTURE_APK, 'Settings', 'Source switch', stock.FIXTURE_APK, 'Install', 'Done'])
        self.assertIn(('shell', 'input', 'keyevent', 'KEYCODE_BACK'), calls)
        self.assertFalse(any(c[:4] == ('shell', 'cmd', 'appops', 'set') or c[0] == 'install' for c in calls))

    def test_download_manager_consent_taps_the_observed_system_control(self):
        calls, taps = self.run_flow(consent=True, source="Download Manager")
        self.assertEqual(taps, [stock.FIXTURE_APK, 'Settings', 'Allow from this source', stock.FIXTURE_APK, 'Install', 'Done'])
        self.assertTrue(any(c[:4] == ('shell', 'cmd', 'appops', 'get') for c in calls))
        self.assertFalse(any(c[:4] == ('shell', 'cmd', 'appops', 'set') or c[0] == 'install' for c in calls))

    def test_download_manager_must_be_system_package(self):
        with self.assertRaisesRegex(AssertionError, "recognized system package"):
            stock.downloads_allowed(lambda *_: "package:com.example.downloads")

    def test_unknown_source_consent_fails_closed(self):
        with self.assertRaisesRegex(AssertionError, 'per-source consent'):
            self.run_flow(consent=True, source='Chrome')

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

    def test_missing_stock_confirmation_reports_the_last_system_screen(self):
        remaining = iter([0, 1, 2, 3])
        ui = SimpleNamespace(screen=lambda: [node('Download Manager', 'com.android.settings'),
                                             node('Private unrelated content', 'other')])
        try:
            stock.await_install_confirmation(ui, timeout=3, monotonic=lambda: next(remaining), pause=lambda _: None)
        except AssertionError as e:
            self.assertIn('Download Manager', str(e))
            self.assertNotIn('Private unrelated content', str(e))
        else:
            self.fail('The missing confirmation was accepted')

    def test_padded_package_manager_columns_are_recognized(self):
        listing = f'package:{APP}   \tinstaller={INSTALLER}  '
        self.assertEqual(stock.check_attribution(listing), INSTALLER)
        self.assertEqual(stock.summarize_install_provenance(listing, '')['installer'], [INSTALLER])

    def test_ambiguous_and_multiline_package_rows_are_rejected(self):
        row = f'package:{APP}  installer={INSTALLER}'
        for listing in (row + '\n' + row, f'package:{APP}\ninstaller={INSTALLER}',
                        f'package:{APP}.dev installer={INSTALLER}'):
            with self.assertRaises(AssertionError):
                stock.check_attribution(listing)

    def test_provenance_records_roles_without_accepting_a_missing_installer(self):
        listing = f'package:{APP} installer=null'
        dump = "installerPackageName=null\n  initiatingPackageName=com.google.android.packageinstaller\n"
        self.assertEqual(stock.summarize_install_provenance(listing, dump),
                         dict(installer=['null'], installerPackageName=['null'],
                              initiatingPackageName=[INSTALLER]))
        with self.assertRaises(AssertionError):
            stock.check_attribution(listing)

    def test_provenance_does_not_copy_paths_or_unrelated_output(self):
        listing = 'package:unrelated.app installer=com.android.shell'
        dump = '  codePath=/data/app/anything\n  initiatingPackageName=https://private.example\n'
        self.assertEqual(stock.summarize_install_provenance(listing, dump), {})

    def test_reject_traversal_and_splits(self):
        for path in ('package:/data/app/../base.apk',
                     'package:/data/app/app/base.apk\npackage:/data/app/app/split.apk'):
            with self.assertRaises(AssertionError):
                stock.installed_path(path)

if __name__ == '__main__':
    unittest.main()
