# Portable preview

The preview uses one exFAT partition. The universal Mac app and the Windows and Linux runtimes share the same Archives folder. Quit Fieldbook and safely eject before switching computers. Leave the original drive unchanged. Test only with a disposable copy.

| Host | Open | Validation |
| --- | --- | --- |
| Apple silicon, macOS 15+ | Fieldbook.app | Local app and fixture tested |
| Intel, macOS 13.5+ | Fieldbook.app | Tested under Rosetta on a newer Mac |
| Windows 10/11 x64 | Start Fieldbook.cmd | Unsigned preview tested under x64 emulation. Native x64 PC validation pending. |
| Windows 11 on Arm | Start Fieldbook.cmd | Native ARM64 Electron, Node, AI and startup helper. Verified automatic launch and AI version in UTM from exFAT. Python and Valhalla use x64 emulation. |
| Debian 13 | Start Fieldbook.sh | ARM64 desktop, routing and preparation help tested on a virtual exFAT disk under Xvfb. |
| Ubuntu 24.04 | Start Fieldbook.sh | ARM64 desktop tested on virtual exFAT after optional setup. Route, Personal unlock, page, RTF preview, relock and uninstall passed. Browser fallback HTTP response tested. |
| Red Hat Enterprise Linux 10 | Start Fieldbook.sh | UBI 10 container checks only. ARM64 served the offline page. ARM64 and emulated x64 read the example route. Desktop unverified. |

## Linux preview

Open a terminal in the USB root and run `sh "Start Fieldbook.sh"`. The launcher selects x64 or ARM64. Use a trusted drive on a mount that permits execution. A desktop needs GTK 3, NSS, ALSA, GBM and support for sandboxed Chromium. AI uses libgomp. Speech uses espeak-ng and updates use curl. Linux startup is manual.

Where user namespaces or desktop libraries are unavailable, the launcher starts a local server on a random loopback port and asks xdg-open to open it. In a minimal environment, open the printed URL manually. The browser can keep its own local history. Personal requires the desktop app. Stop the server with Ctrl+C before ejecting. Keep sandbox protection enabled.

On a trusted Ubuntu 24.04 computer, follow [Ubuntu.txt](../scripts/Ubuntu.txt) for optional desktop setup. This needs an administrator and installs one runtime under /opt/fieldbook. The AppArmor profile is specific to the installed executable. It leaves the global namespace policy unchanged. The launcher checks the kit manifest digest before selecting the installed runtime. Repeat setup after kit changes. Archives and Personal remain on the drive.

The synthetic tile build and 1.181 km route passed with ARM64 and emulated x64. The x64 package substitutes Debian's LuaJIT library for the one in the Valhalla wheel. The original library crashed during tile construction under emulation. Native x64 hardware and full Linux update parity are unverified.

Run `sh "Prepare Fieldbook/Prepare.sh"` to copy a prepared kit. Test the small synthetic fixture with `sh "Start Fieldbook.sh" --fieldbook-check` on a disposable drive. This check requires the desktop and never switches to browser mode. Use a Linux filesystem for test scratch space when running the source suite because its symlink tests cannot create links on exFAT.

On Mac, open the single **Fieldbook.app**. macOS selects the native Electron binary. Fieldbook then uses the matching Node, Python, routing and AI executables inside the bundle. Intel support targets macOS 13.5 and later on compatible Intel hardware. Apple silicon support targets macOS 15 and later.

## Copy an existing offline collection

Use a trusted kit. The bundled SHA-256 list detects accidental changes. An attacker with write access could replace both the files and the list. The Mac signatures are ad hoc.

1. Format the destination separately. Use a new, empty exFAT partition. Never select the backup or source partition as the destination.
2. From a complete preview drive, open **Prepare Fieldbook** and run **Prepare.command** on a Mac, **Prepare.cmd** on Windows, or **Prepare.sh** on Linux. Enter the destination path, check the space estimate and type COPY. The utility does not format or fetch data.
3. For a separate legacy library and preview kit, pass the library root and destination as the two arguments to the same command. Add `--dry-run` to inspect first. Only Archives and Phone Library come from the library. Existing Personal content stays on the source. Ordinary history, settings, public PDF annotations and saved trips in Archives will travel.
4. Keep the source unchanged during the copy. On interruption, rerun with the same paths. Each completed file is compared with the source. A different destination file stops the copy. Temporary files use space on the destination. The space estimate excludes filesystem allocation overhead.
5. Quit the preparation program before testing the result. Use Settings to opt in to startup independently on each computer. The Windows helper uses a per-user Startup shortcut and a locally stored drive serial number and hash of the Windows runtime. Switching the option off removes that enrollment. After changing runtime versions or architecture, re-enable startup to register the new checksum.

