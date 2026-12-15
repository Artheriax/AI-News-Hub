import io
import json
import xml.etree.ElementTree as ET
import zipfile
from datetime import UTC, datetime, timedelta

import pytest

import fetch

TABLE_HTML = """
<table>
  <thead>
    <tr><th>#</th><th>Model</th><th>Elo</th><th>Released</th><th>API Pricing</th></tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td><img alt="Acme logo" src="/logo.png">Model A</td>
      <td>1,234</td>
      <td>Sep 2026</td>
      <td>$1.50 /min</td>
    </tr>
    <tr>
      <td>2</td>
      <td><img alt="Beta logo" src="/logo2.png">Model B</td>
      <td>1200</td>
      <td>Aug 2026</td>
      <td>No API available</td>
    </tr>
  </tbody>
</table>
"""


def test_parse_lb_table_extracts_entries():
    entries = fetch.parse_lb_table(TABLE_HTML, top_n=10)

    assert [entry["rank"] for entry in entries] == [1, 2]
    assert entries[0] == {
        "rank": 1,
        "name": "Model A",
        "creator": "Acme",
        "score": 1234.0,
        "meta": "Sep 2026 · $1.50 /min",
    }
    assert entries[1]["score"] == 1200.0


def test_parse_lb_table_requires_a_table():
    with pytest.raises(ValueError):
        fetch.parse_lb_table("<main>no table</main>", top_n=10)


def test_arena_entries_reads_overall_ranking_and_open_flag():
    payload = json.dumps(
        [
            [
                None,
                [
                    {
                        "formatted": {"elo": "1,500", "released": "Oct 2026"},
                        "values": {
                            "name": "Closed Model",
                            "openWeightsUrl": None,
                            "pricePerMinute": 0.5,
                            "creator": {"name": "Acme"},
                        },
                    },
                    {
                        "formatted": {"elo": "1400", "released": "Sep 2026"},
                        "values": {
                            "name": "Open Model",
                            "openWeightsUrl": "https://example.com/weights",
                            "priceDisplayOverride": "no_api",
                            "creator": {"name": "Beta"},
                        },
                    },
                ],
            ]
        ]
    )

    entries = fetch._arena_entries(payload)

    assert [entry["name"] for entry in entries] == ["Closed Model", "Open Model"]
    assert entries[0]["score"] == 1500.0
    assert entries[0]["meta"] == "Oct 2026 · $0.50 /min"
    assert entries[1]["meta"] == "Sep 2026 · No API available"

    open_entries = fetch._arena_entries(payload, open_only=True)
    assert [entry["name"] for entry in open_entries] == ["Open Model"]


def test_model_open_flags_reads_rsc_payload():
    page = 'shortName\\":\\"Model A\\" something isOpenWeights\\":true'

    assert fetch._model_open_flags(page) == {"Model A": True}


@pytest.mark.parametrize(
    ("value", "tokens"),
    [(128_000, "128k"), (1_000_000, "1M"), (0, ""), (None, "")],
)
def test_format_context(value, tokens):
    assert fetch._format_context(value) == tokens


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("https://example.com/a?b=1", "https://example.com/a?b=1"),
        ("javascript:alert(1)", None),
        ("data:text/html,hi", None),
        ("//example.com/x", None),
        ("", None),
        (None, None),
    ],
)
def test_safe_http_url(value, expected):
    assert fetch.safe_http_url(value) == expected


def test_clip_text_stops_at_word_boundary():
    assert fetch.clip_text("hello world again", 12) == "hello world…"
    assert fetch.clip_text("short", 20) == "short"


def test_entry_image_prefers_media_content():
    entry = {
        "media_content": [
            {"url": "https://example.com/pic.webp", "medium": "image"},
        ],
        "summary": '<p><img src="https://example.com/ignored.jpg"></p>',
    }

    assert fetch._entry_image(entry, "https://example.com/feed") == (
        "https://example.com/pic.webp"
    )


def test_entry_image_falls_back_to_inline_image():
    entry = {
        "summary": '<p><img src="/images/inline.jpg"></p>',
    }

    assert fetch._entry_image(entry, "https://example.com/blog/") == (
        "https://example.com/images/inline.jpg"
    )


def test_clean_summary_strips_syndication_boilerplate():
    text = (
        "Claude Enterprise customers can now let an automatic router choose which "
        "model handles each chat. The article Claude Enterprise gets an automatic "
        "model router appeared first on The Decoder ."
    )
    assert fetch.clean_summary(text) == (
        "Claude Enterprise customers can now let an automatic router choose which "
        "model handles each chat."
    )

    newsletter = (
        "This story originally appeared in The Algorithm, our weekly newsletter on "
        "AI. To get stories like this in your inbox first, sign up here. "
        "Cryptography hides sensitive data."
    )
    assert fetch.clean_summary(newsletter) == "Cryptography hides sensitive data."

    assert fetch.clean_summary("Body text. Continue reading...") == "Body text."
    assert fetch.clean_summary("Body text. Read more »") == "Body text."


