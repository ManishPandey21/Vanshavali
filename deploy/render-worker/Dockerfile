# syntax=docker/dockerfile:1.7
# Render worker for animated exports (ADR-0017): the backend's Python worker plus Node, the
# pre-built film page, Chrome Headless Shell (the build Puppeteer pins), FFmpeg and fonts.
# Build from the repository root:
#   docker build -f deploy/render-worker/Dockerfile -t vanshavali-render-worker .
FROM node:22-bookworm-slim AS renderer
WORKDIR /opt/renderer
# The app's own chart code (ADR-0051 §1): the bundle fails to build if a file is missing here, and
# renderer/scripts/shared.test.mjs fails if this list and the imports differ.
COPY frontend/src/lib/cardText.ts frontend/src/lib/familyEngine.ts frontend/src/lib/familyLines.ts frontend/src/lib/familyRoutes.ts frontend/src/lib/treeLayout.ts /opt/frontend/src/lib/
COPY frontend/src/components/tree/ConnectorLines.tsx /opt/frontend/src/components/tree/
COPY renderer/package.json renderer/package-lock.json ./
ENV PUPPETEER_CACHE_DIR=/opt/chrome PUPPETEER_CHROME_SKIP_DOWNLOAD=true
RUN apt-get update && apt-get install -y --no-install-recommends unzip ca-certificates && rm -rf /var/lib/apt/lists/* \
 && npm ci && npx puppeteer browsers install chrome-headless-shell \
 && ln -s "$(ls -d /opt/chrome/chrome-headless-shell/*/*/chrome-headless-shell)" /opt/chrome/shell
COPY renderer/ ./
RUN npm run build && npm prune --omit=dev

FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
# Chromium runtime libraries for the headless shell, and fonts for Indic scripts
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpq5 ca-certificates \
    libnss3 libdbus-1-3 libatk1.0-0 libgbm1 libasound2 libxrandr2 libxkbcommon0 libxfixes3 \
    libxcomposite1 libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2 \
    ffmpeg fonts-noto-core fonts-noto-extra \
 && rm -rf /var/lib/apt/lists/*
COPY --from=renderer /usr/local/bin/node /usr/local/bin/node
COPY --from=renderer /opt/renderer /opt/renderer
COPY --from=renderer /opt/chrome /opt/chrome
COPY --from=ghcr.io/astral-sh/uv:0.8 /uv /usr/local/bin/uv
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/app ./app
RUN useradd --system --uid 10001 --home /app vanshavali \
 && mkdir -p /app/var /home/vanshavali && chown -R vanshavali /app/var /home/vanshavali
USER vanshavali
ENV PATH="/app/.venv/bin:$PATH" VSH_RENDERER_DIR=/opt/renderer VSH_RENDER_BACKEND=hyperframes \
    PRODUCER_HEADLESS_SHELL_PATH=/opt/chrome/shell RENDER_WORKERS=2
CMD ["python", "-m", "app.cli.worker", "--queue", "render"]
