import { db } from "../db";
import { generateOrganizationId } from "../db/ids";
import { auditLog, member, organization, user } from "../db/schema";
import { and, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { organizationLimitMessage, workspacePath } from "./onboarding-paths";

export {
	CREATE_ACCOUNT_PATH,
	LOGIN_PATH,
	resolveWorkspaceAccess,
	workspacePath,
} from "./onboarding-paths";
export type {
	WorkspaceAccess,
	WorkspaceAccessInput,
} from "./onboarding-paths";

export interface OnboardingMembership {
	organizationId: string;
	role: string;
	isDefault: boolean;
}

export interface OnboardingAudit {
	userEmail: string;
	userRole: string;
}

export interface OnboardingTransaction {
	lockUser(userId: string): Promise<void>;
	findMembership(userId: string): Promise<OnboardingMembership | null>;
	countOwnedOrganizations(userId: string): Promise<number>;
	insertOrganization(input: {
		id: string;
		name: string;
		ownerId: string;
		createdAt: Date;
	}): Promise<{ id: string; name: string }>;
	insertOwnerMember(input: {
		userId: string;
		organizationId: string;
		isDefault: boolean;
		createdAt: Date;
	}): Promise<void>;
	insertAuditLog(input: {
		organizationId: string;
		userId: string;
		userEmail: string;
		userRole: string;
		action: "create";
		resourceType: "organization";
		resourceId: string;
		resourceName: string;
	}): Promise<void>;
}

export interface OnboardingStore {
	listMemberships(userId: string): Promise<OnboardingMembership[]>;
	transaction<T>(
		run: (transaction: OnboardingTransaction) => Promise<T>,
	): Promise<T>;
}

export class OrganizationLimitReachedError extends Error {
	constructor(limit: number) {
		super(organizationLimitMessage(limit));
		this.name = "OrganizationLimitReachedError";
	}
}

export const isMemberOf = (
	memberships: OnboardingMembership[],
	organizationId: string,
) => memberships.some((membership) => membership.organizationId === organizationId);

export interface ResolvedOnboardingStatus {
	hasOrganization: boolean;
	organizationId: string | null;
	activeOrganizationId: string | null;
	destination: string | null;
}

export const resolveOnboardingStatus = ({
	activeOrganizationId,
	memberships,
}: {
	activeOrganizationId?: string | null;
	memberships: OnboardingMembership[];
}): ResolvedOnboardingStatus => {
	const activeMembership = activeOrganizationId
		? memberships.find(
				(membership) =>
					membership.organizationId === activeOrganizationId,
			)
		: undefined;
	const selectedMembership =
		activeMembership ??
		memberships.find((membership) => membership.isDefault) ??
		memberships[0];
	const organizationId = selectedMembership?.organizationId ?? null;

	return {
		hasOrganization: memberships.length > 0,
		organizationId,
		activeOrganizationId: activeMembership?.organizationId ?? null,
		destination: organizationId ? workspacePath(organizationId) : null,
	};
};

export const drizzleOnboardingStore: OnboardingStore = {
	listMemberships: async (userId) =>
		db
			.select({
				organizationId: member.organizationId,
				role: member.role,
				isDefault: member.isDefault,
			})
			.from(member)
			.where(eq(member.userId, userId))
			.orderBy(desc(member.isDefault)),
	transaction: async (run) =>
		db.transaction(async (tx) =>
			run({
				lockUser: async (userId) => {
					await tx
						.select({ id: user.id })
						.from(user)
						.where(eq(user.id, userId))
						.for("update");
				},
				findMembership: async (userId) => {
					const [result] = await tx
						.select({
							organizationId: member.organizationId,
							role: member.role,
							isDefault: member.isDefault,
						})
						.from(member)
						.where(eq(member.userId, userId))
						.orderBy(desc(member.isDefault))
						.limit(1);
					return result ?? null;
				},
				countOwnedOrganizations: (userId) =>
					tx.$count(organization, eq(organization.ownerId, userId)),
				insertOrganization: async (input) => {
					const [created] = await tx
						.insert(organization)
						.values({
							id: input.id,
							name: input.name,
							slug: nanoid(),
							createdAt: input.createdAt,
							ownerId: input.ownerId,
						})
						.returning({
							id: organization.id,
							name: organization.name,
						});
					if (!created) {
						throw new Error("Failed to create onboarding organization");
					}
					return created;
				},
				insertOwnerMember: async (input) => {
					await tx.insert(member).values({
						userId: input.userId,
						organizationId: input.organizationId,
						role: "owner",
						isDefault: input.isDefault,
						createdAt: input.createdAt,
					});
				},
				insertAuditLog: async (input) => {
					await tx.insert(auditLog).values(input);
				},
			}),
		),
};

export const createFirstOrganization = async (
	store: OnboardingStore,
	input: {
		userId: string;
		name: string;
		organizationLimit?: number | null;
		audit?: OnboardingAudit;
		now?: Date;
	},
): Promise<{ organizationId: string; created: boolean }> =>
	store.transaction(async (transaction) => {
		await transaction.lockUser(input.userId);

		const existing = await transaction.findMembership(input.userId);
		if (existing) {
			return { organizationId: existing.organizationId, created: false };
		}

		if (input.organizationLimit !== undefined && input.organizationLimit !== null) {
			const ownedCount = await transaction.countOwnedOrganizations(input.userId);
			if (ownedCount >= input.organizationLimit) {
				throw new OrganizationLimitReachedError(input.organizationLimit);
			}
		}

		const now = input.now ?? new Date();
		const organizationId = generateOrganizationId();
		const created = await transaction.insertOrganization({
			id: organizationId,
			name: input.name,
			ownerId: input.userId,
			createdAt: now,
		});
		await transaction.insertOwnerMember({
			userId: input.userId,
			organizationId: created.id,
			isDefault: true,
			createdAt: now,
		});

		if (input.audit) {
			await transaction.insertAuditLog({
				organizationId: created.id,
				userId: input.userId,
				userEmail: input.audit.userEmail,
				userRole: input.audit.userRole,
				action: "create",
				resourceType: "organization",
				resourceId: created.id,
				resourceName: created.name,
			});
		}

		return { organizationId: created.id, created: true };
	});

export const createOwnedOrganization = (input: {
	userId: string;
	name: string;
	organizationLimit?: number | null;
	audit?: OnboardingAudit;
}) => createFirstOrganization(drizzleOnboardingStore, input);

export const readOnboardingStatus = async (
	userId: string,
	activeOrganizationId?: string | null,
) =>
	resolveOnboardingStatus({
		activeOrganizationId,
		memberships: await drizzleOnboardingStore.listMemberships(userId),
	});

export const findOnboardingOrganizationById = (organizationId: string) =>
	db.query.organization.findFirst({
		where: eq(organization.id, organizationId),
	});

export const findUserOrganizationMembership = async (
	userId: string,
	organizationId: string,
) => {
	const [result] = await db
		.select({
			role: member.role,
			id: organization.id,
			name: organization.name,
		})
		.from(member)
		.innerJoin(organization, eq(organization.id, member.organizationId))
		.where(
			and(
				eq(member.userId, userId),
				eq(member.organizationId, organizationId),
			),
		)
		.limit(1);

	return result
		? {
				role: result.role,
				organization: { id: result.id, name: result.name },
			}
		: null;
};