## Developer packaging

Use an Apple silicon Mac with command line tools, CMake, Ninja and Python 3.9+. Prepare a trusted Apple silicon template with the existing data moved outside its application, then make it link-free with `scripts/prepare-exfat-mac.py`. Follow the [Intel routing probe](intel-valhalla-probe.md) to put the relocated binaries in `.build/intel-valhalla-probe/standalone`. Use a new output directory.

```sh
bash scripts/build-portable.sh .build/exfat-test/Fieldbook.app .build/kit
python3 tests/prepare_drive.py
```

The build fetches pinned dependencies, cross-compiles the Windows startup helper and Intel completion tool, and assembles the apps. No collection is bundled. Do not use the legacy full-build instructions to populate a test drive. The current preparation path requires a prebuilt library. Generating every dataset from scratch on Windows, Intel Mac or Linux is unfinished.

## Small importer checks

Set FIELD_TEST_APP to the absolute path of the target resources/app folder (or the x64 subfolder of the Universal Mac package). Run the matching bundled Python with `-IB tests/portable-importers.py` from the checkout. These 15 offline checks exercise postal and landmark indexing, rejection of an incomplete retailer update, business processing and restart, medication labels, and aerial imagery. They use tiny inputs and simulated transfers. They do not download full feeds, publish nationwide updates, or build an empty drive from sources.

## Verification

Use the small synthetic route created by `tests/exfat_mac_fixture.py` with a trusted config and the packaged tile builder. Run `tests/portable-routing.py CORE ROADS` to build a scratch graph and check the 1.181 km route. On a clean Windows guest, attach a disposable exFAT volume directly, with no system Python, Node or C++ redistributable preinstalled. Run `tests/windows-smoke.ps1 -Kit E:\` with the actual test drive letter. Use an independent guest for x64 and Windows 11 Arm.

Then test launch offline, saved trips, a small book and search index, encrypted attachments and export across hosts. Check interrupted update confirmation and refusal to auto-launch a changed runtime. Test opt-in, quit while attached, unplug, reconnect, login and removal of startup registration. Verify the drive ejects cleanly. Use only small representative inputs for builds and updates.


### Universal Mac test procedure

On an Apple silicon Mac with Rosetta, run both checks from the kit root. Each check should print a route distance, estimate and model selection. Rosetta is only needed for the Intel check. On an Intel Mac run only the x86_64 check.

```sh
app=Fieldbook.app
codesign --verify --deep --strict --all-architectures "$app"
for cpu in arm64 x86_64; do
  arch -"$cpu" "$app/Contents/MacOS/Electron" --fieldbook-check --user-data-dir="$(mktemp -d)"
  arch -"$cpu" /bin/sh "Prepare Fieldbook/Prepare.command" --help
done
```

### Windows 11 Arm test procedure

Use a disposable virtual USB disk with the Windows runtime at the root, a synthetic road grid, and an empty Personal area. Copy the repository’s `tests` folder and `scripts/prepare-drive.py` to matching locations at the root. In Command Prompt, change to the test drive root and run the following commands. The test suite loads JavaScript from the packaged application. The update tests simulate downloads and free space for small datasets.

```bat
set "FIELD_TEST_APP=%CD%Runtime\win-arm64\resources\app"
set "CORE=%FIELD_TEST_APP%\core"
"%CORE%\node.exe" --test tests\portable-regression.mjs
"%CORE%\runtime\reader\python.exe" -IB tests\prepare_drive.py
"%CORE%\runtime\reader\python.exe" -IB tests\business_test.py
"%CORE%\node.exe" tests\windows-startup.mjs
start "" /wait "Runtime\win-arm64\Fieldbook.exe" --fieldbook-check
echo %errorlevel%
```

The Phoenix route test skips without the full Arizona data. The separate synthetic grid check in `windows-smoke.ps1` exercises tile generation and routing. The startup test creates a shortcut under temporary profile paths and removes it. Actual login and reconnect still need separate checks. Allow several minutes for a cold scan of the Windows runtime over virtual USB.
