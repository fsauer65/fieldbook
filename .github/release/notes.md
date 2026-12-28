Prepare one exFAT drive for macOS, Windows and Linux on x64 and ARM64. Each platform uses the same offline collections.

### Build a full Fieldbook USB

With Git and Python 3.9 or newer installed, run these commands. On Windows, replace `python3` with `py -3`.

```sh
git clone --branch RUNTIME_TAG --depth 1 https://github.com/fsauer65/fieldbook.git
cd fieldbook
python3 init.py
```

1. Connect an empty exFAT drive. For a nationwide build, plan for hundreds of GB of downloads and temporary files on the drive. A 1 TB or larger external SSD is recommended. Setup does not format it.
2. The script downloads and verifies all six runtime archives automatically. Allow about 10 GB free on the computer for this step.
3. Choose **B** (build from sources). Enter the drive path, such as `/Volumes/FIELDBOOK` on macOS, `E:\` on Windows or `/media/alex/FIELDBOOK` on Linux. Confirm by typing **BUILD**.
4. Leave the drive connected and the computer awake and online. Setup installs the apps, downloads the AI models, maps and reference collections, and builds routing and search indexes. Allow several days. No manual collection downloads are needed.
5. After setup finishes successfully, open **Fieldbook.app** on macOS, **Start Fieldbook.cmd** on Windows, or run `sh "Start Fieldbook.sh"` from the drive root on Linux.

If interrupted, keep the hidden `.fieldbook-init` folder and run `python3 init.py build "DRIVE_PATH" --resume` from the same checkout, replacing `DRIVE_PATH` with the destination.

**Preview status** — The full nationwide build is experimental. The automated tests use small datasets. Native Apple silicon results are reported separately and may still be pending when this preview is published. **S** creates a small offline test dataset. Skip it when building a full drive.

The universal Mac app is ad hoc signed and has not been notarized by Apple. Windows builds are unsigned. Windows on Arm uses x64 emulation for Python and routing. Linux desktop support depends on the distribution. See the [setup guide and compatibility notes](https://github.com/fsauer65/fieldbook/blob/RUNTIME_TAG/docs/portable-preview.md) before preparing a drive.
