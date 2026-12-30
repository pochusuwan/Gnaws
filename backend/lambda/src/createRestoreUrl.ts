import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3Client } from "./clients";

const BACKUP_BUCKET_NAME = process.env.BACKUP_BUCKET_NAME!;
const URL_EXPIRES_IN_SECONDS = 600;

export const CREATE_RESTORE_URL_EVENT = "GnawsCreateRestoreUrl";

/**
 * Called by the setup workflow. Game servers cannot read the backup bucket, so give them a temporary link to one backup.
 * Anyone with the url can download the backup until it expires. Do not log it.
 */
export async function createRestoreUrl(restoreBackupKey: string): Promise<{ url: string }> {
    const command = new GetObjectCommand({ Bucket: BACKUP_BUCKET_NAME, Key: restoreBackupKey });
    const url = await getSignedUrl(s3Client, command, { expiresIn: URL_EXPIRES_IN_SECONDS });
    return { url };
}
