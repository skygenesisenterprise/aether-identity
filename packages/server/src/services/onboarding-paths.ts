export const LOGIN_PATH = "/login";
export const CREATE_ACCOUNT_PATH = "/create-account";

export const workspacePath = (organizationId: string) =>
	`/${organizationId}/home`;

export const organizationLimitMessage = (limit: number) =>
	`You've reached your plan's limit of ${limit} organizations. Upgrade your plan to add more.`;

export interface WorkspaceAccessInput {
	hasSession: boolean;
	organizationExists: boolean;
	isMember: boolean;
	destination: string | null;
}

export type WorkspaceAccess =
	| { allowed: true }
	| { allowed: false; redirect: string };

export const resolveWorkspaceAccess = ({
	hasSession,
	organizationExists,
	isMember,
	destination,
}: WorkspaceAccessInput): WorkspaceAccess => {
	if (!hasSession || !organizationExists) {
		return { allowed: false, redirect: LOGIN_PATH };
	}

	if (isMember) {
		return { allowed: true };
	}

	return {
		allowed: false,
		redirect: destination ?? CREATE_ACCOUNT_PATH,
	};
};
