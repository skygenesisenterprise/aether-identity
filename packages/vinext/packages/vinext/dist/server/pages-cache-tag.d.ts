//#region src/server/pages-cache-tag.d.ts
/**
 * Build the edge path tag for a Pages ISR pathname.
 *
 * Every spelling of one pathname shares a single ISR entry, because
 * `pagesIsrCacheKey()` decodes each segment first. The tag must use that same
 * decoded identity. Otherwise `/users/%40alice` is stored at the edge under its
 * own tag, and `res.revalidate("/users/@alice")` or
 * `revalidatePath("/users/@alice")` never purges it.
 */
export declare function pagesPathCacheTag(isrPathname: string): string;
//#endregion