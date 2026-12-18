FROM node:22-bookworm-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY frontend ./frontend
RUN npm run build

FROM python:3.13-slim-bookworm
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 SECURE_COOKIES=true
COPY pyproject.toml alembic.ini ./
COPY locallink ./locallink
COPY migrations ./migrations
COPY --from=frontend /app/locallink/static ./locallink/static
COPY scripts/start-demo.sh scripts/seed_matching_bookings.py ./scripts/
COPY docs/matching-demo.json ./docs/
RUN python -m pip install --no-cache-dir . \
    && useradd --create-home locallink
USER locallink
EXPOSE 8000
CMD ["sh", "./scripts/start-demo.sh"]
