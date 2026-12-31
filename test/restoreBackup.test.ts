import { s3Client } from "../backend/lambda/src/clients";
import {
    findConfigKeyForBackup,
    getBackupConfig,
    listBackups,
    listBackupServers,
    parseBackupKey,
    validateRestore,
} from "../backend/lambda/src/configBackup";
import { User } from "../backend/lambda/src/users";

const ADMIN = { username: "alice", role: "admin" } as User;
const REGULAR_USER = { username: "bob", role: "user" } as User;
const BACKUP_KEY = "Pal1/backup-2026-12-22_18-30-00.zip";
const CONFIG_KEY = "Pal1/config-2026-12-22T18-29-50-123Z.json";

// Fake bucket. Object key to content
function mockBucket(objects: Record<string, string>) {
    return jest.spyOn(s3Client, "send").mockImplementation(async (command: any) => {
        const { Key, Prefix, Delimiter } = command.input;
        const type = command.constructor.name;
        if (type === "ListObjectsV2Command") {
            const prefix = Prefix ?? "";
            const keys = Object.keys(objects).filter((key) => key.startsWith(prefix));
            if (!Delimiter) return { Contents: keys.map((key) => ({ Key: key })) };
            // Like S3, group keys with a delimiter after the prefix
            const isInFolder = (key: string) => key.slice(prefix.length).includes(Delimiter);
            const folders = keys.filter(isInFolder).map((key) => key.slice(0, key.indexOf(Delimiter, prefix.length) + 1));
            return {
                Contents: keys.filter((key) => !isInFolder(key)).map((key) => ({ Key: key })),
                CommonPrefixes: [...new Set(folders)].map((folder) => ({ Prefix: folder })),
            };
        }
        if (objects[Key] === undefined) {
            throw Object.assign(new Error("not found"), { name: "NotFound" });
        }
        return { Body: { transformToString: async () => objects[Key] } };
    });
}

afterEach(() => jest.restoreAllMocks());

test("parses backup key", () => {
    expect(parseBackupKey(BACKUP_KEY)).toEqual({
        key: BACKUP_KEY,
        serverName: "Pal1",
        createdAt: "2026-12-22T18:30:00Z",
    });
});

test.each([
    undefined,
    123,
    "",
    CONFIG_KEY,
    "Pal1/other/backup-2026-12-22_18-30-00.zip",
    "../backup-2026-12-22_18-30-00.zip",
    "a'; reboot;'/backup-2026-12-22_18-30-00.zip",
    `${BACKUP_KEY}\n`,
])("rejects invalid backup key %p", (key) => {
    expect(parseBackupKey(key)).toBeNull();
});

test("finds newest config saved at or before the backup", () => {
    const backup = parseBackupKey(BACKUP_KEY)!;
    const older = "Pal1/config-2026-12-01T00-00-00-000Z.json";
    const newer = "Pal1/config-2026-12-22T18-30-01-000Z.json";
    expect(findConfigKeyForBackup([newer, CONFIG_KEY, older], backup)).toBe(CONFIG_KEY);
    expect(findConfigKeyForBackup([newer], backup)).toBeUndefined();
});

test("lists server names from top level folders", async () => {
    mockBucket({
        [CONFIG_KEY]: "{}",
        [BACKUP_KEY]: "",
        "Min1/world/region/a.mca": "",
        "bad name/backup-2026-12-22_18-30-00.zip": "",
        "file.txt": "",
    });
    const result = await listBackupServers(ADMIN);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ serverNames: ["Pal1", "Min1"] });
});

test("lists only backups of the server, newest first", async () => {
    const newerKey = "Pal1/backup-2026-12-23_00-00-00.zip";
    mockBucket({
        [CONFIG_KEY]: "{}",
        [BACKUP_KEY]: "",
        [newerKey]: "",
        "Pal1/old/backup-2026-12-24_00-00-00.zip": "",
        "Pal1/backup-old/a.zip": "",
        "Pal10/backup-2026-12-24_00-00-00.zip": "",
    });
    const result = await listBackups(ADMIN, { serverName: "Pal1" });
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).backups.map((backup: any) => backup.key)).toEqual([newerKey, BACKUP_KEY]);
});

test.each([undefined, null, 123, ["Pal1"], "", "/", "Pal1/", "Pal1/other", "../Pal1", "Pal 1", "Pal1\n"])(
    "rejects invalid server name %p",
    async (serverName) => {
        const send = mockBucket({ [BACKUP_KEY]: "" });
        expect((await listBackups(ADMIN, { serverName })).statusCode).toBe(400);
        expect(send).not.toHaveBeenCalled();
    },
);

test("returns config for backup, or null for old backups", async () => {
    mockBucket({ [BACKUP_KEY]: "", [CONFIG_KEY]: JSON.stringify({ gameId: "palworld" }) });
    const result = await getBackupConfig(ADMIN, { backupKey: BACKUP_KEY });
    expect(JSON.parse(result.body)).toEqual({ config: { gameId: "palworld" } });

    mockBucket({ [BACKUP_KEY]: "" });
    const oldResult = await getBackupConfig(ADMIN, { backupKey: BACKUP_KEY });
    expect(JSON.parse(oldResult.body)).toEqual({ config: null });
});

test("regular users cannot list backups or read configs", async () => {
    const send = mockBucket({});
    expect((await listBackupServers(REGULAR_USER)).statusCode).toBe(403);
    expect((await listBackups(REGULAR_USER, { serverName: "Pal1" })).statusCode).toBe(403);
    expect((await getBackupConfig(REGULAR_USER, { backupKey: BACKUP_KEY })).statusCode).toBe(403);
    expect(send).not.toHaveBeenCalled();
});

test("validates backup before restore", async () => {
    mockBucket({ [BACKUP_KEY]: "", [CONFIG_KEY]: JSON.stringify({ gameId: "palworld" }) });
    expect(await validateRestore(BACKUP_KEY, "palworld")).toBeNull();
    expect(await validateRestore(BACKUP_KEY, "minecraft")).toBe("Backup is from a different game: palworld");
    expect(await validateRestore("bad", "palworld")).toBe("Invalid restoreBackupKey");
    expect(await validateRestore("Pal1/backup-2020-01-01_00-00-00.zip", "palworld")).toBe("Backup not found");
});
