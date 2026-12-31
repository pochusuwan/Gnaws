export const HOUR_IN_MS = 60 * 60 * 1000;
export const GIB = 1024 * 1024 * 1024;

export enum Role {
    New = "new",
    User = "user",
    Admin = "admin",
    Owner = "owner",
}

export type User = {
    username: string;
    role: Role;
    hasPin?: boolean;
};

// A user right after creation — the PIN is only ever available here, once.
export type NewUser = {
    username: string;
    role: Role;
    pin: string;
};

export type ServerGameConfig = {
    id: string;
    value?: string | number | boolean;
}
export type Server = {
    name: string;
    game: {
        id: string;
        name: string;
        messages?: Message[];
        supportServerCommand?: boolean;
        releaseVersion: string;
        configurations?: ServerGameConfig[]
    };
    ec2: {
        instanceId?: string;
        instanceType?: string;
        securityGroupId?: string;
        status?: string;
        ipAddress?: string;
        message?: string;
        storage?: number; // EBS volume size in GiB
    };
    status?: {
        status?: string;
        message?: string;
        totalStorage?: string;
        usedStorage?: string;
        playerCount?: number;
        lastBackup?: string;
        lastUpdated?: string;
        lastRequest?: string;
    };
    workflow?: {
        currentTask?: string;
        executionId?: string;
        lastUpdated?: string;
        status?: string;
        message?: string;
    };
    configuration?: {
        autoShutdownMinute?: number;
        scheduledShutdownDisabled?: boolean;
        customSubdomain?: string;
        allowedUsers?: string;
    };
    scheduledShutdown?: {
        shutdownTime?: string;
    };
    autoShutdown?: {
        executionId?: string;
        status?: string;
        lastUpdated?: string;
    };
    metrics?: {
        executionId?: string;
        startedAt?: number;
        lastCompletedAt?: number;
        entries?: MetricEntry[];
    };
    userCanAct?: boolean;
};

export type MetricEntry = {
    timestamp: number,
    cpu: number,
    memoryUsed: number,
    memoryTotal: number,
}

export enum Protocol {
    TCP = "tcp",
    UDP = "udp",
}
export type Port = {
    port: number;
    protocol: Protocol;
};
export type TermsOfService = {
    name: string;
    url: string;
    type: string;
};
export type Message = {
    type: string;
    text: string;
};
type BaseConfiguration = {
    id: string;
    displayName: string;
    description: string;
    isCreationOnly?: boolean;
    isAdminOnly?: boolean;
}
export type AlphanumericConfig = BaseConfiguration & {
    type: "alphanumeric";
    minLength?: number;
    maxLength?: number;
    default?: string;
}
export type NumericConfig = BaseConfiguration & {
    type: "numeric";
    minValue?: number;
    maxValue?: number;
    default?: number;
    isIntegerOnly?: boolean;
}
export type BooleanConfig = BaseConfiguration & {
    type: "boolean";
    default: boolean;
}
export type EnumConfig = BaseConfiguration & {
    type: "enum";
    values: string[];
    default: string;
}
export type Configuration = AlphanumericConfig | NumericConfig | BooleanConfig | EnumConfig;
export type Game = {
    id: string;
    displayName: string;
    metadata: {
        setupDurationMinute?: number;
    }
    ec2: {
        initialInstanceType?: string;
        instanceType: string;
        minimumInstanceType: string;
        storage: number;
        ports: Port[];
    };
    termsOfService?: TermsOfService[];
    messages?: Message[];
    configurations?: Configuration[];
};

export type Backup = {
    key: string;
    serverName: string;
    createdAt: string;
};

// Server config saved with backups.
// Ports are not saved because games always use the default ports from gnaws-game.json
export type BackupConfig = {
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

export type ListBackupServersResponse = {
    serverNames: string[];
};

export type ListBackupsResponse = {
    backups: Backup[];
};

export type GetBackupConfigResponse = {
    // Null for backups created before config saving was added
    config: BackupConfig | null;
};

export type EmptyState = {
    state: "Empty";
}

export type LoadingState = {
    state: "Loading";
}

export type LoadedState<T> = {
    state: "Loaded";
    data: T;
};

export type ErrorState = {
    state: "Error";
    error: string;
}

export const emptyState = (): EmptyState => ({ state: "Empty" });
export const loadingState = (): LoadingState => ({ state: "Loading" });
export const loadedState = <T>(data: T): LoadedState<T> => ({ state: "Loaded", data });
export const errorState = (error: string): ErrorState => ({ state: "Error", error });

export type NetworkDataState<T> = EmptyState | LoadingState | LoadedState<T> | ErrorState;
