FROM python:3.13.9-slim-bookworm@sha256:b685a4fa58bb19d1814d78a1ec0f0208f351452724f78b20212c984d6e124a34
WORKDIR /srv/setu
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/srv/setu/src UV_PYTHON_DOWNLOADS=never
RUN python -m pip install --no-cache-dir uv==0.13.10
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY src ./src
USER 65532:65532
ENTRYPOINT ["/srv/setu/.venv/bin/python","-m","setu.worker"]
