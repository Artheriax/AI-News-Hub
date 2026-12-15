# AI News Hub

A public AI news aggregator that collects and categorizes AI updates from selected YouTube channels and RSS feeds into one static timeline. It also publishes its own [RSS feed](data/feed.xml) and [JSON Feed](data/feed.json).

## Sources

Configured in [`sources.yaml`](sources.yaml):

| Source | Type |
| --- | --- |
| AI Search, AI Explained, Fireship, Two Minute Papers, Bijan Bowen, World of AI | YouTube channel RSS (no API key) |
| Google DeepMind, Google AI Blog, The Decoder, TechCrunch AI, MIT Technology Review AI | RSS |
| The Batch | HTML listing (`type: batch`) |
| Hugging Face Papers | Daily Papers API → top by upvotes over the last 7 days |
| Artificial Analysis | 13 leaderboards (editing, text-to-image, text-to-video, music, models, TTS — incl. open-weights / no-audio variants) → top 10 each |
| [Epoch AI Benchmarking Hub](https://epoch.ai/benchmarks) | `benchmark_data.zip` → Epoch Capabilities Index + 9 benchmark boards (SWE-bench Verified, Terminal-Bench, HLE, GPQA Diamond, ARC-AGI-2, FrontierMath, SimpleQA Verified, OSWorld 2.0, GDPval) plus open-weight variants → top 10 each (CC BY 4.0) |
| [ai-search.io](https://ai-search.io) | Featured link |

The fetcher requests each source **sequentially with a delay** (`delay_seconds`, currently 1s) to avoid rate limits. HTTP requests retry automatically with backoff for 429/5xx responses.

A failing source keeps its previous items. A source that responds successfully but returns **zero usable items** is also treated as a failure, so a feed-parser breakage cannot silently wipe the timeline. Items older than `max_age_days` (default: 30 days) are excluded (leaderboard snapshots are replaced on each successful fetch). Sources removed from `sources.yaml` are pruned from the data and health rows on the next run.

Items without a publication date keep their previous date when possible; genuinely new undated items use the fetch time. Future-dated items are clamped so they cannot pin the top of the feed indefinitely. All URLs are restricted to `http(s)`.

RSS summaries are cleaned of syndication boilerplate ("The article … appeared first on …", "Continue reading…") and prefer the longer real description in `content` when a feed's `summary` is only an image caption.

## Local usage

```bash
pip install -r requirements.txt
python fetch.py          # writes data/items.json + data/feed.xml + data/feed.json
python -m http.server 8000
```

Open http://localhost:8000

Options:

```bash
python fetch.py --only Fireship   # only sources whose name contains "Fireship"
python fetch.py --config path/to/sources.yaml
```

Tests and linting:

```bash
pip install -r requirements-dev.txt
ruff check .
pytest -q
```

## Site

Static site (no framework): [`index.html`](index.html), [`app.js`](app.js), [`styles.css`](styles.css).

- Dark (#161616/#222) + light themes, **Lexend** typeface, yellow/magenta/cyan accents
- Animated particle background (canvas; static frame when reduced motion is requested) + smooth load/scroll reveals
- Unified timeline (videos, articles, papers, newsletter issues) — 12 items per page with Prev/Next, date dividers (Today / Yesterday / date), and search-match highlighting
- Source & category filters, search (press `/` to focus, `Esc` to clear), reset-filters shortcut and helpful empty states, dark mode with theme-aware toggle icon
- Saved items (localStorage, shareable `?saved=1` view)
- Shareable state: `?q=`, `?category=`, `?source=`, `?saved=`, `?board=`, and `?page=` are synced to the URL; the structured-data search action works
- YouTube thumbnails, source badges, vote counts for papers, self-updating relative timestamps and freshness/stale state
- **New data** pill when a newer `items.json` appears while the tab is open
- Leaderboard cards (top 10 per board) from **Artificial Analysis** (media arenas, Intelligence Index) and **Epoch AI** (Epoch Capabilities Index + independent model benchmarks, incl. open-weight variants), with per-board “as of” times, rank movement (▲/▼) between snapshots, and group filter chips (Image / Video / Music / Models / Speech / Benchmarks)
- **Best picks** (`Use model X for Y` per task, Closed/Open toggle) curated in [`data/tasks.yaml`](data/tasks.yaml); both benchmark winners (Epoch AI boards) and media winners (Artificial Analysis boards) refresh from live leaderboards on every fetch
- **Compare** (up to 3 models side-by-side across all boards, shareable `#compare?m=` links, no duplicate slots, per-model board-win summary, winner highlights only when ≥2 picks score, working Clear)
- **New** badges for items since your last visit (auto-clear), loading skeletons, stale-data pill (>2h)
- **PWA** (installable, offline shell) · SEO/OG tags · `sitemap.xml`/`robots.txt` · `404.html` · per-source **health chips** in the footer (including consecutive-failure streaks)
- **RSS + JSON Feed** generated on every fetch from the latest 60 items

## Data

`data/items.json` has `schema_version: 1` and contains:

- `generated_at`, `items`, `featured`, `leaderboards`, `best_picks`, `health`
- Items: `id`, `title`, `url`, `source`, `category`, `published`, `summary`, `thumbnail`, plus `kind`/`channel`/`upvotes` where relevant
- Leaderboards: `id`, `label`, `group`, `variant`, `note`, `url`, `score_label`, `fetched_at`, and `entries` with `rank`, `previous_rank`, `rank_delta`, `name`, `creator`, `score`, `meta`, plus optional `open` (open-weights flag from Epoch AI)
- Health: per-source `ok`, `items`, `error`, `checked_at`, `failed_streak`, `last_ok_at`

Writes are atomic (temp file + replace), so an interrupted run cannot leave a truncated JSON file.

## Best picks & attribution

- Edit [`data/tasks.yaml`](data/tasks.yaml) to change task labels, canonical benchmark links, or `board_closed` / `board_open` mappings. Winner fields in that file are fallbacks used only if a board is unavailable.
- Benchmark tasks (`coding`, `terminal`, `reasoning`, `agentic`, `writing`) map to Epoch AI boards — SWE-bench Verified, Terminal-Bench, HLE, OSWorld 2.0 and GDPval — and refresh on every fetch (closed winners prefer the top non-open-weights model; open winners come from the open-weight board). Media tasks (`image`, `video`, `speech`) map to Artificial Analysis boards. `fetch.py` fills winners and the closed-board runner-up from the live leaderboards, so cards cannot drift from the displayed boards.
- Benchmark data: **Epoch AI, ‘Capabilities & benchmarking’** — [https://epoch.ai/benchmarks](https://epoch.ai/benchmarks), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The fetcher downloads Epoch's public `benchmark_data.zip`, uses `benchmark_metadata.csv` for score columns/scales, collapses model variants to the best score per canonical model, and keeps previous entries if the archive or a board fails to parse. Cards link to the matching Epoch AI benchmark page; `note` fields mention Epoch-run vs external results.
- Media arena data and Elo scores are from [Artificial Analysis](https://artificialanalysis.ai). Best-picks and Compare interaction patterns were inspired by [AI Release Tracker](https://aireleasetracker.com/benchmark).
- Open vs closed classification uses Epoch's accessibility metadata (`open` on leaderboard entries), plus `open_patterns` in `tasks.yaml` and membership in the open-weights boards.
- `data/tasks.yaml` is merged into `data/items.json` as `best_picks` (no network needed for tasks; the previous snapshot is reused if the file is missing).

## Updates

[`.github/workflows/update.yml`](.github/workflows/update.yml):

- **Every 30 minutes:** `*/30 * * * *` UTC — avoids GitHub's top-of-hour schedule congestion, which can drop scheduled runs
- **Manual:** Actions → *Update and deploy* → *Run workflow* (optional `only` source filter)

The workflow runs `fetch.py`, commits changed `data/items.json`, and deploys the site to **GitHub Pages** (first run enables Pages automatically; if not, set *Settings → Pages → Source: GitHub Actions*). Generated feeds and `sitemap.xml`/`robots.txt` are copied into the Pages artifact; `data/feed.*` is intentionally gitignored.

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `ruff`, `pytest`, and JavaScript syntax checks on pushes and pull requests.

## Adding a source

Edit `sources.yaml`:

```yaml
  - name: Example Blog
    type: rss            # youtube | rss | batch | papers
    url: https://example.com/feed.xml
    category: news       # videos | news | papers | newsletter
```

Removing a source from `sources.yaml` prunes its items and health rows from `data/items.json` on the next run. Set `enabled: false` to skip fetching while leaving its configuration in place.

For YouTube use `type: youtube` and `channel_id: <channel id>` (from the channel page URL or `feed/videos.xml`).
