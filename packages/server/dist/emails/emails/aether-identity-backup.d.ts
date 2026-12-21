export type TemplateProps = {
    type: "error" | "success";
    errorMessage?: string;
    date: string;
    backupSize?: string;
};
export declare const AetherIdentityBackupEmail: ({ type, errorMessage, date, backupSize, }: TemplateProps) => import("react/jsx-runtime").JSX.Element;
export default AetherIdentityBackupEmail;