def test_entry_summary_prefers_real_content_over_short_caption():
    entry = {
        "summary": "a video showing the flow launch film",
        "content": [
            {
                "value": (
                    "<img src='https://example.com/hero.webp'>Google Flow agent "
                    "enters experimental preview for AI Ultra, helping turn briefs "
                    "into finished multi-shot videos in one workspace."
                )
            }
        ],
    }
    summary = fetch.entry_summary(entry, 300)
    assert summary.startswith("Google Flow agent enters experimental preview")
    assert "a video showing" not in summary


def test_entry_summary_falls_back_to_summary_when_content_is_shorter():
    entry = {
        "summary": "<p>A sufficiently detailed teaser paragraph with the key facts.</p>",
        "content": [{"value": "Short"}],
    }
    assert fetch.entry_summary(entry, 300) == (
        "A sufficiently detailed teaser paragraph with the key facts."
    )


def test_make_item_drops_unsafe_urls_and_keeps_missing_date():
    item = fetch.make_item(
        item_id="rss:test",
        title="A &amp; B",
        url="javascript:alert(1)",
        source="Source",
        category="news",
        published=None,
        summary="summary",
        thumbnail="data:image/png;base64,abc",
    )

    assert item["title"] == "A & B"
    assert item["url"] == ""
    assert item["thumbnail"] is None
    assert item["published"] is None


def test_stabilize_items_preserves_dates_and_clamps_future():
    previous = [{"id": "old", "published": "2020-01-01T00:00:00+00:00"}]
    future = (datetime.now(UTC) + timedelta(days=5)).isoformat()
    items = [
        {"id": "old", "published": None},
        {"id": "new", "published": None},
        {"id": "future", "published": future},
    ]
    before = datetime.now(UTC)

    fetch.stabilize_items(items, previous)
    after = datetime.now(UTC)

    assert items[0]["published"] == "2020-01-01T00:00:00+00:00"
    assert before <= datetime.fromisoformat(items[1]["published"]) <= after
    assert datetime.fromisoformat(items[2]["published"]) <= after


def test_make_health_row_tracks_failure_streak():
    previous = {"failed_streak": 2, "last_ok_at": "2026-11-01T00:00:00+00:00"}

    failed = fetch.make_health_row(
        "Source",
        ok=False,
        count=4,
        error="boom",
        previous=previous,
    )
    recovered = fetch.make_health_row(
        "Source",
        ok=True,
        count=8,
        error=None,
        previous=failed,
    )

    assert failed["failed_streak"] == 3
    assert failed["last_ok_at"] == "2026-11-01T00:00:00+00:00"
    assert recovered["failed_streak"] == 0
    assert recovered["last_ok_at"] == recovered["checked_at"]


def _epoch_fixture() -> fetch.EpochData:
    files = {
        "model_metadata.csv": (
            b"model_version,model_group,date,display_name,organization,country,"
            b"accessibility,training_compute_flop\n"
            b"model-a_low,Model A,2026-01-01,Model A (low),Acme,US,API access,\n"
            b"model-a_max,Model A,2026-01-01,Model A (max),Acme,US,API access,\n"
            b"model-b,Model B,2026-02-01,Model B,Beta,US,"
            b"Open weights (unrestricted),\n"
            b"model-c,Model C,2026-03-01,Model C,Gamma,US,API access,\n"
        ),
        "benchmark_metadata.csv": (
            b"benchmark,in_eci,source_file,score_column,scale,random_baseline,"
            b"score_ceiling,release_date,superseded_by\n"
            b"Test Bench,True,test_bench.csv,Score,1.0,0.0,1.0,,\n"
            b"Override Bench,False,,,1.0,0.0,1.0,,\n"
        ),
        "test_bench.csv": (
            b"Model version,Score,Release date,Organization,Accuracy SE,"
            b"Reasoning effort,Name\n"
            b"model-a_low,0.70,2026-01-01,Acme,0.02,low,Model A low\n"
            b"model-a_max,0.80,2026-01-01,Acme,0.01,high,Model A max\n"
            b"model-b,0.60,2026-02-01,Beta,0.03,unknown,Model B\n"
            b"model-c,0.40,2026-03-01,Gamma,,,Model C\n"
            b",0.99,,,,,\n"
        ),
        "override.csv": (
            b"Model version,Score,Release date,Organization,Name\n"
            b"model-c,0.512,2026-03-01,Gamma,Model C\n"
        ),
        "epoch_capabilities_index/eci_scores.csv": (
            b"Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,"
            b"Country (of organization),Model accessibility,Accessibility group,"
            b"model_versions\n"
            b"Model A,Model A,170.22,168.1,172.4,2026-01-01,Acme,US,"
            b"API access,Closed weights,\n"
            b"Model B,Model B,160.83,158.7,162.9,2026-02-01,Beta,US,"
            b"Open weights (unrestricted),Open weights,\n"
            b"Model C,Model C,155.0,150.0,160.0,2026-03-01,Gamma,US,"
            b"API access,Closed weights,\n"
        ),
    }
    return fetch.EpochData(files)


