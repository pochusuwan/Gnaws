#!/bin/bash
set -eu

GNAWS_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# Read configurable values
# BACKUP_DIR_TARGET relative to server root folder. Backup fails if missing
# BACKUP_OPTIONAL_TARGETS space separated paths relative to server root folder. Skipped if missing
# GAME_SERVER_DIR
. "$GNAWS_ROOT/gnaws-script.conf"

GAME_SERVER_DIR=/opt/$SERVER_FOLDER_NAME
cd "$GAME_SERVER_DIR"

BUCKET_PATH="$1"

: "${BUCKET_PATH:?BUCKET_PATH is required}"

BACKUP_NAME="backup-$(date +%Y-%m-%d_%H-%M-%S)"
BACKUP_FILE="gnaws-$BACKUP_NAME.zip"

# zip only warns about a missing path if other paths exist, so check explicitly
if [[ ! -e "$BACKUP_DIR_TARGET" ]]; then
    echo "Backup failed. Save not found: $GAME_SERVER_DIR/$BACKUP_DIR_TARGET" >&2
    exit 1
fi

BACKUP_TARGETS=("$BACKUP_DIR_TARGET")
for TARGET in ${BACKUP_OPTIONAL_TARGETS:-}; do
    if [[ -e "$TARGET" ]]; then
        BACKUP_TARGETS+=("$TARGET")
    else
        echo "Skipped missing optional path: $TARGET"
    fi
done

# Remove local zip even if zip or upload fails, so failed backups do not fill the disk
trap 'rm -f "$BACKUP_FILE"' EXIT

zip -q -r "$BACKUP_FILE" "${BACKUP_TARGETS[@]}"
aws s3 cp "$BACKUP_FILE" "s3://$BUCKET_PATH/$BACKUP_NAME.zip" --quiet

# output end with "Success\n" exactly to signal success
echo "Backed up $BACKUP_NAME to S3. Success"
