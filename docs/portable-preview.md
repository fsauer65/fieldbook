# Fieldbook platform compatibility

## Build on a runtime-only USB

Use [the bundled setup menu](../USER_GUIDE.md#set-up-a-runtime-only-drive) or run the preparation launcher with `build --in-place` and no destination. For example, on Linux run `sh "Prepare Fieldbook/Prepare.sh" build --in-place` from the drive root. Add `--resume` to continue an interrupted build. For a disposable test kit, `smoke --in-place` creates a small sample library.

## Starting from a fresh clone

Use Python 3.9 or newer on a supported Mac, Windows or Linux host. Run the following from a trusted checkout containing `runtime-release.json`. On Windows, use `py -3` in place of `python3`.

```sh
python3 init.py
```

The first run fetches all six ZIPs for the pinned [GitHub release](https://github.com/fsauer65/fieldbook/releases), checks SHA-256 digests from the checkout, and extracts the kit under `.build/releases/<tag>/kit`. Allow about 10 GB free on the host. Interrupted downloads resume on the next run if the server supports byte ranges. A verified cache works offline. Installing a new version creates a separate cache. The release must be published before a fresh checkout can download it.

Choose **S** to create a small offline sample or **B** for the large online build. Enter the path to a separate, already formatted, empty exFAT drive. Preparation never formats a drive. Every USB includes the Universal Mac app and both Windows and Linux architectures. A complete existing Fieldbook USB also offers **C** to copy its collection.

- For the command line, run `python3 init.py check`, then `python3 init.py smoke DEST`. Use a separate empty destination for `python3 init.py build DEST`.
- Before publication or without network access, use `python3 init.py --release-dir PATH check` with the six ZIPs matching this checkout. This seeds the same cache. For an existing trusted, unpacked kit, use `python3 init.py --kit PATH check` and supply `--kit PATH` on each invocation.
- If a cached kit fails verification, move the affected version directory aside and rerun. Keep the kit version unchanged while resuming a data build. The runtime and its importer scripts come from the pinned release, so a source change to an importer requires repackaging.
- Packaging a new kit still requires the [developer setup](#developer-packaging). Full online collections are separate from the runtime release.

Fieldbook uses one exFAT partition. The universal Mac app and the Windows and Linux runtimes share the same Archives folder. Quit Fieldbook and safely eject before switching computers. Leave the original drive unchanged. Test only with a disposable copy.

| Host | Open | Validation |
| --- | --- | --- |
| Apple silicon, macOS 15+ | Fieldbook.app | Local app and fixture tested |
| Intel, macOS 13.5+ | Fieldbook.app | Tested under Rosetta on a newer Mac |
| Windows 10/11 x64 | Start Fieldbook.cmd | Unsigned app tested under x64 emulation. Native x64 PC validation pending. |
| Windows 11 on Arm | Start Fieldbook.cmd | Native ARM64 Electron, Node, AI and startup helper. Verified automatic launch and AI version in UTM from exFAT. Python and Valhalla use x64 emulation. |
| Debian 13 | Start Fieldbook.sh | ARM64 desktop, routing and preparation help tested on a virtual exFAT disk under Xvfb. |
| Ubuntu 24.04 | Start Fieldbook.sh | ARM64 desktop tested on virtual exFAT after optional setup. Route, Personal unlock, page, RTF preview, relock and uninstall passed. Browser fallback HTTP response tested. |
| Red Hat Enterprise Linux 10 | Start Fieldbook.sh | UBI 10 container checks only. ARM64 served the offline page. ARM64 and emulated x64 read the example route. Desktop unverified. |

## Linux setup

Open a terminal in the USB root and run `sh "Start Fieldbook.sh"`. The launcher selects x64 or ARM64. Use a trusted drive on a mount that permits execution. A desktop needs GTK 3, NSS, ALSA, GBM and support for sandboxed Chromium. AI uses libgomp. Speech uses espeak-ng and updates use curl. Linux startup is manual.

Where user namespaces or desktop libraries are unavailable, the launcher starts a local server on a random loopback port and asks xdg-open to open it. In a minimal environment, open the printed URL manually. The browser can keep its own local history. Personal requires the desktop app. Stop the server with Ctrl+C before ejecting. Keep sandbox protection enabled.

On a trusted Ubuntu 24.04 computer, follow [Ubuntu.txt](../scripts/Ubuntu.txt) for optional desktop setup. This needs an administrator and installs one runtime under /opt/fieldbook. The AppArmor profile is specific to the installed executable. It leaves the global namespace policy unchanged. The launcher checks the kit manifest digest before selecting the installed runtime. Repeat setup after kit changes. Archives and Personal remain on the drive.

The synthetic tile build and 1.181 km route passed with ARM64 and emulated x64. The x64 package substitutes Debian's LuaJIT library for the one in the Valhalla wheel. The original library crashed during tile construction under emulation. Native x64 hardware and full Linux update parity are unverified.

Run `sh "Prepare Fieldbook/Prepare.sh"` to copy a prepared kit. Test the small synthetic fixture with `sh "Start Fieldbook.sh" --fieldbook-check` on a disposable drive. This check requires the desktop and never switches to browser mode. Use a Linux filesystem for test scratch space when running the source suite because its symlink tests cannot create links on exFAT.

On Mac, open the single **Fieldbook.app**. macOS selects the native Electron binary. Apple silicon uses the helpers inside the app. Intel Macs use the matching helpers in **Runtime/mac-x64** beside the app. Keep the app and Runtime folder together. Older kits have both sets inside the bundle. Intel support targets macOS 13.5 and later on compatible Intel hardware. Apple silicon support targets macOS 15 and later.

## Copy an existing offline collection

Use **Prepare Fieldbook → Copy** for distribution. A whole-drive clone also copies private developer backups and can include deleted data. Review the shared library and Phone Library for any files added by hand. The bundled SHA-256 list detects accidental changes. An attacker with write access could replace both the files and the list. Earlier previews used ad hoc Mac signatures. The owner release workflow requires Developer ID signing and Apple notarization.

1. Format the destination separately. Use a new, empty exFAT partition. Never select the backup or source partition as the destination.
2. From a complete Fieldbook drive, open **Prepare Fieldbook** and run **Prepare.command** on a Mac, **Prepare.cmd** on Windows, or **Prepare.sh** on Linux. Choose C and enter the destination path, check the space estimate and type COPY. Copy mode uses local files and does not format the drive.
3. For a separate legacy library and runtime kit, pass `copy` followed by the library root and destination as arguments to the same command. Add `--dry-run` to inspect first. Only the shared Archives content and Phone Library come from the library. Copy skips Personal, Inventory, activity, settings, saved places, trips, danger zones, PDF annotations, update overlays, NAIP imagery, optional iFixit files and user-added Gutenberg editions. It keeps the six bundled reference books and the searchable catalog.
4. Keep the source unchanged during the copy. On interruption, rerun with the same paths. Each completed file is compared with the source. A different destination file stops the copy. Temporary files use space on the destination. The space estimate excludes filesystem allocation overhead.
5. Quit the preparation program before testing the result. Use Settings to opt in to startup independently on each computer. The Windows helper uses a per-user Startup shortcut and a locally stored drive serial number and hash of the Windows runtime. Switching the option off removes that enrollment. After changing runtime versions or architecture, re-enable startup to register the new checksum.

## Developer packaging

Ship application dependencies on the drive. Test on clean machines without development tools or separately installed language runtimes. The platform requirements above still apply.

The Intel Mac router and tile builder must load the adjacent C++ runtime for Ventura compatibility. Packaging checks the required export and library search path before signing. For Windows, the packaging Mac uses LLVM objdump to check static imports against adjacent libraries in the app, core, routing, AI and reader directories. Both Windows builds use x64 reader and routing processes. Run `python3 tests/portable_dependencies.py` to test these checks. Also test on each supported OS because static checks cannot exercise libraries opened at runtime.

The release workflow builds whisper.cpp on Windows and Linux for each CPU. For a manual six-runtime build, run `python scripts/build-whisper.py TARGET` with CMake and a native C++ toolchain on each matching host. Copy each output directory to `.build/whisper/TARGET` on the packaging Mac. Targets are `win-x64`, `win-arm64`, `linux-x64` and `linux-arm64`. The Mac build compiles both Mac targets automatically.

Use an Intel or Apple silicon Mac with command line tools, CMake, Ninja and Python 3.9+. Prepare a trusted Apple silicon template with the existing data moved outside its application, then make it link-free with `scripts/prepare-exfat-mac.py`. Follow the [Intel routing probe](intel-valhalla-probe.md) to put the relocated binaries in `.build/intel-valhalla-probe/standalone`. Use a new output directory.

```sh
bash scripts/build-portable.sh .build/exfat-test/Fieldbook.app .build/kit
python3 tests/prepare_drive.py
```

The build fetches pinned dependencies, cross-compiles the Windows startup helper and Intel completion tool, and assembles the apps. No collection is bundled. Do not use the legacy full-build instructions to populate a test drive. The preparation tools include the shared importer code and dependencies. The full online build remains experimental.

### Releasing a universal kit

**GitHub builds and tests. Only the owner publishes from a Mac.** The workflow has read-only repository permissions. Merging to main, retrying a job or running the workflow manually never creates a public release or updates either installer pin.

1. Merge the reviewed changes into main. Open [Universal runtime checks](https://github.com/fsauer65/fieldbook/actions/workflows/runtime.yml). On a runtime change, GitHub builds all six targets and tests the candidate on both architectures of macOS, Windows and Linux. If no artifact was built, select **Run workflow** on main and enable **Build and test a candidate without publishing**.
2. Wait for all candidate tests and the **Apple silicon result** check. The only exception is a GitHub-confirmed timeout before a hosted Apple silicon runner is assigned. The release command warns when this happens. A failed step, manual cancellation or timeout after assignment blocks the release. Use the numeric run ID from the run URL. The candidate expires after seven days. If a previously cancelled job leaves more than one artifact for a run, start a new run.
3. On your Mac, use a clean main checkout at the exact tested commit. Allow at least 16 GiB of free space. Use the repository owner's GitHub CLI login, an active Developer ID Application certificate with its private key in Keychain, and Apple's command line tools. The helper recognizes the locally installed, signed GitHub CLI at `.build/pr-tools/gh` if `gh` is absent from PATH.
4. Keep your Apple credentials local. If the Keychain profile does not already exist, run `xcrun notarytool store-credentials Fieldbook` interactively once. Use `--profile NAME` on the release command for a different profile. See [Apple’s notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

Replace `RUN_ID` with the number from GitHub. The first command checks the owner, signing identity, source, jobs and artifact metadata. It makes no release changes. Run the second only when you intend to publish a preview.

```sh
bash scripts/publish-runtime.sh RUN_ID
bash scripts/publish-runtime.sh RUN_ID --publish
```

For a stable version, add `--stable 1.0.0` to both commands, substituting the intended version. A stable release advances only `runtime-stable.json`. A preview advances only `runtime-release.json`. The next preview series follows the latest stable patch. Each release must advance its channel.

**Confirm the exact tag in Terminal.** This authorizes signing, sending the Mac software to Apple, publishing to GitHub and fast-forwarding main. The command downloads the candidate, verifies the artifact digest and all six archives, signs the native code and helpers with a secure timestamp and hardened runtime, refreshes the Intel inventory and signs the outer app. Apple receives the Mac app and its external Intel runtime. Other platforms retain their existing signing status.

Only an Accepted result proceeds to stapling. The helper verifies the signature and ticket, rebuilds the hashes and packages, then rechecks a fresh extraction. It creates a tagged commit without editing your working files. It uploads to a draft, checks GitHub's digests for all seven assets, publishes and finally fast-forwards the installer pin. A failed validation or a newer main commit stops publication. No force pushes are used.

**Retrying.** Inspect Apple's log if notarization fails. For an interrupted upload, keep `.build/owner-releases` and repeat the same command while the run remains available. The saved signed archives are verified and reused, since signing again would change timestamps and digests. If a pin push failed, resolve any competing changes before retrying. Never replace public assets or retag a different build.

This workflow checks the owner login and the Apple team. It relies on GitHub repository permissions to prevent other writers from creating releases through the website or API. Keep write access and access to the local signing key restricted. Never put a private key, credential or notarization profile in the repository or Actions secrets.

## Building from sources

Use a trusted packaged kit and a separate empty, formatted drive. In Prepare Fieldbook, choose B for a large online build. The same launcher accepts commands from a terminal. The repository entry point `python3 init.py` uses the pinned runtime by default and accepts `--kit PATH`. The packaged launchers use the bundled interpreter.

| Command | Purpose |
| --- | --- |
| `plan` | List the stages without downloading collections. The runtime may be fetched first. |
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

## Runtime updates on prepared drives

The preparation archive includes `Fieldbook.release.json` with the release tag, data requirements and digest of the file index. Setup copies it to the drive root. Older kits without this file have no updater. An unpackaged development build has no release channel.

The updater reads the stable manifest from `runtime-stable.json` on main. Its initial value is JSON null until the first stable release. Preview users also check `runtime-release.json`. Only a higher version qualifies. For example, 1.1.0-preview.2 follows 1.0.0 and precedes 1.1.0. Use the [local owner release command](#releasing-a-universal-kit) for either channel. After a stable release is available, use `python3 init.py --stable` to prepare a drive from the stable pin.

New drives start with every platform. Updating defaults to the installed set and always includes the current host. macOS uses a single archive for both architectures. The other choices are Windows and Linux, each with x64 and ARM64 archives. A smaller selection requires confirmation. The updater keeps the previous platform set for rollback until startup and data validation succeed.

On a partial drive, Settings can also offer additional platforms when the selected feed still lists the exact installed tag and index digest. The updater stages copies of the retained platforms, downloads the additions and shared tools, and checks the combined files against the universal index. If a newer release is offered, include any missing platforms in that update. A partial drive records its selection in `Fieldbook.release.json`. The original index stays intact.

### Data rules and checks

Keep the format requirements in `scripts/runtime-data.json` in sync with the importers. Each rule applies when its collection is installed. For example, `"dailymed": {"format": 2, "action": "reindex"}` asks the target importer to rebuild an older sections index on a copy. The USDA and world food catalogs use SQLite's user version and a full download if incompatible. Unsupported conversions block installation. Add a reader, safe conversion and corresponding recovery paths before declaring a new requirement.

Freshness checks compare publisher metadata with installed source versions. Each request has a six-second deadline and a four MiB limit, reduced to 64 KiB for release manifests. Test timeouts and unavailable metadata without connecting to publishers using `python3 tests/runtime_update_test.py`. Run `node --test tests/runtime-updates.test.js` for the schedule, approval and recovery tests.

### Interrupted activation

On macOS, Fieldbook checks the Developer ID team, notarization and signed inventory of the external Intel runtime before using the new importer and again before activation. The owner release command applies the same checks to the repackaged release.

On first launch, Fieldbook hashes the installed runtime files against the approved release index. This can take several minutes on a USB drive. Each database listed in the activation journal must be present and compatible, even if the collection is normally optional. Keep the drive connected until validation finishes.

Keep the drive connected and close other copies of Fieldbook. Reopen it normally first. During activation, `.fieldbook-update/previous` holds the working files. The next launch restores them if the previous launch stopped before confirmation. After a successful startup, the committed marker lets cleanup resume safely.

If power was lost while a launcher was being moved and it no longer opens, use the same computer and open a terminal in the drive root. Find the most recent `runner-*` directory inside `.fieldbook-update`. Only use the helper on your own trusted drive. Replace `runner-XXXXXX` below with that directory name. The last argument tells the helper that Fieldbook has already exited.

On macOS or Linux use the following command.

```sh
.fieldbook-update/runner-XXXXXX/node .fieldbook-update/runner-XXXXXX/activate.cjs "$PWD" 0
```

On Windows use PowerShell.

```powershell
& .\.fieldbook-update\runner-XXXXXX\node.exe .\.fieldbook-update\runner-XXXXXX\activate.cjs $PWD.Path 0
```

Wait for Fieldbook to reopen before ejecting the drive. A failed update can be retried through Settings.
