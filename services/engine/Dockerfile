FROM python:3.13.9-slim-bookworm@sha256:b685a4fa58bb19d1814d78a1ec0f0208f351452724f78b20212c984d6e124a34
WORKDIR /srv/setu
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/srv/setu/src UV_PYTHON_DOWNLOADS=never
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1=2.5.0-1+deb12u5 && rm -rf /var/lib/apt/lists/*
RUN python -m pip install --no-cache-dir uv==0.13.10
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY src ./src
# Render mounts runtime secret files with group 1000.
USER 65532:1000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD ["/srv/setu/.venv/bin/python","-m","setu.worker.health"]
ENTRYPOINT ["/srv/setu/.venv/bin/python","-m","setu.worker"]
