.PHONY: dev test lint pack
dev:
	./boot.sh
test:
	cd server && python -m pytest -q
	cd client && npm test --silent
lint:
	cd server && ruff check . && mypy .
	cd client && npm run typecheck
pack:
	python tools/build_pack.py
