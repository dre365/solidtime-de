# solidtime with German UI (unofficial). See README.md.
ARG SOLIDTIME_VERSION=0.24.0

FROM solidtime/solidtime:${SOLIDTIME_VERSION} AS upstream

# --- Patch the built frontend (string literals in public/build/assets) ---
FROM node:22-alpine AS patch
WORKDIR /patch
COPY patch/package.json patch/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY patch/patch.js patch/de.json ./
COPY --from=upstream /var/www/html/public/build /build
RUN node patch.js apply /build/assets de.json

# --- Final image ---
FROM upstream
USER root
COPY --from=patch /build/assets /var/www/html/public/build/assets
COPY lang/ /var/www/html/lang/
RUN sed -i "s/'locale' => 'en'/'locale' => 'de'/" config/app.php \
 && grep -q "'locale' => 'de'" config/app.php \
 && for f in lang/de/*.php; do php -l "$f" >/dev/null || exit 1; done \
 && php -r 'require "vendor/autoload.php"; foreach (glob("lang/de/*.php") as $f) { if (!is_array(require $f)) { fwrite(STDERR, "bad $f\n"); exit(1); } } json_decode(file_get_contents("lang/de.json"), flags: JSON_THROW_ON_ERROR); echo "lang ok\n";'
USER laravel