def test_parse_epoch_benchmark_collapses_variants_and_filters_open():
    data = _epoch_fixture()

    entries = fetch.parse_epoch_benchmark(data, {"benchmark": "Test Bench"}, 10)

    assert [entry["name"] for entry in entries] == ["Model A", "Model B", "Model C"]
    assert entries[0]["rank"] == 1
    assert entries[0]["score"] == 80.0
    assert entries[0]["creator"] == "Acme"
    assert entries[0]["meta"] == "2026-01-01 · high · ±1.0"
    assert entries[0]["open"] is False
    assert entries[1]["score"] == 60.0
    assert entries[1]["meta"] == "2026-02-01 · ±3.0"
    assert entries[1]["open"] is True
    assert entries[2]["meta"] == "2026-03-01"

    open_entries = fetch.parse_epoch_benchmark(
        data, {"benchmark": "Test Bench", "open_only": True}, 10
    )
    assert [entry["name"] for entry in open_entries] == ["Model B"]
    assert open_entries[0]["rank"] == 1


def test_parse_epoch_benchmark_uses_definition_overrides():
    data = _epoch_fixture()

    entries = fetch.parse_epoch_benchmark(
        data,
        {
            "benchmark": "Override Bench",
            "source_file": "override.csv",
            "score_column": "Score",
        },
        10,
    )

    assert entries[0]["name"] == "Model C"
    assert entries[0]["score"] == 51.2


def test_parse_epoch_eci_orders_and_filters_open():
    data = _epoch_fixture()

    entries = fetch.parse_epoch_eci(data, 10)

    assert [entry["name"] for entry in entries] == ["Model A", "Model B", "Model C"]
    assert entries[0]["score"] == 170.2
    assert entries[0]["meta"] == "2026-01-01 · 95% CI 168.1–172.4"
    assert entries[1]["open"] is True
    assert entries[2]["open"] is False

    open_entries = fetch.parse_epoch_eci(data, 10, open_only=True)
    assert [entry["name"] for entry in open_entries] == ["Model B"]


def test_unzip_epoch_data_reads_nested_csv():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(
            "epoch_capabilities_index/eci_scores.csv",
            "Model,Display name,eci\nm1,Model One,150.0\n",
        )
        archive.writestr("model_metadata.csv", "model_version,model_group\nm1,Model One\n")

    data = fetch.unzip_epoch_data(buffer.getvalue())

    assert data.read_csv("epoch_capabilities_index/eci_scores.csv")[0]["eci"] == "150.0"


def test_fetch_leaderboards_parses_epoch_without_network(monkeypatch):
    data = _epoch_fixture()
    monkeypatch.setattr(fetch, "fetch_epoch_data", lambda: data)
    definitions = [
        {
            "id": "epoch-test",
            "label": "Test Bench",
            "group": "Benchmarks",
            "url": "https://epoch.ai/benchmarks/test",
            "parse": "epoch-benchmark",
            "benchmark": "Test Bench",
            "score_label": "Score (%)",
        },
        {
            "id": "epoch-eci",
            "label": "Epoch Capabilities Index",
            "group": "Benchmarks",
            "url": "https://epoch.ai/eci",
            "parse": "epoch-eci",
        },
    ]
    previous = [
        {
            "id": "epoch-test",
            "entries": [
                {"rank": 2, "name": "Model A"},
                {"rank": 1, "name": "Model B"},
            ],
        }
    ]

    results, ok, failed = fetch.fetch_leaderboards(
        definitions, delay=0, top_n=10, previous=previous
    )

    assert (ok, failed) == (2, 0)
    by_id = {record["id"]: record for record in results}
    assert by_id["epoch-test"]["score_label"] == "Score (%)"
    assert by_id["epoch-test"]["entries"][0]["rank_delta"] == 1
    assert by_id["epoch-eci"]["score_label"] == "Capabilities Index"
    assert by_id["epoch-eci"]["entries"][0]["name"] == "Model A"


