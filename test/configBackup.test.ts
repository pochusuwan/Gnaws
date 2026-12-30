import { buildServerConfigBackup } from "../backend/lambda/src/configBackup";
import { Server } from "../backend/lambda/src/types";

const SAVED_AT = new Date("2026-12-22T18:30:00.000Z");

test("builds config backup with configurations as id to value", () => {
    const server: Server = {
        name: "my-7dtd",
        game: {
            id: "7dtd",
            name: "7 Days to Die",
            releaseVersion: "infra-0.0.1_games-0.0.1",
            configurations: [
                { id: "WorldGenSeed", value: "abc123" },
                { id: "ServerPassword", value: "secret", isAdminOnly: true },
                { id: "EnemyDifficulty", value: 0 },
                { id: "DynamicMeshEnabled", value: false },
                { id: "NoValue" },
            ],
        },
        ec2: { instanceId: "i-123", instanceType: "t3.large", storage: 24 },
        configuration: { customSubdomain: "zombies.example.com", allowedUsers: "alice,bob" },
    };

    expect(buildServerConfigBackup(server, SAVED_AT)).toEqual({
        schemaVersion: 1,
        savedAt: "2026-12-22T18:30:00.000Z",
        serverName: "my-7dtd",
        gameId: "7dtd",
        releaseVersion: "infra-0.0.1_games-0.0.1",
        instanceType: "t3.large",
        storage: 24,
        customSubdomain: "zombies.example.com",
        allowedUsers: "alice,bob",
        configurations: {
            WorldGenSeed: "abc123",
            ServerPassword: "secret",
            EnemyDifficulty: 0,
            DynamicMeshEnabled: false,
        },
    });
});

test("fails without game id", () => {
    const server = { name: "broken", ec2: {} } as Server;
    expect(() => buildServerConfigBackup(server, SAVED_AT)).toThrow("Missing game id");
});
