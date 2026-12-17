# solidtime-de

Inoffizielle deutsche Oberfläche für [solidtime](https://github.com/solidtime-io/solidtime), gebaut als Patch-Layer auf dem offiziellen Image. Kein Fork: Updates bedeuten nur Version hochsetzen und neu bauen.

## Was passiert beim Bauen

1. **Frontend:** `patch/patch.js` ersetzt in den fertig gebauten JS-Dateien (`public/build/assets`) englische Texte durch die aus `patch/de.json`. Ersetzt werden nur String-Literale, die
   - laut Source-Map aus solidtimes eigenem Code stammen (`resources/js`, keine Bibliotheken),
   - genau einem Eintrag in `de.json` entsprechen (Leerzeichen am Rand egal) und
   - nicht in einer „gefährlichen“ Position stehen (Vergleich `===`, Objekt-Schlüssel, `case`, Import, …).
2. **Backend:** `lang/de/*` und `lang/de.json` werden ins Image kopiert, `config/app.php` wird auf `locale => de` gestellt. Die PHP-Dateien legen sich per `array_replace_recursive` über `lang/en`, neue Upstream-Schlüssel fallen also auf Englisch zurück. Validierungsmeldungen und Framework-Texte stammen von [Laravel-Lang](https://github.com/Laravel-Lang/lang) (MIT).
3. Der Build bricht ab, wenn eine Sprachdatei kaputt ist.

## Image

GitHub Actions baut bei jedem Push auf `main` das Image und veröffentlicht es als
`ghcr.io/dre365/solidtime-de:<solidtime-version>` und `:latest`.

## Deployment (Coolify)

Coolify-Service aus `docker-compose.yml` (verwendet das fertige Image aus ghcr.io, nichts wird auf dem Server gebaut).
Umgebungsvariablen: `APP_KEY`, `PASSPORT_PRIVATE_KEY`, `PASSPORT_PUBLIC_KEY` (mehrzeilig), optional `SUPER_ADMINS`, `MAIL_*`, `SOLIDTIME_IMAGE_TAG`.

## Update auf eine neue solidtime-Version

1. `ARG SOLIDTIME_VERSION` im `Dockerfile` hochsetzen und pushen. Die Action baut `ghcr.io/dre365/solidtime-de:<version>`; im Build-Log zeigt `patch.js`, wie viele Texte ersetzt wurden und wie viele Einträge nicht mehr vorkommen.
2. In Coolify `SOLIDTIME_IMAGE_TAG` auf die neue Version setzen (oder den Default in `docker-compose.yml` anpassen) und den Service neu starten. Migrationen laufen automatisch.
3. Neue, noch englische Texte finden (lokal, mit Node 22):

   ```sh
   cd patch && npm ci
   # Build-Dateien aus dem neuen Image holen, z. B.:
   docker create --name st solidtime/solidtime:<version> && docker cp st:/var/www/html/public/build/assets ./assets && docker rm st
   node patch.js extract ./assets candidates.json
   ```

   `candidates.json` mit `de.json` vergleichen und fehlende Texte ergänzen. Einträge mit `unsafe` bleiben bewusst englisch.

## Grenzen

- Satzteile, die im Code mit Variablen zusammengesetzt werden („Are you sure you want to delete“ + Name + „?“), sind nur so gut übersetzbar, wie die Bruchstücke es zulassen.
- PDF-Berichte, das Admin-Panel (Filament) und einige Framework-Mails sind nur teilweise übersetzt.
- Datums- und Zahlenformate kommen aus den Organisationseinstellungen in solidtime.
