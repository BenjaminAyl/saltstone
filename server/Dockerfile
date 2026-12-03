# Build from the repository root:  docker build -f server/Dockerfile -t saltstone-server .
#
# The image bundles the Fireplace engine together with real card data fetched at build
# time (tools/setup_engine.py). That data is third-party material: keep the image
# private and never push it to a public registry.
FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends git \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# dependencies first so code edits do not invalidate this layer
COPY server/requirements.txt server/requirements.txt
RUN pip install -r server/requirements.txt

# engine + card data (clones into /app/data/fireplace, installs it editable)
COPY tools/setup_engine.py tools/setup_engine.py
RUN python tools/setup_engine.py

COPY server server

RUN useradd --system --no-create-home saltstone
USER saltstone
WORKDIR /app/server

EXPOSE 8000
ENV SALTSTONE_FORFEIT_SECONDS=300

HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status == 200 else 1)"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
