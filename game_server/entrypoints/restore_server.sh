#!/bin/bash
set -eu

# Restore a backup on a newly installed server. Run after install and before first start.
# The first input is a presigned S3 URL of a backup zip created by backup_server.sh
BACKUP_URL="${1:?BACKUP_URL is required}"

GNAWS_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER_USER="gnaws-user"

# Read SERVER_FOLDER_NAME, BACKUP_DIR_TARGET and BACKUP_OPTIONAL_TARGETS
. "$GNAWS_ROOT/gnaws-script.conf"

cd "/opt/$SERVER_FOLDER_NAME"

if [[ -e "$BACKUP_DIR_TARGET" ]]; then
    echo "Restore failed. Save already exists: $PWD/$BACKUP_DIR_TARGET" >&2
    exit 1
fi

BACKUP_FILE="gnaws-restore.zip"
trap 'rm -f "$BACKUP_FILE"' EXIT

# Run as gnaws-user so the game owns the restored files
sudo -u "$SERVER_USER" curl -fsS --retry 3 -o "$BACKUP_FILE" "$BACKUP_URL"

# Catches most backups from a different game, but not Minecraft and Paper which both use "world"
BACKUP_CONTENTS="$(unzip -Z1 "$BACKUP_FILE")"
if ! grep -qE "^$BACKUP_DIR_TARGET(/|$)" <<< "$BACKUP_CONTENTS"; then
    echo "Restore failed. Backup does not contain $BACKUP_DIR_TARGET" >&2
    exit 1
fi

# Some games link to a save folder that does not exist until first start.
# Create it so unzip can write through the link.
for TARGET in "$BACKUP_DIR_TARGET" ${BACKUP_OPTIONAL_TARGETS:-}; do
    if [[ -L "$TARGET" ]]; then
        sudo -u "$SERVER_USER" mkdir -p "$(readlink "$TARGET")"
    fi
done

sudo -u "$SERVER_USER" unzip -oq "$BACKUP_FILE"

echo "Restored backup. Success"
