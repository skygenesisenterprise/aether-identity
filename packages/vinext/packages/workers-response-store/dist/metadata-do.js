import { mapSettledWithR2Concurrency } from "./r2-concurrency.js";
import { DurableObject } from "cloudflare:workers";
//#region src/metadata-do.ts
const REFRESHABLE_ENTRY = `tombstoned = 0 AND active_revision IS NOT NULL
  AND object_key IS NOT NULL AND response_headers IS NOT NULL
  AND fresh_until IS NOT NULL AND swr_until IS NOT NULL`;
const PRE_UPGRADE_INVALIDATED_REVISION = Number.MAX_SAFE_INTEGER;
const MAX_SQL_PARAMETERS = 100;
const ORPHAN_RETENTION_MS = 36e5;
const ORPHAN_CLEANUP_LIMIT = 100;
const ORPHAN_CLEANUP_RETRY_MS = 6e4;
const MAX_R2_CAS_ATTEMPTS = 3;
function metadataInteger(value) {
	if (value === void 0 || !/^\d+$/.test(value)) return void 0;
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) ? parsed : void 0;
}
function normalizeTags(tags) {
	const normalized = tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean);
	return [...new Set(normalized)];
}
function* batches(values, size) {
	for (let offset = 0; offset < values.length; offset += size) yield values.slice(offset, offset + size);
}
function storedEntryFromRow(row) {
	if (row.tombstoned || row.active_revision === null || row.object_key === null || row.response_headers === null || row.fresh_until === null || row.swr_until === null) return null;
	return {
		keyHash: row.key_hash,
		cacheKey: row.cache_key,
		activeRevision: row.active_revision,
		latestRevision: row.latest_revision,
		objectKey: row.object_key,
		statusText: row.status_text ?? "",
		responseHeaders: JSON.parse(row.response_headers),
		freshUntil: row.fresh_until,
		swrUntil: row.swr_until,
		revalidator: row.revalidator_id === null ? null : {
			id: row.revalidator_id,
			args: JSON.parse(row.revalidator_args ?? "[]")
		},
		expiryBehavior: row.expiry_behavior === "miss" ? "miss" : "regenerate",
		cacheTags: JSON.parse(row.cache_tags ?? "[]")
	};
}
function pendingEntryFromRow(row) {
	return {
		keyHash: row.key_hash,
		cacheKey: row.cache_key,
		objectKey: row.object_key,
		revision: row.revision,
		...row.edge_invalidate ? { edgeInvalidate: true } : {}
	};
}
function storedEntriesFromRows(rows) {
	const entries = [];
	for (const row of rows) {
		const entry = storedEntryFromRow(row);
		if (entry) entries.push(entry);
	}
	return entries;
}
var CacheMetadata = class extends DurableObject {
	cleanupAlarmKnown = false;
	constructor(ctx, env) {
		super(ctx, env);
		ctx.blockConcurrencyWhile(async () => {
			ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS entries (
          key_hash TEXT PRIMARY KEY,
          cache_key TEXT NOT NULL,
          active_revision INTEGER,
          latest_revision INTEGER NOT NULL,
          object_key TEXT,
          status_text TEXT,
          response_headers TEXT,
          fresh_until INTEGER,
          swr_until INTEGER,
          revalidator_id TEXT,
          revalidator_args TEXT,
          expiry_behavior TEXT,
          cache_tags TEXT,
          tombstoned INTEGER NOT NULL DEFAULT 0,
          replaced_revision INTEGER,
          invalidated_revision INTEGER
        );
        CREATE INDEX IF NOT EXISTS entries_cache_key ON entries(cache_key);
        CREATE INDEX IF NOT EXISTS entries_active_object_key
          ON entries(object_key) WHERE tombstoned = 0;
        CREATE TABLE IF NOT EXISTS entry_tags (
          tag TEXT NOT NULL,
          key_hash TEXT NOT NULL,
          PRIMARY KEY (tag, key_hash)
        ) WITHOUT ROWID;
        CREATE INDEX IF NOT EXISTS entry_tags_key_hash ON entry_tags(key_hash);
        CREATE TABLE IF NOT EXISTS revalidation_claims (
          key_hash TEXT PRIMARY KEY,
          active_revision INTEGER NOT NULL,
          revision INTEGER NOT NULL,
          claim_id TEXT NOT NULL,
          claimed_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tag_invalidations (
          tag TEXT PRIMARY KEY,
          invalidated_at INTEGER NOT NULL,
          invalidation_sequence INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER,
          stale_at INTEGER NOT NULL DEFAULT 0
        ) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS metadata_schema_migrations (
          version INTEGER PRIMARY KEY
        );
        CREATE TABLE IF NOT EXISTS metadata_state (
          singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
          tag_invalidation_sequence INTEGER NOT NULL,
          tombstone_sequence INTEGER NOT NULL DEFAULT 0
        );
        INSERT OR IGNORE INTO metadata_state (singleton, tag_invalidation_sequence) VALUES (1, 0);
        CREATE TABLE IF NOT EXISTS key_invalidations (
          key_hash TEXT PRIMARY KEY,
          invalidation_sequence INTEGER NOT NULL
        ) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS pending_objects (
          object_key TEXT PRIMARY KEY,
          invalidation_sequence INTEGER NOT NULL DEFAULT 0,
          publishable INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS pending_objects_created_at ON pending_objects(created_at);
        CREATE TABLE IF NOT EXISTS pending_r2_tombstones (
          key_hash TEXT PRIMARY KEY,
          cache_key TEXT NOT NULL,
          object_key TEXT NOT NULL,
          revision INTEGER NOT NULL,
          r2_complete INTEGER NOT NULL DEFAULT 0,
          edge_purge_complete INTEGER NOT NULL DEFAULT 0,
          tombstone_sequence INTEGER NOT NULL DEFAULT 0,
          source_revision INTEGER,
          fresh_until INTEGER,
          swr_until INTEGER,
          edge_invalidate INTEGER NOT NULL DEFAULT 0
        ) WITHOUT ROWID;
      `);
			ctx.storage.transactionSync(() => {
				const migrations = new Set(ctx.storage.sql.exec("SELECT version FROM metadata_schema_migrations WHERE version IN (2, 3, 4, 5, 6, 7, 8, 9, 10)").toArray().map(({ version }) => version));
				if (migrations.size === 9) return;
				const schemas = ctx.storage.sql.exec(`SELECT name, sql FROM sqlite_schema
            WHERE type = 'table'
              AND name IN ('entries', 'tag_invalidations', 'metadata_state', 'pending_objects', 'pending_r2_tombstones')`).toArray();
				if (!migrations.has(2) && !schemas.find(({ name }) => name === "tag_invalidations")?.sql.includes("invalidation_sequence")) ctx.storage.sql.exec("ALTER TABLE tag_invalidations ADD COLUMN invalidation_sequence INTEGER NOT NULL DEFAULT 0");
				if (!migrations.has(2) && !schemas.find(({ name }) => name === "pending_objects")?.sql.includes("invalidation_sequence")) ctx.storage.sql.exec("ALTER TABLE pending_objects ADD COLUMN invalidation_sequence INTEGER NOT NULL DEFAULT 0");
				if (!migrations.has(2)) ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (2)");
				if (!migrations.has(3)) {
					if (!schemas.find(({ name }) => name === "pending_objects")?.sql.includes("publishable")) ctx.storage.sql.exec("ALTER TABLE pending_objects ADD COLUMN publishable INTEGER NOT NULL DEFAULT 1");
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (3)");
				}
				if (!migrations.has(4)) {
					const tombstones = schemas.find(({ name }) => name === "pending_r2_tombstones")?.sql;
					if (!tombstones?.includes("r2_complete")) ctx.storage.sql.exec("ALTER TABLE pending_r2_tombstones ADD COLUMN r2_complete INTEGER NOT NULL DEFAULT 0");
					if (!tombstones?.includes("edge_purge_complete")) ctx.storage.sql.exec("ALTER TABLE pending_r2_tombstones ADD COLUMN edge_purge_complete INTEGER NOT NULL DEFAULT 0");
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (4)");
				}
				if (!migrations.has(5)) {
					const metadataState = schemas.find(({ name }) => name === "metadata_state")?.sql;
					const tombstones = schemas.find(({ name }) => name === "pending_r2_tombstones")?.sql;
					if (!metadataState?.includes("tombstone_sequence")) ctx.storage.sql.exec("ALTER TABLE metadata_state ADD COLUMN tombstone_sequence INTEGER NOT NULL DEFAULT 0");
					if (!tombstones?.includes("tombstone_sequence")) ctx.storage.sql.exec("ALTER TABLE pending_r2_tombstones ADD COLUMN tombstone_sequence INTEGER NOT NULL DEFAULT 0");
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (5)");
				}
				if (!migrations.has(6)) {
					ctx.storage.sql.exec("DELETE FROM entry_tags");
					const entries = ctx.storage.sql.exec("SELECT key_hash, cache_tags FROM entries WHERE cache_tags IS NOT NULL");
					for (const entry of entries) this.replaceEntryTags(entry.key_hash, JSON.parse(entry.cache_tags));
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (6)");
				}
				if (!migrations.has(7)) {
					if (!schemas.find(({ name }) => name === "entries")?.sql.includes("expiry_behavior")) ctx.storage.sql.exec("ALTER TABLE entries ADD COLUMN expiry_behavior TEXT");
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (7)");
				}
				if (!migrations.has(8)) {
					if (!schemas.find(({ name }) => name === "tag_invalidations")?.sql.includes("expires_at")) ctx.storage.sql.exec("ALTER TABLE tag_invalidations ADD COLUMN expires_at INTEGER");
					if (!(schemas.find(({ name }) => name === "pending_r2_tombstones")?.sql)?.includes("edge_invalidate")) ctx.storage.sql.exec(`
              ALTER TABLE pending_r2_tombstones ADD COLUMN source_revision INTEGER;
              ALTER TABLE pending_r2_tombstones ADD COLUMN fresh_until INTEGER;
              ALTER TABLE pending_r2_tombstones ADD COLUMN swr_until INTEGER;
              ALTER TABLE pending_r2_tombstones ADD COLUMN edge_invalidate INTEGER NOT NULL DEFAULT 0;
            `);
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (8)");
				}
				if (!migrations.has(9)) {
					if (!(schemas.find(({ name }) => name === "entries")?.sql)?.includes("replaced_revision")) ctx.storage.sql.exec(`
              ALTER TABLE entries ADD COLUMN replaced_revision INTEGER;
              ALTER TABLE entries ADD COLUMN invalidated_revision INTEGER
                DEFAULT ${PRE_UPGRADE_INVALIDATED_REVISION};
            `);
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (9)");
				}
				if (!migrations.has(10)) {
					if (!(schemas.find(({ name }) => name === "tag_invalidations")?.sql)?.includes("stale_at")) ctx.storage.sql.exec("ALTER TABLE tag_invalidations ADD COLUMN stale_at INTEGER NOT NULL DEFAULT 0");
					ctx.storage.sql.exec("INSERT INTO metadata_schema_migrations (version) VALUES (10)");
				}
			});
			ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS pending_r2_tombstones_r2_pending
          ON pending_r2_tombstones(key_hash) WHERE r2_complete = 0;
        CREATE INDEX IF NOT EXISTS pending_r2_tombstones_edge_pending
          ON pending_r2_tombstones(key_hash)
          WHERE r2_complete = 1 AND edge_purge_complete = 0;
        CREATE INDEX IF NOT EXISTS pending_r2_tombstones_r2_sequence
          ON pending_r2_tombstones(tombstone_sequence, key_hash)
          WHERE r2_complete = 0;
        CREATE INDEX IF NOT EXISTS pending_r2_tombstones_edge_sequence
          ON pending_r2_tombstones(tombstone_sequence, key_hash)
          WHERE r2_complete = 1 AND edge_purge_complete = 0;
      `);
		});
	}
	async ensureCleanupAlarm(createdAt) {
		if (this.cleanupAlarmKnown) return;
		await this.scheduleCleanupAlarm(createdAt + ORPHAN_RETENTION_MS);
	}
	async scheduleCleanupAlarm(scheduledTime) {
		const current = await this.ctx.storage.getAlarm();
		if (current === null || current > scheduledTime) await this.ctx.storage.setAlarm(scheduledTime);
		this.cleanupAlarmKnown = true;
	}
	logCleanupFailure(error) {
		console.error(JSON.stringify({
			message: "Workers Response Store cleanup scheduling failed",
			error: error instanceof Error ? error.message : String(error)
		}));
	}
	tombstoneSequence(increment = false) {
		const statement = increment ? `UPDATE metadata_state SET tombstone_sequence = tombstone_sequence + 1
        WHERE singleton = 1 RETURNING tombstone_sequence` : "SELECT tombstone_sequence FROM metadata_state WHERE singleton = 1";
		return this.ctx.storage.sql.exec(statement).one().tombstone_sequence;
	}
	getR2TombstoneEdgePurger() {
		const factory = Reflect.get(this.ctx.exports, "ResponseStoreBinding");
		if (typeof factory !== "function") throw new Error("The ResponseStoreBinding entrypoint is not exported");
		return factory({ props: {} });
	}
	findMatchingEntryRows(options, projection = "entry") {
		const selectors = [];
		const parameters = [];
		if (!options.purgeEverything) {
			const tags = normalizeTags(options.tags ?? []);
			if (tags.length) {
				selectors.push(`entries.key_hash IN (
          SELECT key_hash FROM entry_tags
          WHERE tag IN (SELECT value FROM json_each(?))
        )`);
				parameters.push(JSON.stringify(tags));
			}
			if (options.pathPrefixes?.length) {
				selectors.push(`entries.key_hash IN (
          SELECT path_entry.key_hash FROM json_each(?) AS path_prefix
          JOIN entries AS path_entry
            ON path_entry.cache_key >= path_prefix.value
            AND path_entry.cache_key < path_prefix.value || char(127)
        )`);
				parameters.push(JSON.stringify(options.pathPrefixes));
			}
		}
		if (!options.purgeEverything && !selectors.length) return [];
		const conditions = [];
		if (projection === "entry") conditions.push("tombstoned = 0 AND active_revision IS NOT NULL");
		if (projection === "refresh") conditions.push(REFRESHABLE_ENTRY);
		if (!options.purgeEverything) conditions.push(`(${selectors.join(" OR ")})`);
		return this.ctx.storage.sql.exec(`SELECT ${projection === "purge" ? "key_hash, cache_key, latest_revision, object_key" : projection === "refresh" || projection === "invalidate" ? `key_hash, cache_key, active_revision, latest_revision, object_key, fresh_until, swr_until, revalidator_id IS NOT NULL AS has_revalidator${projection === "invalidate" ? `, ${REFRESHABLE_ENTRY} AS refreshable` : ""}` : "*"} FROM entries ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}`, ...parameters).toArray();
	}
	replaceEntryTags(keyHash, tags) {
		this.ctx.storage.sql.exec("DELETE FROM entry_tags WHERE key_hash = ?", keyHash);
		for (const batch of batches(normalizeTags(tags), MAX_SQL_PARAMETERS / 2)) this.ctx.storage.sql.exec(`INSERT INTO entry_tags (tag, key_hash) VALUES ${batch.map(() => "(?, ?)").join(", ")}`, ...batch.flatMap((tag) => [tag, keyHash]));
	}
	async trackPendingObjects(objectKeys, createdAt) {
		if (!objectKeys.length) return;
		this.ctx.storage.transactionSync(() => {
			for (const batch of batches(objectKeys, MAX_SQL_PARAMETERS / 2)) {
				const values = batch.flatMap((objectKey) => [objectKey, createdAt]);
				this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO pending_objects
            (object_key, created_at, publishable) VALUES ${batch.map(() => "(?, ?, 0)").join(", ")}`, ...values);
			}
		});
		await this.ensureCleanupAlarm(createdAt);
	}
	trackPendingObject(objectKey, createdAt) {
		return this.trackPendingObjects([objectKey], createdAt);
	}
	releaseWrite(keyHash, objectKey, claimId) {
		this.ctx.storage.transactionSync(() => {
			this.ctx.storage.sql.exec("DELETE FROM pending_objects WHERE object_key = ?", objectKey);
			if (claimId) this.ctx.storage.sql.exec("DELETE FROM revalidation_claims WHERE key_hash = ? AND claim_id = ?", keyHash, claimId);
		});
	}
	finishPendingObjects(objectKeys) {
		if (!objectKeys.length) return;
		this.ctx.storage.transactionSync(() => {
			for (const batch of batches(objectKeys, MAX_SQL_PARAMETERS)) this.ctx.storage.sql.exec(`DELETE FROM pending_objects WHERE object_key IN (${batch.map(() => "?").join(", ")})`, ...batch);
		});
	}
	listExpiredPendingObjects(cutoff, limit) {
		return this.ctx.storage.sql.exec(`SELECT pending_objects.object_key FROM pending_objects
        LEFT JOIN entries
          ON entries.object_key = pending_objects.object_key AND entries.tombstoned = 0
        WHERE pending_objects.created_at <= ? AND entries.object_key IS NULL
        ORDER BY pending_objects.created_at
        LIMIT ?`, cutoff, limit).toArray().map((row) => row.object_key);
	}
	async sweepExpiredPendingObjects(cutoff = Date.now() - ORPHAN_RETENTION_MS) {
		this.cleanupAlarmKnown = false;
		const rows = this.ctx.storage.sql.exec(`SELECT pending_objects.object_key, pending_objects.created_at,
          entries.object_key IS NOT NULL AS active
        FROM pending_objects
        LEFT JOIN entries
          ON entries.object_key = pending_objects.object_key AND entries.tombstoned = 0
        ORDER BY pending_objects.created_at
        LIMIT ?`, 101).toArray();
		const batch = rows.slice(0, ORPHAN_CLEANUP_LIMIT);
		const activeObjectKeys = batch.filter(({ active }) => active).map(({ object_key }) => object_key);
		const expiredObjectKeys = batch.filter(({ active, created_at }) => !active && created_at <= cutoff).map(({ object_key }) => object_key);
		this.finishPendingObjects([...activeObjectKeys, ...expiredObjectKeys]);
		const next = batch.find(({ active, created_at }) => !active && created_at > cutoff);
		if (!next && rows.length > ORPHAN_CLEANUP_LIMIT) {
			await this.ctx.storage.setAlarm(Date.now());
			this.cleanupAlarmKnown = true;
		} else if (next) await this.ensureCleanupAlarm(next.created_at);
		return expiredObjectKeys.length;
	}
	async alarm() {
		try {
			if (await this.retryPendingTombstones()) {
				await this.ctx.storage.setAlarm(Date.now());
				this.cleanupAlarmKnown = true;
				return;
			}
			await this.sweepExpiredPendingObjects();
		} catch (error) {
			console.error(JSON.stringify({
				message: "Workers Response Store orphan cleanup failed",
				error: error instanceof Error ? error.message : String(error)
			}));
			await this.ctx.storage.setAlarm(Date.now() + ORPHAN_CLEANUP_RETRY_MS);
			this.cleanupAlarmKnown = true;
		}
	}
	async retryPendingTombstones() {
		const drained = await this.drainPendingTombstones(400);
		if (drained.failures.length) throw new AggregateError(drained.failures.map((failure) => new Error(failure)), "R2 tombstone cleanup failed");
		const edgeEntries = this.listPendingEdgePurges(400);
		if (edgeEntries.length) {
			if (!await this.getR2TombstoneEdgePurger().purgeR2TombstoneEdges(edgeEntries)) throw new Error("Workers Response Store cache purge is unavailable");
			this.markTombstonesEdgePurged(edgeEntries);
		}
		return this.ctx.storage.sql.exec("SELECT EXISTS(SELECT 1 FROM pending_r2_tombstones) AS pending").one().pending === 1;
	}
	async claimRevalidation(keyHash, activeRevision, cacheKey, objectKeyPrefix, now, leaseMs) {
		const claim = this.ctx.storage.transactionSync(() => {
			const entry = this.ctx.storage.sql.exec(`SELECT entries.*,
            revalidation_claims.active_revision AS claim_active_revision,
            revalidation_claims.expires_at AS claim_expires_at
          FROM entries
          LEFT JOIN revalidation_claims ON revalidation_claims.key_hash = entries.key_hash
          WHERE entries.key_hash = ? AND entries.cache_key = ?`, keyHash, cacheKey).toArray()[0];
			if (entry?.tombstoned || entry?.active_revision !== activeRevision) return null;
			const storedEntry = storedEntryFromRow(entry);
			if (!storedEntry?.revalidator) return null;
			if (entry.claim_active_revision === activeRevision && (entry.claim_expires_at ?? 0) > now) return null;
			const revision = entry.latest_revision + 1;
			const claimId = crypto.randomUUID();
			const objectKey = `${objectKeyPrefix}/${revision}`;
			this.ctx.storage.sql.exec("UPDATE entries SET latest_revision = ? WHERE key_hash = ? AND active_revision = ?", revision, keyHash, activeRevision);
			this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO revalidation_claims
          (key_hash, active_revision, revision, claim_id, claimed_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)`, keyHash, activeRevision, revision, claimId, now, now + leaseMs);
			this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO pending_objects
          (object_key, created_at, invalidation_sequence)
        VALUES (?, ?, (SELECT tag_invalidation_sequence FROM metadata_state WHERE singleton = 1))`, objectKey, now);
			return {
				claimId,
				entry: storedEntry,
				objectKey,
				revision
			};
		});
		if (claim) await this.ensureCleanupAlarm(now);
		return claim;
	}
	reserveRevision(keyHash, cacheKey, current) {
		const revision = (current?.latest_revision ?? 0) + 1;
		if (!current) this.ctx.storage.sql.exec(`INSERT INTO entries (key_hash, cache_key, latest_revision, tombstoned, invalidated_revision)
        VALUES (?, ?, ?, 1, NULL)`, keyHash, cacheKey, revision);
		else this.ctx.storage.sql.exec("UPDATE entries SET cache_key = ?, latest_revision = ? WHERE key_hash = ?", cacheKey, revision, keyHash);
		return revision;
	}
	async reserveWrite(keyHash, cacheKey, objectKeyPrefix, createdAt) {
		const reservation = this.ctx.storage.transactionSync(() => {
			const current = this.ctx.storage.sql.exec("SELECT active_revision, latest_revision FROM entries WHERE key_hash = ?", keyHash).toArray()[0];
			const revision = this.reserveRevision(keyHash, cacheKey, current);
			const objectKey = `${objectKeyPrefix}/${revision}`;
			this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO pending_objects
          (object_key, created_at, invalidation_sequence)
        VALUES (?, ?, (SELECT tag_invalidation_sequence FROM metadata_state WHERE singleton = 1))`, objectKey, createdAt);
			return {
				objectKey,
				r2ObjectAbsent: current === void 0,
				revision
			};
		});
		await this.ensureCleanupAlarm(createdAt);
		return reservation;
	}
	async replaceFailedWrite(keyHash, cacheKey, objectKeyPrefix, failedObjectKey, fenceTags, createdAt) {
		const reservation = this.ctx.storage.transactionSync(() => {
			const pending = this.ctx.storage.sql.exec("SELECT invalidation_sequence, publishable FROM pending_objects WHERE object_key = ?", failedObjectKey).toArray()[0];
			const currentInvalidationSequence = this.ctx.storage.sql.exec("SELECT tag_invalidation_sequence FROM metadata_state WHERE singleton = 1").one().tag_invalidation_sequence;
			const keyInvalidationSequence = this.ctx.storage.sql.exec("SELECT invalidation_sequence FROM key_invalidations WHERE key_hash = ?", keyHash).toArray()[0]?.invalidation_sequence;
			this.ctx.storage.sql.exec("DELETE FROM pending_objects WHERE object_key = ?", failedObjectKey);
			if (!pending || pending.publishable !== 1 || (keyInvalidationSequence ?? 0) > pending.invalidation_sequence || currentInvalidationSequence > pending.invalidation_sequence && this.getTagInvalidationMaximum(fenceTags, "invalidation_sequence") > pending.invalidation_sequence) return null;
			const current = this.ctx.storage.sql.exec("SELECT active_revision, latest_revision FROM entries WHERE key_hash = ?", keyHash).toArray()[0];
			const revision = this.reserveRevision(keyHash, cacheKey, current);
			const objectKey = `${objectKeyPrefix}/${revision}`;
			this.ctx.storage.sql.exec(`INSERT INTO pending_objects
          (object_key, created_at, invalidation_sequence) VALUES (?, ?, ?)`, objectKey, createdAt, currentInvalidationSequence);
			return {
				objectKey,
				r2ObjectAbsent: false,
				revision
			};
		});
		if (reservation) await this.ensureCleanupAlarm(createdAt);
		return reservation;
	}
	async reserveRegeneration(keyHash, cacheKey, objectKeyPrefix, createdAt, expectedActiveRevision, expectedLatestRevision) {
		const result = this.ctx.storage.transactionSync(() => {
			const current = this.ctx.storage.sql.exec("SELECT * FROM entries WHERE key_hash = ? AND cache_key = ?", keyHash, cacheKey).toArray()[0];
			const entry = current ? storedEntryFromRow(current) : null;
			if (!entry) return null;
			if (expectedActiveRevision !== void 0 && entry.activeRevision !== expectedActiveRevision || expectedLatestRevision !== void 0 && entry.latestRevision !== expectedLatestRevision) return null;
			if (!entry.revalidator) return { entry };
			const revision = this.reserveRevision(keyHash, cacheKey, current);
			const objectKey = `${objectKeyPrefix}/${revision}`;
			this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO pending_objects
          (object_key, created_at, invalidation_sequence)
        VALUES (?, ?, (SELECT tag_invalidation_sequence FROM metadata_state WHERE singleton = 1))`, objectKey, createdAt);
			return {
				entry,
				reservation: {
					objectKey,
					r2ObjectAbsent: false,
					revision
				}
			};
		});
		if (result?.reservation) await this.ensureCleanupAlarm(createdAt);
		return result;
	}
	async publish(keyHash, revision, metadata, claimId, reservationObjectKey = metadata.objectKey, replaces) {
		return this.ctx.storage.transactionSync(() => {
			const current = this.ctx.storage.sql.exec(`SELECT entries.*,
            revalidation_claims.active_revision AS claim_active_revision,
            revalidation_claims.claim_id AS claim_id,
            revalidation_claims.revision AS claim_revision,
            pending_objects.invalidation_sequence AS pending_invalidation_sequence,
            pending_objects.publishable AS pending_publishable,
            metadata_state.tag_invalidation_sequence AS current_invalidation_sequence
          FROM entries
          CROSS JOIN metadata_state
          LEFT JOIN pending_objects ON pending_objects.object_key = ?
          LEFT JOIN revalidation_claims ON revalidation_claims.key_hash = entries.key_hash
          WHERE entries.key_hash = ?`, reservationObjectKey, keyHash).toArray()[0];
			if (!current || current.pending_invalidation_sequence === null || current.pending_invalidation_sequence === void 0 || current.pending_publishable !== 1 || revision > current.latest_revision || current.active_revision !== null && revision <= current.active_revision || replaces !== void 0 && current.replaced_revision === replaces.revision && (current.invalidated_revision === null || current.invalidated_revision <= replaces.revision) && current.fresh_until !== null && Date.now() < current.fresh_until && (replaces.tags === void 0 || this.getTagExpiration(replaces.tags) <= replaces.tagExpiration) || claimId !== void 0 && (current.claim_id !== claimId || current.claim_revision !== revision || current.claim_active_revision !== current.active_revision) || metadata.fenceTags.length > 0 && current.current_invalidation_sequence > current.pending_invalidation_sequence && this.getTagInvalidationMaximum(metadata.fenceTags, "invalidation_sequence") > current.pending_invalidation_sequence) {
				if (claimId) this.ctx.storage.sql.exec("DELETE FROM revalidation_claims WHERE key_hash = ? AND claim_id = ?", keyHash, claimId);
				this.ctx.storage.sql.exec("DELETE FROM pending_objects WHERE object_key = ?", reservationObjectKey);
				return {
					edgePurgeRequired: false,
					entry: current ? storedEntryFromRow(current) : null,
					published: false
				};
			}
			const now = Date.now();
			const deadline = this.getTagExpiryDeadline(metadata.cacheTags, now);
			let freshUntil = Math.min(metadata.freshUntil, deadline);
			let swrUntil = Math.min(metadata.swrUntil, deadline);
			let startedBeforeInvalidation = false;
			if (metadata.generatedAt !== void 0) {
				if (this.getTagInvalidationMaximum(metadata.cacheTags, "invalidated_at") >= metadata.generatedAt || this.hasTagExpiredSince(metadata.cacheTags, metadata.generatedAt, now)) {
					freshUntil = Math.min(freshUntil, now);
					swrUntil = Math.min(swrUntil, now);
					startedBeforeInvalidation = true;
				} else if (this.getTagInvalidationMaximum(metadata.cacheTags, "stale_at") >= metadata.generatedAt) {
					freshUntil = Math.min(freshUntil, now);
					startedBeforeInvalidation = true;
				}
			}
			const published = this.ctx.storage.sql.exec(`UPDATE entries SET
          active_revision = ?, object_key = ?, status_text = ?, response_headers = ?,
          fresh_until = ?, swr_until = ?,
          revalidator_id = ?, revalidator_args = ?, expiry_behavior = ?, cache_tags = ?, tombstoned = 0,
          replaced_revision = ?,
          invalidated_revision = CASE invalidated_revision
            WHEN ${PRE_UPGRADE_INVALIDATED_REVISION} THEN active_revision
            ELSE invalidated_revision
          END
        WHERE key_hash = ? AND latest_revision >= ?
          AND (active_revision IS NULL OR active_revision < ?)
        RETURNING key_hash`, revision, metadata.objectKey, metadata.statusText, JSON.stringify(metadata.responseHeaders), freshUntil, swrUntil, metadata.revalidator?.id ?? null, metadata.revalidator ? JSON.stringify(metadata.revalidator.args) : null, metadata.expiryBehavior === "miss" ? "miss" : null, JSON.stringify(metadata.cacheTags), replaces !== void 0 && current.active_revision !== null && replaces.revision <= current.active_revision ? replaces.revision : null, keyHash, revision, revision).toArray().length === 1;
			if (published) this.replaceEntryTags(keyHash, metadata.cacheTags);
			this.ctx.storage.sql.exec("DELETE FROM pending_objects WHERE object_key = ?", reservationObjectKey);
			if (claimId) this.ctx.storage.sql.exec("DELETE FROM revalidation_claims WHERE key_hash = ? AND claim_id = ?", keyHash, claimId);
			const entry = {
				keyHash,
				cacheKey: current.cache_key,
				activeRevision: revision,
				latestRevision: current.latest_revision,
				objectKey: metadata.objectKey,
				statusText: metadata.statusText,
				responseHeaders: metadata.responseHeaders,
				freshUntil,
				swrUntil,
				revalidator: metadata.revalidator,
				expiryBehavior: metadata.expiryBehavior,
				cacheTags: metadata.cacheTags
			};
			const replacedEdgeCopyExpired = current.revalidator_id === null && !current.tombstoned && current.fresh_until !== null && now >= current.fresh_until && this.ctx.storage.sql.exec("SELECT 1 FROM pending_r2_tombstones WHERE key_hash = ? AND edge_purge_complete = 0", keyHash).toArray().length === 0;
			return {
				edgePurgeRequired: published && current.active_revision !== null && !replacedEdgeCopyExpired,
				entry: published ? entry : null,
				published,
				...published && (startedBeforeInvalidation || freshUntil <= now) ? { publishedStale: true } : {}
			};
		});
	}
	async invalidatePublishedRevision(keyHash, revision) {
		if (!this.ctx.storage.transactionSync(() => {
			const current = this.ctx.storage.sql.exec("SELECT * FROM entries WHERE key_hash = ?", keyHash).toArray()[0];
			if (!current || current.active_revision !== revision || current.object_key === null) return false;
			const tombstoneRevision = current.latest_revision + 1;
			const tombstoneSequence = this.tombstoneSequence(true);
			this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO pending_r2_tombstones
          (key_hash, cache_key, object_key, revision, tombstone_sequence)
          VALUES (?, ?, ?, ?, ?)`, keyHash, current.cache_key, current.object_key, tombstoneRevision, tombstoneSequence);
			this.ctx.storage.sql.exec(`UPDATE entries SET
          latest_revision = ?, active_revision = ?, object_key = NULL,
          status_text = NULL, response_headers = NULL, fresh_until = NULL,
          swr_until = NULL, revalidator_id = NULL, revalidator_args = NULL,
          expiry_behavior = NULL, cache_tags = NULL, tombstoned = 1, invalidated_revision = ?
        WHERE key_hash = ? AND active_revision = ?`, tombstoneRevision, tombstoneRevision, tombstoneRevision, keyHash, revision);
			this.ctx.storage.sql.exec("DELETE FROM revalidation_claims WHERE key_hash = ?", keyHash);
			this.ctx.storage.sql.exec("DELETE FROM entry_tags WHERE key_hash = ?", keyHash);
			return true;
		})) return {
			failures: [],
			pending: [],
			purged: []
		};
		await this.scheduleCleanupAlarm(Date.now() + ORPHAN_CLEANUP_RETRY_MS).catch((error) => this.logCleanupFailure(error));
		return this.drainPendingTombstones(1, keyHash);
	}
	getEntry(keyHash) {
		const row = this.ctx.storage.sql.exec("SELECT * FROM entries WHERE key_hash = ?", keyHash).toArray()[0];
		return row ? storedEntryFromRow(row) : null;
	}
	getTagInvalidationMaximum(tags, column) {
		const normalized = normalizeTags(tags);
		let expiration = 0;
		for (const batch of batches(normalized, MAX_SQL_PARAMETERS)) {
			const placeholders = batch.map(() => "?").join(", ");
			const row = this.ctx.storage.sql.exec(`SELECT MAX(${column}) AS invalidated_at
          FROM tag_invalidations WHERE tag IN (${placeholders})`, ...batch).one();
			expiration = Math.max(expiration, row.invalidated_at ?? 0);
		}
		return expiration;
	}
	/** The earliest `expire` deadline still ahead of `now` among `tags`, or Infinity. */
	getTagExpiryDeadline(tags, now) {
		let deadline = Number.POSITIVE_INFINITY;
		for (const batch of batches(normalizeTags(tags), 99)) {
			const row = this.ctx.storage.sql.exec(`SELECT MIN(expires_at) AS deadline FROM tag_invalidations
          WHERE expires_at > ? AND tag IN (${batch.map(() => "?").join(", ")})`, now, ...batch).one();
			deadline = Math.min(deadline, row.deadline ?? Number.POSITIVE_INFINITY);
		}
		return deadline;
	}
	/** Whether an `expire` deadline among `tags` passed at or after `since`, by `now`. */
	hasTagExpiredSince(tags, since, now) {
		for (const batch of batches(normalizeTags(tags), 98)) if (this.ctx.storage.sql.exec(`SELECT 1 FROM tag_invalidations
          WHERE expires_at >= ? AND expires_at <= ? AND tag IN (${batch.map(() => "?").join(", ")})
          LIMIT 1`, since, now, ...batch).toArray().length) return true;
		return false;
	}
	getTagExpiration(tags) {
		return this.getTagInvalidationMaximum(tags, "invalidated_at");
	}
	findRefreshCandidates(options, projection) {
		if (projection === void 0) return storedEntriesFromRows(this.findMatchingEntryRows(options));
		return this.findMatchingEntryRows(options, "refresh").map((row) => ({
			keyHash: row.key_hash,
			cacheKey: row.cache_key,
			activeRevision: row.active_revision,
			latestRevision: row.latest_revision,
			hasRevalidator: row.has_revalidator === 1
		}));
	}
	/**
	* Fence writes reserved before an invalidation from publishing over it.
	* `invalidatedAt` also expires the tags for soft-tag reads; pass 0 to leave
	* their expiration unchanged. Like Next.js, `expiresAt` replaces the tags'
	* deadline for entries published before it; null keeps the current one.
	* `staleAt` marks the tags stale for entries generated before it; pass 0 to
	* leave it unchanged.
	*/
	recordInvalidations(keyHashes, tags, invalidatedAt, expiresAt, staleAt) {
		this.ctx.storage.sql.exec(`UPDATE metadata_state SET tag_invalidation_sequence = tag_invalidation_sequence + 1
      WHERE singleton = 1`);
		for (const batch of batches(keyHashes, MAX_SQL_PARAMETERS)) this.ctx.storage.sql.exec(`INSERT INTO key_invalidations (key_hash, invalidation_sequence) VALUES ${batch.map(() => "(?, (SELECT tag_invalidation_sequence FROM metadata_state WHERE singleton = 1))").join(", ")}
        ON CONFLICT(key_hash) DO UPDATE SET invalidation_sequence =
          MAX(key_invalidations.invalidation_sequence, excluded.invalidation_sequence)`, ...batch);
		for (const batch of batches(tags, Math.floor(MAX_SQL_PARAMETERS / 4))) this.ctx.storage.sql.exec(`INSERT INTO tag_invalidations
          (tag, invalidated_at, expires_at, stale_at, invalidation_sequence) VALUES ${batch.map(() => "(?, ?, ?, ?, (SELECT tag_invalidation_sequence FROM metadata_state WHERE singleton = 1))").join(", ")}
        ON CONFLICT(tag) DO UPDATE SET invalidated_at =
          MAX(tag_invalidations.invalidated_at, excluded.invalidated_at),
          expires_at = COALESCE(excluded.expires_at, tag_invalidations.expires_at),
          stale_at = MAX(tag_invalidations.stale_at, excluded.stale_at),
          invalidation_sequence = MAX(
            tag_invalidations.invalidation_sequence,
            excluded.invalidation_sequence
          )`, ...batch.flatMap((tag) => [
			tag,
			invalidatedAt,
			expiresAt,
			staleAt
		]));
	}
	async purgeMatching(options, invalidatedAt = Date.now()) {
		const reservation = this.ctx.storage.transactionSync(() => {
			const matches = this.findMatchingEntryRows(options, "purge");
			const tombstoneSequence = this.tombstoneSequence(matches.some((row) => row.object_key !== null));
			const tags = normalizeTags(options.tags ?? []);
			this.recordInvalidations(matches.map((row) => row.key_hash), tags, invalidatedAt, invalidatedAt, 0);
			for (const batch of batches(matches, 99)) {
				const active = batch.filter((row) => row.object_key !== null);
				for (const entryBatch of batches(active, MAX_SQL_PARAMETERS / 5)) this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO pending_r2_tombstones
              (key_hash, cache_key, object_key, revision, tombstone_sequence) VALUES ${entryBatch.map(() => "(?, ?, ?, ?, ?)").join(", ")}`, ...entryBatch.flatMap((row) => [
					row.key_hash,
					row.cache_key,
					row.object_key,
					row.latest_revision + 1,
					tombstoneSequence
				]));
				const keyHashes = batch.map((row) => row.key_hash);
				const placeholders = keyHashes.map(() => "?").join(", ");
				this.ctx.storage.sql.exec(`UPDATE entries SET
            latest_revision = latest_revision + 1,
            active_revision = latest_revision + 1,
            object_key = NULL,
            status_text = NULL,
            response_headers = NULL,
            fresh_until = NULL,
            swr_until = NULL,
            revalidator_id = NULL,
            revalidator_args = NULL,
            expiry_behavior = NULL,
            cache_tags = NULL,
            tombstoned = 1,
            invalidated_revision = latest_revision + 1
          WHERE key_hash IN (${placeholders})`, ...keyHashes);
				this.ctx.storage.sql.exec(`DELETE FROM revalidation_claims WHERE key_hash IN (${placeholders})`, ...keyHashes);
				this.ctx.storage.sql.exec(`DELETE FROM entry_tags WHERE key_hash IN (${placeholders})`, ...keyHashes);
			}
			return {
				backingStoreUpdated: matches.length > 0 || tags.length > 0,
				pendingTombstones: matches.filter((row) => row.object_key !== null).length,
				tombstoneSequence
			};
		});
		if (reservation.pendingTombstones > 0) await this.scheduleCleanupAlarm(Date.now() + ORPHAN_CLEANUP_RETRY_MS).catch((error) => this.logCleanupFailure(error));
		return reservation;
	}
	/**
	* Mark matching entries stale without deleting them. Each entry moves to a
	* new revision with its freshness ended and its SWR window capped at
	* `expiresAt`, and its R2 object is queued for the same rewrite, so writes
	* reserved before the invalidation cannot publish over it.
	*/
	async invalidateMatching(options, invalidatedAt, expiresAt) {
		const reservation = this.ctx.storage.transactionSync(() => {
			const rows = this.findMatchingEntryRows(options, "invalidate");
			const matches = rows.filter((row) => Boolean(row.refreshable));
			const reserved = rows.filter((row) => !row.refreshable).map((row) => row.key_hash);
			const tags = normalizeTags(options.tags ?? []);
			const tombstoneSequence = this.tombstoneSequence(matches.length > 0);
			this.recordInvalidations(rows.map((row) => row.key_hash), tags, 0, expiresAt ?? null, invalidatedAt);
			for (const batch of batches(reserved, MAX_SQL_PARAMETERS)) this.ctx.storage.sql.exec(`UPDATE entries SET
            latest_revision = latest_revision + 1,
            active_revision = latest_revision + 1
          WHERE tombstoned = 1 AND key_hash IN (${batch.map(() => "?").join(", ")})`, ...batch);
			for (const batch of batches(matches, MAX_SQL_PARAMETERS / 10)) this.ctx.storage.sql.exec(`INSERT INTO pending_r2_tombstones
            (key_hash, cache_key, object_key, revision, tombstone_sequence,
              source_revision, fresh_until, swr_until, edge_invalidate) VALUES ${batch.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}
          ON CONFLICT(key_hash) DO UPDATE SET
            cache_key = excluded.cache_key,
            object_key = excluded.object_key,
            revision = excluded.revision,
            tombstone_sequence = excluded.tombstone_sequence,
            source_revision = CASE
              WHEN pending_r2_tombstones.r2_complete = 0
                AND pending_r2_tombstones.source_revision IS NOT NULL
                AND pending_r2_tombstones.revision = excluded.source_revision
              THEN pending_r2_tombstones.source_revision
              ELSE excluded.source_revision
            END,
            fresh_until = excluded.fresh_until,
            swr_until = excluded.swr_until,
            edge_invalidate = MIN(pending_r2_tombstones.edge_invalidate, excluded.edge_invalidate),
            r2_complete = 0,
            edge_purge_complete = 0`, ...batch.flatMap((row) => [
				row.key_hash,
				row.cache_key,
				row.object_key,
				row.latest_revision + 1,
				tombstoneSequence,
				row.active_revision,
				Math.min(row.fresh_until, invalidatedAt),
				Math.min(row.swr_until, expiresAt ?? row.swr_until),
				row.has_revalidator
			]));
			for (const batch of batches(matches, 98)) {
				const keyHashes = batch.map((row) => row.key_hash);
				const placeholders = keyHashes.map(() => "?").join(", ");
				this.ctx.storage.sql.exec(`UPDATE entries SET
            latest_revision = latest_revision + 1,
            active_revision = latest_revision + 1,
            fresh_until = MIN(fresh_until, ?),
            swr_until = MIN(swr_until, COALESCE(?, swr_until)),
            invalidated_revision = latest_revision + 1
          WHERE key_hash IN (${placeholders})`, invalidatedAt, expiresAt ?? null, ...keyHashes);
				this.ctx.storage.sql.exec(`DELETE FROM revalidation_claims WHERE key_hash IN (${placeholders})`, ...keyHashes);
			}
			return {
				backingStoreUpdated: matches.length > 0 || reserved.length > 0 || tags.length > 0,
				pendingTombstones: matches.length,
				tombstoneSequence
			};
		});
		if (reservation.pendingTombstones > 0) await this.scheduleCleanupAlarm(Date.now() + ORPHAN_CLEANUP_RETRY_MS).catch((error) => this.logCleanupFailure(error));
		return reservation;
	}
	async writeR2Update(entry) {
		const { stale, ...updated } = entry;
		const completed = (tombstoned) => tombstoned ? {
			...updated,
			edgeInvalidate: false
		} : updated;
		for (let attempt = 0; attempt < MAX_R2_CAS_ATTEMPTS; attempt++) {
			const object = stale ? await this.env.CACHE_BODIES.get(entry.objectKey) : null;
			const current = stale ? object : await this.env.CACHE_BODIES.head(entry.objectKey);
			const currentRevision = metadataInteger(current?.customMetadata?.latestRevision);
			const tombstoned = current?.customMetadata?.tombstoned === "1";
			if (currentRevision !== void 0 && currentRevision >= entry.revision) {
				await object?.body.cancel();
				return completed(tombstoned);
			}
			const restale = stale !== void 0 && !tombstoned && currentRevision !== void 0 && currentRevision >= stale.sourceRevision;
			if (object && !restale) await object.body.cancel();
			if (await this.env.CACHE_BODIES.put(entry.objectKey, restale && object ? object.body : /* @__PURE__ */ new Uint8Array(), {
				onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" },
				customMetadata: restale && object ? {
					...object.customMetadata,
					latestRevision: String(entry.revision),
					freshUntil: String(stale.freshUntil),
					swrUntil: String(stale.swrUntil)
				} : {
					latestRevision: String(entry.revision),
					tombstoned: "1"
				}
			})) return completed(!restale);
		}
		const current = await this.env.CACHE_BODIES.head(entry.objectKey);
		const currentRevision = metadataInteger(current?.customMetadata?.latestRevision);
		if (currentRevision !== void 0 && currentRevision >= entry.revision) return completed(current?.customMetadata?.tombstoned === "1");
		throw new Error(`R2 revision ${entry.revision} could not be ${stale ? "invalidated" : "tombstoned"} after concurrent writes`);
	}
	finishCompletedTombstones(entries) {
		for (const batch of batches(entries, MAX_SQL_PARAMETERS / 2)) this.ctx.storage.sql.exec(`DELETE FROM pending_r2_tombstones
        WHERE r2_complete = 1 AND edge_purge_complete = 1 AND (${batch.map(() => "(key_hash = ? AND revision = ?)").join(" OR ")})`, ...batch.flatMap((entry) => [entry.keyHash, entry.revision]));
	}
	async drainPendingTombstones(limit, keyHash, afterKeyHash, tombstoneSequence) {
		const filters = ["r2_complete = 0"];
		const parameters = [];
		if (keyHash !== void 0) {
			filters.push("key_hash = ?");
			parameters.push(keyHash);
		}
		if (afterKeyHash !== void 0) {
			filters.push("key_hash > ?");
			parameters.push(afterKeyHash);
		}
		if (tombstoneSequence !== void 0) {
			filters.push("tombstone_sequence = ?");
			parameters.push(tombstoneSequence);
		}
		parameters.push(limit);
		const rows = this.ctx.storage.sql.exec(`SELECT * FROM pending_r2_tombstones
        WHERE ${filters.join(" AND ")}
        ORDER BY key_hash LIMIT ?`, ...parameters).toArray();
		const pending = rows.map(pendingEntryFromRow);
		const updates = rows.map((row, index) => ({
			...pending[index],
			...row.source_revision !== null && row.fresh_until !== null && row.swr_until !== null ? { stale: {
				freshUntil: row.fresh_until,
				sourceRevision: row.source_revision,
				swrUntil: row.swr_until
			} } : {}
		}));
		const settled = await mapSettledWithR2Concurrency(updates, (update) => this.writeR2Update(update));
		const purged = settled.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
		this.ctx.storage.transactionSync(() => {
			for (const edgeInvalidate of [true, false]) {
				const completed = purged.filter((entry) => Boolean(entry.edgeInvalidate) === edgeInvalidate);
				for (const batch of batches(completed, MAX_SQL_PARAMETERS / 2 - 1)) this.ctx.storage.sql.exec(`UPDATE pending_r2_tombstones SET r2_complete = 1, edge_invalidate = ? WHERE ${batch.map(() => "(key_hash = ? AND revision = ?)").join(" OR ")}`, Number(edgeInvalidate), ...batch.flatMap((entry) => [entry.keyHash, entry.revision]));
			}
			this.finishCompletedTombstones(purged);
		});
		return {
			...rows.length ? { cursor: rows.at(-1).key_hash } : {},
			failures: settled.flatMap((result) => result.status === "rejected" ? [result.reason instanceof Error ? result.reason.message : String(result.reason)] : []),
			pending,
			purged
		};
	}
	listPendingEdgePurges(limit, tombstoneSequence) {
		const sequenceFilter = tombstoneSequence === void 0 ? "" : " AND tombstone_sequence = ?";
		return this.ctx.storage.sql.exec(`SELECT * FROM pending_r2_tombstones
        WHERE r2_complete = 1 AND edge_purge_complete = 0${sequenceFilter}
        ORDER BY key_hash LIMIT ?`, ...tombstoneSequence === void 0 ? [] : [tombstoneSequence], limit).toArray().map(pendingEntryFromRow);
	}
	markTombstonesEdgePurged(entries) {
		this.ctx.storage.transactionSync(() => {
			for (const batch of batches(entries, MAX_SQL_PARAMETERS / 2)) this.ctx.storage.sql.exec(`UPDATE pending_r2_tombstones SET edge_purge_complete = 1 WHERE ${batch.map(() => "(key_hash = ? AND revision = ?)").join(" OR ")}`, ...batch.flatMap((entry) => [entry.keyHash, entry.revision]));
			this.finishCompletedTombstones(entries);
		});
	}
	markTombstonesEdgePurgedThrough(tombstoneSequence) {
		this.ctx.storage.sql.exec(`DELETE FROM pending_r2_tombstones
      WHERE r2_complete = 1 AND edge_purge_complete = 0 AND tombstone_sequence <= ?`, tombstoneSequence);
	}
	inspect() {
		return storedEntriesFromRows(this.ctx.storage.sql.exec("SELECT * FROM entries ORDER BY cache_key").toArray());
	}
};
//#endregion
export { CacheMetadata };
