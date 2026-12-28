# Portable preview

## Starting from a fresh clone

A checkout alone cannot prepare a universal USB. The repository entry point requires a prebuilt kit. It does not download the kit or compile the runtimes. Changes to importer code in the checkout take effect after repackaging.

- **With a trusted kit or a working portable USB**, use its Prepare Fieldbook launcher on a supported host. Choose C to copy an existing library or B to download and index the collections on a separate empty exFAT drive. A runtime-only kit has no library to copy.
- **Without a kit**, follow [Developer packaging](#developer-packaging) on an Apple silicon Mac. It requires an existing app template and a separately prepared Intel router. Once you have the kit, follow [Building from sources](#building-from-sources) on any supported host.

For a local kit in `.build/kit`, run `python3 init.py plan` and `python3 init.py check` from the checkout. Use `python3 init.py smoke DEST` for a small offline sample including the runtimes. Use a different empty destination for `python3 init.py build DEST`. Replace DEST with the mounted drive path.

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
2. From a complete preview drive, open **Prepare Fieldbook** and run **Prepare.command** on a Mac, **Prepare.cmd** on Windows, or **Prepare.sh** on Linux. Choose C and enter the destination path, check the space estimate and type COPY. Copy mode uses local files and does not format the drive.
3. For a separate legacy library and preview kit, pass `copy` followed by the library root and destination as arguments to the same command. Add `--dry-run` to inspect first. Only Archives and Phone Library come from the library. Existing Personal content stays on the source. Ordinary history, settings, public PDF annotations and saved trips in Archives will travel.
4. Keep the source unchanged during the copy. On interruption, rerun with the same paths. Each completed file is compared with the source. A different destination file stops the copy. Temporary files use space on the destination. The space estimate excludes filesystem allocation overhead.
5. Quit the preparation program before testing the result. Use Settings to opt in to startup independently on each computer. The Windows helper uses a per-user Startup shortcut and a locally stored drive serial number and hash of the Windows runtime. Switching the option off removes that enrollment. After changing runtime versions or architecture, re-enable startup to register the new checksum.

## Developer packaging

Use an Apple silicon Mac with command line tools, CMake, Ninja and Python 3.9+. Prepare a trusted Apple silicon template with the existing data moved outside its application, then make it link-free with `scripts/prepare-exfat-mac.py`. Follow the [Intel routing probe](intel-valhalla-probe.md) to put the relocated binaries in `.build/intel-valhalla-probe/standalone`. Use a new output directory.

```sh
bash scripts/build-portable.sh .build/exfat-test/Fieldbook.app .build/kit
python3 tests/prepare_drive.py
```

The build fetches pinned dependencies, cross-compiles the Windows startup helper and Intel completion tool, and assembles the apps. No collection is bundled. Do not use the legacy full-build instructions to populate a test drive. The preparation tools include the shared importer code and dependencies. The full online build remains experimental.

## Building from sources

Use a trusted packaged kit and a separate empty, formatted drive. In Prepare Fieldbook, choose B for a large online build. The same launcher accepts commands from a terminal. The repository entry point `python3 init.py` uses .build/kit by default and accepts `--kit PATH`. The packaged launchers use the bundled interpreter.

| Command | Purpose |
| --- | --- |
| `plan` | List the stages without downloading data. |
| `check` | Check the selected interpreter, modules, SQLite features, Node and tile builder. |
| `smoke DEST --data-only` | Generate small offline samples in an existing empty directory. Omit the flag to copy the runtime kit too. |
| `build DEST` | Copy the verified kit and start the full online collection. Allow space for downloads, temporary files and output. |
| `build DEST --resume` | Explicitly continue an interrupted build with the same kit. Completed stages are retained. |

The build writes to .fieldbook-init and publishes Phone Library and Archives after the stages succeed. The cache stays on the target. Keep this directory while a build is incomplete. Personal starts empty. Do not launch the destination during preparation. Source builds use the system curl program for online downloads. A full build can require hundreds of GB, and some feeds change by edition.

## Small importer checks

The offline smoke test builds a 16-node road grid, routes 1.181 km, imports a book catalog and place data, builds imagery tiles, recognizes a scanned PDF and exports the phone library. The grid is a build fixture and is not a complete desktop collection. The test passed on Apple silicon, Rosetta x64, Windows 11 ARM with x64 and ARM64 Node, Ubuntu ARM64 and a UBI 10 x64 container under emulation. Windows tests used x64 Python and Valhalla in both cases. Run `tests/initialization_test.py` with the bundled Python 3.12 for host selection, dispatch and resume checks. Full-scale builds, live feed availability and all cross-host resumptions remain unverified.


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
