# Setup — animated profile README

Everything in this folder goes into the **iways29/iways29** profile repo.

## 1. Copy and push

Copy all of these into the repo root, then commit and push:

```
README.md
generate.mjs
make-pixels.py
photo.jpg
photo.pixels.json
assets/                  (18 SVGs: 9 cards × dark/light)
.github/workflows/update.yml
```

Your profile at github.com/iways29 picks up the README automatically.
Cards animate on their own (build → hold → clear → rebuild) and follow
the viewer's dark/light mode.

## 2. Enable the daily refresh

The workflow re-runs `generate.mjs` daily with the repo's default
`GITHUB_TOKEN`, so stats, languages, and the contribution graph stay
current, and commits only when something changed.

- Repo → **Settings → Actions → General**: allow actions, and under
  "Workflow permissions" choose **Read and write permissions**.
- To test immediately: **Actions → Update profile cards → Run workflow**.
- Heads-up: each refresh that changes a card adds a bot commit to this
  repo (which also counts on your contribution graph). If you'd rather
  have fewer, change the cron in `.github/workflows/update.yml` to
  weekly, e.g. `'17 5 * * 1'`.

## 3. Change the photo (optional)

The header photo grid is generated from `photo.jpg` (currently your
GitHub avatar). To swap it:

```bash
# replace photo.jpg with a square-ish photo, then:
pip install Pillow        # one-time
python3 make-pixels.py    # photo.jpg -> photo.pixels.json (40x40)
node generate.mjs         # rebuild assets/
```

Commit `photo.jpg`, `photo.pixels.json`, and `assets/`.

## 4. Tweak content

All text lives at the top of `generate.mjs` (subtitles, about lines,
stack, projects, links). Edit, run `node generate.mjs`, commit.

Notes:

- **Languages**: shares come from language bytes across your public
  repos. ASHVAA's HTML is largely generated output, which inflates
  HTML's share — add repo names to `EXCLUDE_REPOS` in `generate.mjs`
  to leave them out.
- **Offline**: without `GITHUB_TOKEN` the script uses the snapshot
  values baked into `generate.mjs`; contributions still fetch live
  from the public page, with an embedded snapshot as fallback.
- **Links inside cards**: GitHub renders SVGs as images, so links
  inside the projects/links cards aren't clickable in the README —
  that's why README.md repeats them as markdown links under each card.
