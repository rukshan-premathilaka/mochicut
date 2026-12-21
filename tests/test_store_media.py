from mochicut import media, store


def test_project_store_roundtrip(data_env):
    p = store.create_project("Round trip")
    assert store.project_file(p.id).is_file()
    loaded = store.load_project(p.id)
    assert loaded.name == "Round trip" and loaded.id == p.id
    p.name = "Changed"
    store.save_project(p)
    assert store.load_project(p.id).name == "Changed"
    rows = store.list_projects()
    assert any(r["id"] == p.id for r in rows)
    store.delete_project(p.id)
    assert all(r["id"] != p.id for r in store.list_projects())


def test_import_video_and_probe(data_env, make_video):
    p = store.create_project("Import")
    src = make_video("import_test.mp4", seconds=1.5, width=320, height=240, fps=15)
    asset = media.import_file(p, src)
    assert asset.kind == "video"
    assert asset.duration > 1.2
    assert asset.width == 320 and asset.height == 240
    assert asset.fps == 15
    assert asset.has_audio is True
    assert media.abs_path(asset).is_file()
    assert asset.bytes > 0
    # it was copied into the data folder, not linked
    assert str(src.resolve()) != str(media.abs_path(asset).resolve())
    rows = store.list_projects()
    assert any(r["id"] == p.id for r in rows)


def test_import_subtitle_file(data_env, tmp_path):
    p = store.create_project("Subs")
    s = tmp_path / "hello.srt"
    s.write_text("1\n00:00:00,000 --> 00:00:01,000\nHello\n", encoding="utf-8")
    asset = media.import_file(p, s)
    assert asset.kind == "subtitle"


def test_remove_media(data_env, make_video):
    p = store.create_project("Remove")
    asset = media.import_file(p, make_video("rm_test.mp4", seconds=1.0))
    media.remove_media(p, asset.id)
    assert p.media == []
    assert not media.abs_path(asset).exists()
