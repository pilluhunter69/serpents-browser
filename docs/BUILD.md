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
| `package` | Makes the installer from a `windows` build and puts it into the release *test* |
| `test-windows` | Installs a release on a fresh Windows machine and uses it |
| `test-online` | Tries the Linux version with real websites and the web store |
| `try-installer` | Shows the window of the installer on a Windows machine |
| `update-chromium` | Runs every three hours: looks for a newer Chromium, builds and tests with it, and publishes a new version |
| `checks` | Runs on every change: pages, Discord helper and scripts |

The compile is split over many machines. One machine prepares the source code,
the others compile a part each, and the last one joins and links them.

**After a small change**, enter the run ID of an earlier build under *reuse* (the
number in the address of the run). Then only what changed is compiled again.

## Making the installer

This happens by itself after a `windows` build: `package` adds the pages, the Discord
helper and the pictures and puts the installer into the release *test*, and
`test-windows` tries it. After a change to the pages, the helper or the pictures, run
only `package` again, with the run ID of the last finished `windows` build.

The same on your own computer, with Linux or WSL. An existing installer works as the
source too, for example to put your own pictures into it:

```
sudo apt install golang nodejs npm p7zip-full g++-mingw-w64-x86-64
npm ci --prefix pages
python3 build/package.py Serpents-Browser-Setup.exe 1.0.0 dist
```

Pictures in `assets/backgrounds` and `assets/discord` are used if they are there.
They are not in this repository, because not all of them are free to share.

## Publishing a change

Every installed browser finds a new version on the Releases page by itself. For a change
of our own, run `update-chromium` and tick *publish*. Enter the Chromium version from
`build/base.env` under *again*, the run ID of the last finished `windows` build under
*build*, and what is new under *news*. It publishes the version in
`build/version.txt`, or the next one if that is out already. It makes the
installer, tests it and only then publishes it, which takes about half an hour.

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

`update-chromium` does it by itself: it enters the newest versions of
[ungoogled-chromium-windows](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases)
and [ungoogled-chromium-portablelinux](https://github.com/ungoogled-software/ungoogled-chromium-portablelinux/releases)
in `build/base.env`, counts up `build/version.txt`, builds, tests and publishes. If
something goes wrong, it opens an issue and publishes nothing. Then:

1. Look at the run. If a patch no longer fits, `prepare` says which one. The branch
   `chromium-...` has the new versions.
2. Fix the patch in `patches/serpents` on `main`.
3. Run `update-chromium` again and enter the Chromium version under *again*.

New versions of Chromium come about once a week, and most of them close security holes.
