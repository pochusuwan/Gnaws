import { APIGatewayProxyEventV2, APIGatewayProxyResult } from "aws-lambda";
import { Request } from "./types";
import { getUserFromJwt, login, logout } from "./auth";
import { addUser, getUsers, regeneratePin, updateUsers } from "./users";
import { getServers, serverAction } from "./servers";
import { createServer } from "./createServer";
import { initCreateServer } from "./initCreateServer";
import { invalidCredential, serverError } from "./util";
import { checkForNewRelease } from "./versioning";
import { EC2_STATE_EVENT, handleEc2StateChangeEvent, watchdogEvent } from "./eventBridge";
import { getGame } from "./games";
import { saveGameConfig } from "./gameConfig";
import { getBackupConfig, listBackups, listBackupServers } from "./configBackup";
import { CREATE_RESTORE_URL_EVENT, createRestoreUrl } from "./createRestoreUrl";

const MAX_BODY = 10_000;
const LOGIN_TYPE = "login";
const LOGOUT_TYPE = "logout";
const GET_USERS_TYPE = "getUsers";
const UPDATE_USERS_TYPE = "updateUsers";
const GET_SERVERS_TYPE = "getServers";
const CREATE_SERVER_TYPE = "createServer";
const SERVER_ACTION_TYPE = "serverAction";
const INIT_CRATE_SERVER_TYPE = "initCreateServer";
const CHECK_NEW_RELEASE_TYPE = "checkNewRelease";
const GET_GAME = "getGame";
const SAVE_GAME_CONFIG = "saveGameConfig";
const ADD_USER_TYPE = "addUser";
const REGENERATE_PIN_TYPE = "regeneratePin";
const LIST_BACKUP_SERVERS_TYPE = "listBackupServers";
const LIST_BACKUPS_TYPE = "listBackups";
const GET_BACKUP_CONFIG_TYPE = "getBackupConfig";
const ALLOWED_REQUESTS = [
    LOGIN_TYPE,
    LOGOUT_TYPE,
    GET_USERS_TYPE,
    UPDATE_USERS_TYPE,
    GET_SERVERS_TYPE,
    SERVER_ACTION_TYPE,
    INIT_CRATE_SERVER_TYPE,
    CREATE_SERVER_TYPE,
    CHECK_NEW_RELEASE_TYPE,
    GET_GAME,
    SAVE_GAME_CONFIG,
    ADD_USER_TYPE,
    REGENERATE_PIN_TYPE,
    LIST_BACKUP_SERVERS_TYPE,
    LIST_BACKUPS_TYPE,
    GET_BACKUP_CONFIG_TYPE,
];

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResult | { url: string }> => {
    if ((event as any).type === "GnawsWatchdog") {
        return await watchdogEvent();
    }
    if ((event as any)?.["detail-type"] === EC2_STATE_EVENT) {
        return await handleEc2StateChangeEvent(event);
    }
    if ((event as any).type === CREATE_RESTORE_URL_EVENT) {
        return await createRestoreUrl((event as any).restoreBackupKey);
    }
    let requestType, params;
    const request = parseRequest(event.body);
    if (request === null) {
        return {
            statusCode: 400,
            body: JSON.stringify({ error: "Invalid request" }),
        };
    } else {
        requestType = request.requestType;
        params = request.params;
    }

    // Handle login request which may be with username and password or JWT
    if (requestType === LOGOUT_TYPE) {
        return await logout(params);
    }

    // Handle login request which may be with username and password or JWT
    if (requestType === LOGIN_TYPE) {
        return await login(params, event.cookies);
    }

    // All other request require valid JWT
    let user;
    try {
        user = await getUserFromJwt(event.cookies);
    } catch (e: any) {
        console.error(`Failed to get user from JWT: ${e.message}`);
        return serverError("Internal server error");
    }
    if (!user) {
        return invalidCredential();
    }
    if (requestType === GET_USERS_TYPE) {
        return await getUsers(user, params);
    }
    if (requestType === UPDATE_USERS_TYPE) {
        return await updateUsers(user, params);
    }
    if (requestType === ADD_USER_TYPE) {
        return await addUser(user, params);
    }
    if (requestType === REGENERATE_PIN_TYPE) {
        return await regeneratePin(user, params);
    }
    if (requestType === GET_SERVERS_TYPE) {
        return await getServers(user, params);
    }
    if (requestType === SERVER_ACTION_TYPE) {
        return await serverAction(user, params);
    }
    if (requestType === INIT_CRATE_SERVER_TYPE) {
        return await initCreateServer(user, params);
    }
    if (requestType === CREATE_SERVER_TYPE) {
        return await createServer(user, params);
    }
    if (requestType === CHECK_NEW_RELEASE_TYPE) {
        return await checkForNewRelease(user, params);
    }
    if (requestType === GET_GAME) {
        return await getGame(user, params);
    }
    if (requestType === SAVE_GAME_CONFIG) {
        return await saveGameConfig(user, params);
    }
    if (requestType === LIST_BACKUP_SERVERS_TYPE) {
        return await listBackupServers(user);
    }
    if (requestType === LIST_BACKUPS_TYPE) {
        return await listBackups(user, params);
    }
    if (requestType === GET_BACKUP_CONFIG_TYPE) {
        return await getBackupConfig(user, params);
    }

    return {
        statusCode: 400,
        body: JSON.stringify({ error: "Invalid request" }),
    };
};

const parseRequest = (body: string | undefined): Request | null => {
    if (!body || body.length > MAX_BODY) return null;
    try {
        const parsed = JSON.parse(body || "{}");
        if (!ALLOWED_REQUESTS.includes(parsed.requestType)) return null;

        return { requestType: parsed.requestType, params: parsed.params };
    } catch (e) {
        return null;
    }
};
