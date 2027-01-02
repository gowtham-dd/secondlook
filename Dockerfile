# The website is built first, then served by the same small server as the API
FROM node:24-slim AS website
WORKDIR /site
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --frozen --no-dev --no-group video --no-install-project
COPY backend/secondlook ./secondlook
COPY --from=website /site/dist /app/frontend/dist
# Render lets group 1000 read its secret files
RUN groupadd --gid 1000 app && useradd --no-create-home --gid 1000 app
USER app
ENV PATH="/app/backend/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
CMD ["sh", "-c", "uvicorn secondlook.api:create_app --factory --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