def test_apply_board_picks_filters_open_models_and_formats_percent():
    tasks = {
        "tasks": [
            {
                "id": "coding",
                "board_closed": "bench",
                "board_open": "bench-open",
            }
        ]
    }
    boards = [
        {
            "id": "bench",
            "score_label": "Resolved (%)",
            "entries": [
                {
                    "name": "Open Leader",
                    "creator": "OpenCo",
                    "score": 90.0,
                    "meta": "2026-01-01 · max",
                    "open": True,
                },
                {
                    "name": "Closed Model",
                    "creator": "Acme",
                    "score": 85.5,
                    "meta": "2026-02-01",
                    "open": False,
                },
                {
                    "name": "Closed Two",
                    "creator": "Beta",
                    "score": 84.0,
                    "meta": "2026-03-01",
                    "open": False,
                },
            ],
        },
        {
            "id": "bench-open",
            "score_label": "Resolved (%)",
            "entries": [
                {
                    "name": "Open Leader",
                    "creator": "OpenCo",
                    "score": 90.0,
                    "meta": "2026-01-01",
                    "open": True,
                }
            ],
        },
    ]

    fetch.apply_board_picks(tasks, boards)

    task = tasks["tasks"][0]
    assert task["closed_winner"] == {
        "model": "Closed Model",
        "developer": "Acme",
        "score": "85.5%",
        "released": "2026-02-01",
    }
    assert task["open_winner"] == {
        "model": "Open Leader",
        "developer": "OpenCo",
        "score": "90%",
        "released": "2026-01-01",
    }
    assert task["runner_up"] == {"model": "Closed Two", "score": "84%"}


def test_apply_board_picks_refreshes_media_winners():
    tasks = {
        "tasks": [
            {
                "id": "image",
                "board_closed": "text-to-image",
                "board_open": "text-to-image-open",
            }
        ]
    }
    boards = [
        {
            "id": "text-to-image",
            "entries": [
                {
                    "name": "Model A",
                    "creator": "Acme",
                    "score": 1261.0,
                    "meta": "Nov 2026 · $2.00 /min",
                },
                {"name": "Model B", "creator": "Beta", "score": 1229, "meta": ""},
            ],
        },
        {
            "id": "text-to-image-open",
            "entries": [
                {"name": "Open A", "creator": "Gamma", "score": 1066, "meta": ""}
            ],
        },
    ]

    fetch.apply_board_picks(tasks, boards)

    task = tasks["tasks"][0]
    assert task["closed_winner"] == {
        "model": "Model A",
        "developer": "Acme",
        "score": "1261",
        "released": "Nov 2026",
    }
    assert task["open_winner"]["model"] == "Open A"
    assert task["runner_up"] == {"model": "Model B", "score": "1229"}


def test_write_feeds_writes_valid_rss_and_json(tmp_path, monkeypatch):
    xml_path = tmp_path / "feed.xml"
    json_path = tmp_path / "feed.json"
    monkeypatch.setattr(fetch, "FEED_XML_PATH", xml_path)
    monkeypatch.setattr(fetch, "FEED_JSON_PATH", json_path)
    output = {
        "generated_at": "2026-11-15T00:00:00+00:00",
        "items": [
            {
                "id": "rss:one",
                "title": "A & B",
                "url": "https://example.com/a?x=1&y=2",
                "source": "Source",
                "category": "news",
                "published": "2026-11-14T00:00:00+00:00",
                "summary": "Summary & more",
                "thumbnail": "https://example.com/a.jpg",
            },
            {
                "id": "bad",
                "title": "Bad",
                "url": "javascript:alert(1)",
                "published": "2026-11-14T00:00:00+00:00",
            },
        ],
    }

    fetch.write_feeds(output)

    root = ET.parse(xml_path).getroot()
    channel = root.find("channel")
    assert channel is not None
    assert channel.findtext("title") == "AI News Hub"
    rss_items = channel.findall("item")
    assert len(rss_items) == 1
    assert rss_items[0].findtext("title") == "A & B"
    assert rss_items[0].findtext("link") == "https://example.com/a?x=1&y=2"

    payload = json.loads(json_path.read_text(encoding="utf-8"))
    assert payload["version"].startswith("https://jsonfeed.org/version/1.1")
    assert len(payload["items"]) == 1
    assert payload["items"][0]["id"] == "rss:one"
    assert payload["items"][0]["image"] == "https://example.com/a.jpg"
    assert payload["items"][0]["tags"] == ["Source", "news"]
