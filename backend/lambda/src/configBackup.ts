import { APIGatewayProxyResult } from "aws-lambda";
import { GetObjectCommand, HeadObjectCommand, paginateListObjectsV2, PutObjectCommand } from "@aws-sdk/client-s3";
import { s3Client } from "./clients";
import { Server } from "./types";
import { ROLE_ADMIN, ROLE_OWNER, User } from "./users";
import { clientError, forbidden, serverError, success } from "./util";

const BACKUP_BUCKET_NAME = process.env.BACKUP_BUCKET_NAME!;
const SCHEMA_VERSION = 1;
// <serverName>/backup-2026-12-22_18-30-00.zip. Time is UTC. Created by backup_server.sh
const BACKUP_KEY_PATTERN = /^([a-zA-Z0-9_-]+)\/backup-(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})\.zip$/;

export type Backup = {
    key: string;
    serverName: string;
    createdAt: string;
};

export type ServerConfigBackup = {
    schemaVersion: number;
    savedAt: string;
    serverName: string;
    gameId: string;
    releaseVersion?: string;
    instanceType?: string;
    storage?: number;
    customSubdomain?: string;
    allowedUsers?: string;
    // Config id to value, the same format as the createServer request
    configurations: Record<string, string | number | boolean>;
};

export function buildServerConfigBackup(server: Server, savedAt: Date): ServerConfigBackup {
    if (!server.game?.id) {
        throw new Error("Missing game id");
    }
    const configurations: ServerConfigBackup["configurations"] = {};
    for (const config of server.game.configurations ?? []) {
        if (config.value !== undefined && config.value !== null) {
            configurations[config.id] = config.value;
        }
    }
    return {
        schemaVersion: SCHEMA_VERSION,
        savedAt: savedAt.toISOString(),
        serverName: server.name,
        gameId: server.game.id,
        releaseVersion: server.game.releaseVersion,
        instanceType: server.ec2?.instanceType,
        storage: server.ec2?.storage,
        customSubdomain: server.configuration?.customSubdomain,
        allowedUsers: server.configuration?.allowedUsers,
        configurations,
    };
}

/**
 * Save server config next to its save backups. A save backup is restored with the newest config saved before it.
 * The file includes game passwords. Do not log it or give game servers access to it.
 */
export async function saveServerConfig(server: Server): Promise<void> {
    const savedAt = new Date();
    const config = buildServerConfigBackup(server, savedAt);
    const fileTime = savedAt.toISOString().replace(/[:.]/g, "-");
    await s3Client.send(
        new PutObjectCommand({
            Bucket: BACKUP_BUCKET_NAME,
            Key: `${server.name}/config-${fileTime}.json`,
            Body: JSON.stringify(config, null, 2),
            ContentType: "application/json",
        }),
    );
}

export async function trySaveServerConfig(server: Server): Promise<boolean> {
    try {
        await saveServerConfig(server);
        return true;
    } catch (e: any) {
        console.error(`Failed to save config for server ${server.name}: ${e.message}`);
        return false;
    }
}

export function parseBackupKey(key: unknown): Backup | null {
    if (typeof key !== "string") return null;
    const match = BACKUP_KEY_PATTERN.exec(key);
    if (!match) return null;
    const [, serverName, date, hour, minute, second] = match;
    return { key, serverName, createdAt: `${date}T${hour}:${minute}:${second}Z` };
}

/**
 * Find the newest config saved at or before the backup.
 */
export function findConfigKeyForBackup(configKeys: string[], backup: Backup): string | undefined {
    const backupTime = toSortableTime(backup.createdAt);
    return configKeys
        .filter((key) => getConfigTime(key) <= backupTime)
        .sort((a, b) => getConfigTime(a).localeCompare(getConfigTime(b)))
        .pop();
}

function getConfigTime(configKey: string): string {
    // Remove server name, which can also have digits
    return toSortableTime(configKey.slice(configKey.indexOf("/") + 1));
}

function toSortableTime(text: string): string {
    // Keep yyyymmddhhmmss, because backup and config file names format time differently
    return text.replace(/\D/g, "").slice(0, 14);
}

async function listKeys(prefix?: string): Promise<string[]> {
    const keys: string[] = [];
    const pages = paginateListObjectsV2({ client: s3Client }, { Bucket: BACKUP_BUCKET_NAME, Prefix: prefix });
    for await (const page of pages) {
        for (const object of page.Contents ?? []) {
            if (object.Key) keys.push(object.Key);
        }
    }
    return keys;
}

export async function backupExists(backup: Backup): Promise<boolean> {
    try {
        await s3Client.send(new HeadObjectCommand({ Bucket: BACKUP_BUCKET_NAME, Key: backup.key }));
        return true;
    } catch (e: any) {
        if (e.name === "NotFound") return false;
        throw e;
    }
}

/**
 * Returns null for backups created before config saving was added.
 */
export async function getConfigForBackup(backup: Backup): Promise<ServerConfigBackup | null> {
    const configKeys = await listKeys(`${backup.serverName}/config-`);
    const configKey = findConfigKeyForBackup(configKeys, backup);
    if (!configKey) return null;
    const result = await s3Client.send(new GetObjectCommand({ Bucket: BACKUP_BUCKET_NAME, Key: configKey }));
    return JSON.parse(await result.Body!.transformToString());
}

/**
 * List backups of all servers, including deleted servers. Newest first.
 */
export async function listBackups(user: User): Promise<APIGatewayProxyResult> {
    if (user.role !== ROLE_ADMIN && user.role !== ROLE_OWNER) {
        return forbidden();
    }
    try {
        const keys = await listKeys();
        const backups = keys.map(parseBackupKey).filter((backup) => backup !== null);
        backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return success({ backups });
    } catch (e: any) {
        console.error(`Failed to list backups: ${e.message}`);
        return serverError("Failed to list backups");
    }
}

/**
 * Get server config to restore with a backup. Admin only because it includes game passwords.
 */
export async function getBackupConfig(user: User, params: any): Promise<APIGatewayProxyResult> {
    if (user.role !== ROLE_ADMIN && user.role !== ROLE_OWNER) {
        return forbidden();
    }
    const backup = parseBackupKey(params?.backupKey);
    if (!backup) {
        return clientError("Invalid backupKey");
    }
    try {
        return success({ config: await getConfigForBackup(backup) });
    } catch (e: any) {
        console.error(`Failed to get config for backup ${backup.key}: ${e.message}`);
        return serverError("Failed to get backup config");
    }
}

/**
 * Returns an error message if the backup cannot be restored to a new server of this game.
 */
export async function validateRestore(backupKey: unknown, gameId: string): Promise<string | null> {
    const backup = parseBackupKey(backupKey);
    if (!backup) return "Invalid restoreBackupKey";
    if (!(await backupExists(backup))) return "Backup not found";

    const config = await getConfigForBackup(backup);
    if (config && config.gameId !== gameId) {
        return `Backup is from a different game: ${config.gameId}`;
    }
    return null;
}
