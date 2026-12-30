import { dynamoClient, ec2Client } from "../backend/lambda/src/clients";
import { createServer } from "../backend/lambda/src/createServer";
import { User } from "../backend/lambda/src/users";

const ADMIN = { username: "alice", role: "admin" } as User;
const PARAMS = {
    serverName: "Min1",
    gameId: "minecraft",
    instanceType: "t3.medium",
    storage: 8,
    ports: [{ port: 25565, protocol: "tcp" }],
    customSubdomain: "",
    configurations: {},
};

// Stops at the DynamoDB write, before any EC2 resource is created. Returns the servers it tried to write
function mockAws(): any[] {
    const writtenServers: any[] = [];
    jest.spyOn(ec2Client, "send").mockImplementation(async () => ({}));
    jest.spyOn(dynamoClient, "send").mockImplementation(async (command: any) => {
        if (command.constructor.name === "GetItemCommand") {
            return { Item: { id: { S: "minecraft" }, displayName: { S: "Minecraft" } } };
        }
        writtenServers.push(command.input.Item);
        throw Object.assign(new Error("exists"), { name: "ConditionalCheckFailedException" });
    });
    return writtenServers;
}

afterEach(() => jest.restoreAllMocks());

test("creates server with allowed users", async () => {
    const writtenServers = mockAws();
    await createServer(ADMIN, { ...PARAMS, allowedUsers: " alice, bob " });
    expect(writtenServers[0].configuration.M.allowedUsers).toEqual({ S: "alice, bob" });
});

test("allowed users is optional", async () => {
    const writtenServers = mockAws();
    await createServer(ADMIN, PARAMS);
    expect(writtenServers[0].configuration.M.allowedUsers).toEqual({ S: "" });
});

test.each([123, ["alice"], "alice,,bob", "alice;bob"])("rejects invalid allowed users %p", async (allowedUsers) => {
    const writtenServers = mockAws();
    const result = await createServer(ADMIN, { ...PARAMS, allowedUsers });
    expect(result.statusCode).toBe(400);
    expect(writtenServers).toEqual([]);
});
