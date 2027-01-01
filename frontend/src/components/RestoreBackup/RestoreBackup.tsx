import { useEffect, useRef, useState } from "react";
import useApiCall from "../../hooks/useApiCall";
import type { Backup, BackupConfig, GetBackupConfigResponse, ListBackupServersResponse, ListBackupsResponse } from "../../types";

export type SelectedBackup = {
    backup: Backup;
    // Null for backups created before config saving was added
    config: BackupConfig | null;
};

type RestoreBackupProps = {
    disabled: boolean;
    // Called with null while no backup is ready to restore
    onSelect: (selected: SelectedBackup | null) => void;
};

// Renders table rows. Must be used inside a <tbody>
export default function RestoreBackup({ disabled, onSelect }: RestoreBackupProps) {
    const [serverName, setServerName] = useState("");
    const [backupKey, setBackupKey] = useState("");
    const isMounted = useRef(false);
    const { call: listBackupServers, state: serversState } = useApiCall<ListBackupServersResponse>("listBackupServers");
    const { call: listBackups, state: backupsState } = useApiCall<ListBackupsResponse>("listBackups");
    const { call: getBackupConfig, state: configState } = useApiCall<GetBackupConfigResponse>("getBackupConfig");

    useEffect(() => {
        listBackupServers();
    }, [listBackupServers]);

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
        };
    }, []);

    const serverNames = serversState.state === "Loaded" ? serversState.data.serverNames : [];
    const backups = backupsState.state === "Loaded" ? backupsState.data.backups : [];
    const isLoadingBackups = backupsState.state === "Loading";
    const isLoadingConfig = configState.state === "Loading";
    const isDisabled = disabled || isLoadingBackups || isLoadingConfig;

    const onServerChange = async (newServerName: string) => {
        setServerName(newServerName);
        setBackupKey("");
        onSelect(null);
        if (newServerName === "") return;
        const result = await listBackups({ serverName: newServerName });
        // Clear the selection so the same server can be selected again
        if (!result) setServerName("");
    };

    const onBackupChange = async (newBackupKey: string) => {
        setBackupKey(newBackupKey);
        onSelect(null);
        const backup = backups.find((b) => b.key === newBackupKey);
        if (!backup) return;
        const result = await getBackupConfig({ backupKey: backup.key });
        // Restore was turned off while loading
        if (!isMounted.current) return;
        if (result) {
            onSelect({ backup, config: result.config });
        } else {
            // Clear the selection so the same backup can be selected again
            setBackupKey("");
        }
    };

    const getServerHint = () => {
        if (serversState.state === "Loading") return "Loading servers...";
        if (serversState.state === "Error") return `Failed to load servers: ${serversState.error}`;
        if (serversState.state === "Loaded" && serverNames.length === 0) return "No backups found";
        return "Includes deleted servers";
    };

    const getBackupHint = () => {
        if (isLoadingBackups) return "Loading backups...";
        if (backupsState.state === "Error") return `Failed to load backups: ${backupsState.error}`;
        if (isLoadingConfig) return "Loading server config...";
        if (serverName !== "" && backups.length === 0) return "No backups found for this server";
        if (backupKey === "" && configState.state === "Error") return `Failed to load server config: ${configState.error}`;
        return "";
    };

    return (
        <>
            <tr>
                <td>Backup of:</td>
                <td>
                    <select
                        value={serverName}
                        disabled={isDisabled || serverNames.length === 0}
                        onChange={(e) => onServerChange(e.target.value)}
                    >
                        <option value="">Select server</option>
                        {serverNames.map((name) => (
                            <option key={name} value={name}>
                                {name}
                            </option>
                        ))}
                    </select>
                </td>
                <td>{getServerHint()}</td>
            </tr>
            <tr>
                <td>Backup time:</td>
                <td>
                    <select
                        value={backupKey}
                        disabled={isDisabled || serverName === "" || backups.length === 0}
                        onChange={(e) => onBackupChange(e.target.value)}
                    >
                        <option value="">Select backup</option>
                        {serverName !== "" &&
                            backups.map((backup) => (
                                <option key={backup.key} value={backup.key}>
                                    {new Date(backup.createdAt).toLocaleString()}
                                </option>
                            ))}
                    </select>
                </td>
                <td>{getBackupHint()}</td>
            </tr>
        </>
    );
}
