import { randomBytes } from "node:crypto";

export const generateOrganizationId = () => randomBytes(16).toString("hex");
