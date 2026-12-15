# packs

Python pipeline that builds Wonderlust city packs from OpenStreetMap (see PRD §4.1).
M0 only sets up the project; the Prague builder arrives in M1.

```sh
uv sync                 # install
uv run pytest           # test
uv run ruff check .     # lint
uv run ruff format .    # format
```

Built packs go to `packs/build/` (gitignored).
