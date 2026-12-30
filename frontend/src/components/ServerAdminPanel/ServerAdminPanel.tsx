import { useCallback, useEffect, useRef, useState } from "react";
import useApiCall from "../../hooks/useApiCall";
import type { Server } from "../../types";
import "./ServerAdminPanel.css";
import { hasAdminPermission, hasUserPermission, serverAllowsUser, serverHasRunningTask, serverRefreshingStatus } from "../../utils";
import Spinner from "../Spinner/Spinner";
import { ConfirmDialog, useConfirm } from "../ConfirmDialog/ConfirmDialog";
import PageSelector from "../../components/PageSelector/PageSelector";
import GameActionPanel from "../GameActionPanel/GameActionPanel";
import ServerConfigPanel from "../ServerConfigPanel/ServerConfigPanel";
import AdminPanelButton from "../AdminPanelButton/AdminPanelButton";
import MonitorPanel from "../MonitorPanel/MonitorPanel";
import { useUser } from "../../hooks/useUser";
import GameConfigPanel from "../GameConfigPanel/GameConfigPanel";

const SERVER_ACTION = "Server Action";
const SERVER_CONFIG = "Server Config";
const SERVER_DATA = "Server Data";
const GAME_ACTION = "Game Action";
const GAME_CONFIG = "Game Config";
const MONITOR = "Monitor";
const PAGES = [SERVER_ACTION, SERVER_CONFIG, SERVER_DATA, GAME_ACTION, GAME_CONFIG, MONITOR];

type ServerAdminPanelProps = {
    servers: Server[];
    refreshServer: (serverName: string) => void;
    server: Server;
    replaceServerData: (server: Server) => void;
};
export default function ServerAdminPanel(props: ServerAdminPanelProps) {
    const user = useUser();
    const [page, setPage] = useState(SERVER_ACTION);
    const serverRef = useRef(props.server);
    serverRef.current = props.server;
    const server = props.server;
    const { call, state } = useApiCall<{ message: string }>("serverAction");
    const [message, setMessage] = useState("");
    const lastAction = useRef<string>(null);

    // Terminate server action dialog
    const { open: terminateOpen, onResult: terminateResult, confirm: terminateConfirm } = useConfirm();
    // Stop action backup dialog
    const { open: stopBackupOpen, onResult: stopBackupResult, confirm: stopBackupConfirm } = useConfirm();
    // Stop instance action dialog
    const { open: stopInstanceOpen, onResult: stopInstanceResult, confirm: stopInstanceConfirm } = useConfirm();

    const callAction = useCallback(
        async (action: string, refreshAfterSuccess: boolean, params?: { [key: string]: string | boolean | number | undefined }) => {
            if (server !== null) {
                lastAction.current = action;
                const payload = { serverName: server.name, action: action.toLowerCase(), ...params };
                await call(payload);
                if (refreshAfterSuccess) {
                    props.refreshServer(serverRef.current.name);
                }
            }
        },
        [server],
    );

    const callStop = useCallback(async () => {
        const shouldBackup = await stopBackupConfirm();
        if (shouldBackup === null) {
            return;
        }
        callAction("Stop", true, { shouldBackup: shouldBackup.result });
    }, [server, callAction]);

    const callStopInstance = useCallback(async () => {
        const result = await stopInstanceConfirm();
        if (result?.result) {
            callAction("Stop_Instance", true);
        }
    }, [server, callAction]);

    const callTerminateAction = useCallback(async () => {
        const result = await terminateConfirm();
        if (result?.result) {
            if (result?.input === server.name) {
                lastAction.current = "Terminate";
                const payload = { serverName: server.name, action: "terminate" };
                call(payload);
            } else {
                setMessage("Termination failed. Server name did not match.");
            }
        } else {
            setMessage("Termination cancelled");
        }
    }, [server]);

    useEffect(() => {
        if (state.state === "Loading") {
            setMessage("Loading");
        } else if (state.state === "Loaded") {
            setMessage(`${lastAction.current} ${state.data.message}`);
        } else if (state.state === "Error") {
            setMessage(state.error);
        }
    }, [state, props.refreshServer]);

    if (server == null) return null;

    const inProgress = state.state === "Loading";
    const showSpinner = serverRefreshingStatus(server) || serverHasRunningTask(server);
    const userActionsDisabled = inProgress || !hasUserPermission(user.role) || !serverAllowsUser(server);
    const adminActionsDisabled = inProgress || !hasAdminPermission(user.role);

    return (
        <div className="serverAdminPanel">
            <div className="adminPanelRow">
                <h2 style={{ margin: 0 }}>Server: {server.name}</h2>
                {showSpinner && <Spinner />}
            </div>
            <div className="adminPanelMessage">{message}</div>
            <PageSelector current={page} onSelect={setPage} pages={PAGES} />
            {page === SERVER_ACTION && (
                <ServerActionButtons
                    userActionsDisabled={userActionsDisabled}
                    adminActionsDisabled={adminActionsDisabled}
                    callAction={callAction}
                    callStop={callStop}
                    callStopInstance={callStopInstance}
                    callTerminateAction={callTerminateAction}
                />
            )}
            {page === SERVER_CONFIG && <ServerConfigPanel server={server} callAction={callAction} disabled={adminActionsDisabled} setMessage={setMessage} />}
            {page === SERVER_DATA && <pre className="jsonView">{JSON.stringify(server, null, 2)}</pre>}
            {page === GAME_ACTION && <GameActionPanel server={server} callAction={callAction} disabled={adminActionsDisabled} />}
            {page === GAME_CONFIG && <GameConfigPanel server={server} replaceServerData={props.replaceServerData}/>}
            {page === MONITOR && <MonitorPanel server={server} />}
            {stopInstanceOpen && (
                <ConfirmDialog
                    message={"Are you sure you want to force stop instance? Unsaved game progress may be lost."}
                    yesMessage="Confirm"
                    noMessage="Cancel"
                    onResult={stopInstanceResult}
                />
            )}
            {terminateOpen && (
                <ConfirmDialog
                    message={
                        <p style={{ whiteSpace: "pre-line" }}>{`Are you sure you want to terminate this server? This will delete the server and cannot be undone.\n${getLastBackupMessage(server)}\nEnter server name to confirm.`}</p>
                    }
                    yesMessage="Delete"
                    noMessage="Cancel"
                    onResult={terminateResult}
                    inputValue={""}
                />
            )}
            {stopBackupOpen && <ConfirmDialog message={"Do you want to back up the server?"} onResult={stopBackupResult} />}
        </div>
    );
}

