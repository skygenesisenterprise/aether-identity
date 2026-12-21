export declare const sendAetherIdentityBackupNotifications: ({ type, errorMessage: rawErrorMessage, backupSize, }: {
    type: "error" | "success";
    errorMessage?: string;
    backupSize?: string;
}) => Promise<void>;
