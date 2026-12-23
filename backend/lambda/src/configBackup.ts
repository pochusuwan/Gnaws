import { PutObjectCommand } from "@aws-sdk/client-s3";
import { s3Client } from "./clients";
import { Server } from "./types";

const BACKUP_BUCKET_NAME = process.env.BACKUP_BUCKET_NAME!;
const SCHEMA_VERSION = 1;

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