type ServerActionProps = {
    userActionsDisabled: boolean;
    adminActionsDisabled: boolean;
    callAction: (action: string, refreshAfterSuccess: boolean, params?: { [key: string]: string | number | undefined }) => void;
    callStop: () => void;
    callStopInstance: () => void;
    callTerminateAction: () => void;
};
function ServerActionButtons(props: ServerActionProps) {
    const { userActionsDisabled, adminActionsDisabled, callAction, callStop, callStopInstance, callTerminateAction } = props;
    return (
        <div className="serverAdminPanelButtonGrid">
            <AdminPanelButton
                disabled={userActionsDisabled}
                label="Start"
                description="Start EC2 instance then start game server. This is the same button as the in the table."
                onClick={() => callAction("Start", true)}
            />
            <AdminPanelButton
                disabled={userActionsDisabled}
                label="Stop"
                description="Stop game server then stop the EC2 instance. This is the same button as the in the table."
                onClick={() => callStop()}
            />
            <AdminPanelButton
                disabled={adminActionsDisabled}
                label="Start Instance"
                description="Start EC2 instance without starting the game server."
                onClick={() => callAction("Start_Instance", true)}
            />
            <AdminPanelButton
                disabled={adminActionsDisabled}
                label="Stop Game Server"
                description="Stop game server without stopping the EC2 instance."
                onClick={() => callAction("Stop_Game", true)}
            />
            <AdminPanelButton
                disabled={adminActionsDisabled}
                label="Force Stop Instance"
                description="Force stop that shuts down the EC2 instance without gracefully stopping the game server first. Unsaved game progress may be lost."
                onClick={callStopInstance}
            />
            <AdminPanelButton
                disabled={userActionsDisabled}
                label="Backup Server Save"
                description="Backup current server save files to S3 storage. Note that some games only save periodically or when shutting down. This does not force the game to save, so recent progress may not be included if the server is running. EC2 instance must be running to run this command."
                onClick={() => callAction("Backup", true)}
            />
            <AdminPanelButton
                disabled={adminActionsDisabled}
                label="Update Game Server Version"
                description="Update the game server to the latest version. Save files are preserved, but newer versions may be incompatible with existing saves. Create a backup before updating. EC2 instance must be running and server not running to run this command."
                onClick={() => callAction("Update", true)}
            />
            <AdminPanelButton
                disabled={adminActionsDisabled}
                label="Remove workflow lock"
                description="Clear the workflow lock if the server is stuck after a failed action. The lock prevents multiple operations from running at once. Removing it does not change the server state."
                onClick={() => callAction("Remove_Lock", false)}
            />
            <AdminPanelButton
                disabled={adminActionsDisabled}
                label="Reinstall Server"
                description="Reinstalls system scripts and game dependencies without touching your save files. Use this to fix a broken or misbehaving server. Make sure the instance is running and the game server is stopped before reinstalling. Create a backup before reinstalling."
                onClick={() => callAction("Reinstall", true)}
            />
            <AdminPanelButton
                disabled={adminActionsDisabled}
                label="Terminate Server"
                description="Permanently delete the server and all its resources. This cannot be undone. Any backups in S3 storage will be preserved and can be used to restore to a new server."
                onClick={callTerminateAction}
            />
        </div>
    );
}

function getLastBackupMessage(server: Server): string {
    const lastBackup = server.status?.lastBackup;
    if (!lastBackup) {
        return "WARNING: No backup found. The game save will be permanently lost.";
    }
    return `Last backup: ${new Date(lastBackup).toLocaleString()}. Any progress after this will be permanently lost.`;
}
