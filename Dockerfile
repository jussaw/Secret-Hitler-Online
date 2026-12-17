# syntax=docker/dockerfile:1

# Frontend and jar are platform-independent, so both build on the build machine.
FROM --platform=$BUILDPLATFORM node:24 AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM eclipse-temurin:17-jdk AS backend
WORKDIR /app/backend
COPY backend/gradlew backend/build.gradle backend/settings.gradle ./
COPY backend/gradle ./gradle
# The one step that downloads dependencies, cached until the Gradle files or the base image
# change: the jar step below builds offline. Maven Central sometimes refuses requests with 429 Too
# Many Requests for minutes at a time. Gradle tries a request again when it fails to connect, times
# out or is answered 408, 429 or 5xx, 3 tries 1 s and 2 s apart by default: its internal
# max.tentatives gives it 10, the waits doubling from 1 s to 256 s (about 8.5 minutes in all).
RUN ./gradlew --no-daemon -Dorg.gradle.internal.repository.max.tentatives=10 downloadDependencies
COPY backend/src ./src
COPY --from=frontend /app/frontend/dist /app/frontend/dist
RUN ./gradlew --no-daemon --offline jar && mkdir -p /out/data

FROM eclipse-temurin:17-jre
# sqlite3 is for devops/backup-db.sh, which takes its snapshot inside the running container.
RUN apt-get update && apt-get install -y --no-install-recommends sqlite3 && rm -rf /var/lib/apt/lists/*
ENV PORT=8080 DATABASE_PATH=/data/backup.db
COPY --from=backend --chown=1000:1000 /out/data /data
COPY --from=backend /app/backend/build/libs/secret-hitler-online.jar /app/secret-hitler-online.jar
VOLUME /data
EXPOSE 8080
# uid 1000 is the usual owner of a host data directory, so a bind-mounted /data stays writable.
USER 1000:1000
CMD ["java", "-jar", "/app/secret-hitler-online.jar"]
