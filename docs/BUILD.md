# Building

Compiling Chromium takes most of a day on a normal computer. GitHub does it for
free for public projects, so all builds run there: open **Actions**, choose a
workflow and press **Run workflow**.

| Workflow | Result |
| --- | --- |
| `windows` | The Windows version. Tick *Release build* for the one to give to others. |
| `preview-linux` | A quick Linux version to try changes, in the release *preview* |
| `own-files` | Compiles only the source files we change, to find mistakes within minutes |
| `restart-windows` | Starts a `windows` build again with the newest changes, without preparing the source again |
| `package` | Makes the installer from a `windows` build and puts it on the Releases page |
| `test-windows` | Installs a release on a fresh Windows machine and uses it |
| `test-online` | Tries the Linux version with real websites and the web store |
| `try-installer` | Shows the window of the installer on a Windows machine |
| `checks` | Runs on every change: pages, Discord helper and scripts |

The compile is split over many machines. One machine prepares the source code,
the others compile a part each, and the last one joins and links them.

**After a small change**, enter the run ID of an earlier build under *reuse* (the
number in the address of the run). Then only what changed is compiled again.

## Making the installer

This happens by itself after a `windows` build: `package` adds the pages, the Discord
helper and the pictures and puts the installer into the release *test*, and
`test-windows` tries it. After a change to the pages, the helper or the pictures, run
only `package` again, with the run ID of the last finished `windows` build. Tick
*Release for everyone* for a version to give to others.

The same on your own computer, with Linux or WSL. An existing installer works as the
source too, for example to put your own pictures into it:

```
sudo apt install golang nodejs npm p7zip-full g++-mingw-w64-x86-64
npm ci --prefix pages
python3 build/package.py Serpents-Browser-Setup.exe 1.0.0 dist
```

Pictures in `assets/backgrounds` and `assets/discord` are used if they are there.
They are not in this repository, because not all of them are free to share.

## Tests

`test/` uses a finished browser like a person would: it opens tabs, clicks and
types, with a pretend internet and a pretend Discord. `online.mjs` uses the real
internet instead and is started by the workflows.

```
cd test
npm ci
SERPENTS_BROWSER=/path/to/chrome npm test
```

## Trying the pages without a build

```
cd pages
npm ci
npm run build
```

Then replace the folder `resources\serpents` next to an installed browser with
`pages/dist/serpents` and start the browser again.

## Updating Chromium

1. Look up the newest versions of
   [ungoogled-chromium-windows](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases)
   and [ungoogled-chromium-portablelinux](https://github.com/ungoogled-software/ungoogled-chromium-portablelinux/releases)
   and enter them in `build/base.env`.
2. Run `preview-linux`. If a patch no longer fits, the first job says which one.
3. Fix it, then run `windows`.

Do this at least once a month. Chromium updates close security holes.
