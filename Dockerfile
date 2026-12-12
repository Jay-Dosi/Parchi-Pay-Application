# syntax=docker/dockerfile:1.7
FROM node:22-bookworm

ENV DEBIAN_FRONTEND=noninteractive
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV JAVA_HOME=/usr/lib/jvm/java-17
ENV GRADLE_USER_HOME=/opt/gradle-cache
ENV GRADLE_HOME=/opt/gradle/gradle-9.4.1
ENV GRADLE_OPTS="-Djava.net.preferIPv4Stack=true"
ENV PATH="${JAVA_HOME}/bin:${GRADLE_HOME}/bin:${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools:${PATH}"

# Core OS build tools + JDK 17 (needed for better-sqlite3 native build & Gradle)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    unzip \
    xz-utils \
    python3 \
    make \
    g++ \
    openjdk-17-jdk-headless \
  && ln -sfn "$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")" "${JAVA_HOME}" \
  && rm -rf /var/lib/apt/lists/*

# Android SDK Command-Line Tools + exact SDK / Build Tools / NDK / CMake versions used by Expo 58 & sherpa-onnx
RUN mkdir -p "${ANDROID_HOME}/cmdline-tools" \
  && curl -fsSL https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip -o /tmp/cmdline-tools.zip \
  && unzip -q /tmp/cmdline-tools.zip -d /tmp/cmdline-unpack \
  && mv /tmp/cmdline-unpack/cmdline-tools "${ANDROID_HOME}/cmdline-tools/latest" \
  && rm -rf /tmp/cmdline-tools.zip /tmp/cmdline-unpack \
  && yes | sdkmanager --licenses > /dev/null \
  && sdkmanager --channel=1 \
    "platform-tools" \
    "platforms;android-36" \
    "platforms;android-37.0" \
    "build-tools;36.0.0" \
    "build-tools;37.0.0" \
    "ndk;27.1.12297006" \
    "cmake;3.22.1"

# Pre-install Gradle 9.4.1 so APK builds never time out downloading the wrapper zip
RUN mkdir -p /opt/gradle \
  && curl -4 -fsSL --retry 5 https://services.gradle.org/distributions/gradle-9.4.1-bin.zip -o /tmp/gradle.zip \
  && unzip -q /tmp/gradle.zip -d /opt/gradle \
  && rm -f /tmp/gradle.zip

# Pre-configure Gradle Maven Central mirror (avoids 429 rate limits inside container & CI)
RUN mkdir -p /opt/gradle-init "${GRADLE_USER_HOME}/init.d" \
  && cat <<'EOF' > /opt/gradle-init/maven-mirror.gradle
def mirrorUrl = "https://maven-central.storage-download.googleapis.com/maven2/"
settingsEvaluated { settings ->
  settings.pluginManagement.repositories.all { repo ->
    if (repo instanceof MavenArtifactRepository && repo.url.toString().startsWith("https://repo.maven.apache.org/maven2")) {
      repo.url = uri(mirrorUrl)
    }
  }
}
allprojects {
  buildscript {
    repositories.all { repo ->
      if (repo instanceof MavenArtifactRepository && repo.url.toString().startsWith("https://repo.maven.apache.org/maven2")) {
        repo.url = uri(mirrorUrl)
      }
    }
  }
  repositories.all { repo ->
    if (repo instanceof MavenArtifactRepository && repo.url.toString().startsWith("https://repo.maven.apache.org/maven2")) {
      repo.url = uri(mirrorUrl)
    }
  }
}
EOF
RUN cp /opt/gradle-init/maven-mirror.gradle "${GRADLE_USER_HOME}/init.d/maven-mirror.gradle"

WORKDIR /app

# Install workspace dependencies + build @parchi/core (postinstall runs build:core)
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/tsconfig.json ./packages/core/
COPY packages/core/src ./packages/core/src
COPY apps/mobile/package.json ./apps/mobile/
COPY apps/server/package.json ./apps/server/

RUN npm ci --no-audit --no-fund

# Copy remaining source
COPY . .

RUN npm run build:core

EXPOSE 8081

CMD ["npm", "test"]
