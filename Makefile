.PHONY: dev test lint pack
dev:
	cd server && uvicorn main:app --reload & cd client && npm run dev
test:
	cd server && python -m pytest -q
	cd client && npm test --silent
lint:
	cd server && ruff check . && mypy .
	cd client && npm run typecheck && npm run lint
pack:
	python tools/build_pack.py
