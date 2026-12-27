import { useEffect, useState } from "react";
import useApiCall from "../../hooks/useApiCall";
import type { Backup, BackupConfig, GetBackupConfigResponse, ListBackupsResponse } from "../../types";

export type SelectedBackup = {
    backup: Backup;
    // Null for backups created before config saving was added
    config: BackupConfig | null;
};

type RestoreBackupProps = {
    disabled: boolean;
    // Called with null while no backup is ready to restore
    onSelect: (selected: SelectedBackup | null) => void;
    onCancel: () => void;
};

export default function RestoreBackup({ disabled, onSelect, onCancel }: RestoreBackupProps) {
    const [serverName, setServerName] = useState("");
    const [backupKey, setBackupKey] = useState("");
    const { call: listBackups, state: backupsState } = useApiCall<ListBackupsResponse>("listBackups");
    const { call: getBackupConfig, state: configState } = useApiCall<GetBackupConfigResponse>("getBackupConfig");

    useEffect(() => {
        listBackups();
    }, [listBackups]);

    const backups = backupsState.state === "Loaded" ? backupsState.data.backups : [];
    const serverNames = [...new Set(backups.map((backup) => backup.serverName))];
    const serverBackups = backups.filter((backup) => backup.serverName === serverName);
    const isLoadingConfig = configState.state === "Loading";
    const isDisabled = disabled || isLoadingConfig;

    const onServerChange = (newServerName: string) => {
        setServerName(newServerName);
        setBackupKey("");
        onSelect(null);
    };

    const onBackupChange = async (newBackupKey: string) => {
        setBackupKey(newBackupKey);
        onSelect(null);
        const backup = backups.find((b) => b.key === newBackupKey);
        if (!backup) return;
        const result = await getBackupConfig({ backupKey: backup.key });
        if (result) {
            onSelect({ backup, config: result.config });
        } else {
            // Clear the selection so the same backup can be selected again
            setBackupKey("");
        }
    };

    return (
        <div>
            <div style={{ fontWeight: "bold" }}>Restore from backup</div>
            {backupsState.state === "Error" && <div>Failed to load backups: {backupsState.error}</div>}
            {backupsState.state === "Loading" && <div>Loading backups...</div>}
            {backupsState.state === "Loaded" && backups.length === 0 && <div>No backups found</div>}
            {backups.length > 0 && (
                <table className="createServerGrid">
                    <tbody>
                        <tr>
                            <td>Backup of:</td>
                            <td>
                                <select value={serverName} disabled={isDisabled} onChange={(e) => onServerChange(e.target.value)}>
                                    <option value="">Select server</option>
                                    {serverNames.map((name) => (
                                        <option key={name} value={name}>
                                            {name}
                                        </option>
                                    ))}
                                </select>
                            </td>
                            <td>Includes deleted servers</td>
                        </tr>
                        <tr>
                            <td>Backup time:</td>
                            <td>
                                <select
                                    value={backupKey}
                                    disabled={isDisabled || serverName === ""}
                                    onChange={(e) => onBackupChange(e.target.value)}
                                >
                                    <option value="">Select backup</option>
                                    {serverBackups.map((backup) => (
                                        <option key={backup.key} value={backup.key}>
                                            {new Date(backup.createdAt).toLocaleString()}
                                        </option>
                                    ))}
                                </select>
                            </td>
                            <td>
                                {isLoadingConfig && "Loading server config..."}
                                {configState.state === "Error" && `Failed to load server config: ${configState.error}`}
                            </td>
                        </tr>
                    </tbody>
                </table>
            )}
            <button className="createServerPageButton" disabled={isDisabled} onClick={onCancel}>
                Cancel Restore
            </button>
        </div>
    );
}
