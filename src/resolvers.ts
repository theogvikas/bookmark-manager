import { GraphQLError } from "graphql";
import type { GraphQLContext } from "./context.ts";
import { encodeCursor, decodeCursor } from "./pagination.ts";

// ---------- small validation helpers ----------

function requireNonEmpty(value: string, fieldName: string) {
  if (!value || value.trim().length === 0) {
    throw new GraphQLError(`${fieldName} cannot be empty.`, {
      extensions: { code: "BAD_USER_INPUT", field: fieldName },
    });
  }
}

function requireValidUrl(value: string) {
  try {
    new URL(value);
  } catch {
    throw new GraphQLError(`"${value}" is not a valid URL.`, {
      extensions: { code: "BAD_USER_INPUT", field: "url" },
    });
  }
}

function notFound(entity: string, id: string): never {
  throw new GraphQLError(`${entity} with id "${id}" was not found.`, {
    extensions: { code: "NOT_FOUND", entity, id },
  });
}

export const resolvers = {
  Query: {
    folders: (_: unknown, __: unknown, { prisma }: GraphQLContext) => {
      return prisma.folder.findMany({ orderBy: { createdAt: "asc" } });
    },

    folder: async (_: unknown, { id }: { id: string }, { prisma }: GraphQLContext) => {
      const folder = await prisma.folder.findUnique({ where: { id } });
      if (!folder) notFound("Folder", id);
      return folder;
    },

    searchBookmarks: (
      _: unknown,
      { title }: { title: string },
      { prisma }: GraphQLContext
    ) => {
      requireNonEmpty(title, "title");
      return prisma.bookmark.findMany({
        where: { title: { contains: title, mode: "insensitive" } },
        orderBy: { createdAt: "desc" },
      });
    },

    bookmarksInFolder: async (
      _: unknown,
      { folderId, first = 10, after }: { folderId: string; first?: number; after?: string },
      { prisma }: GraphQLContext
    ) => {
      if (first <= 0 || first > 100) {
        throw new GraphQLError('"first" must be between 1 and 100.', {
          extensions: { code: "BAD_USER_INPUT", field: "first" },
        });
      }

      const folder = await prisma.folder.findUnique({ where: { id: folderId } });
      if (!folder) notFound("Folder", folderId);

      const where = { folderId };
      const totalCount = await prisma.bookmark.count({ where });

      let cursorFilter = {};
      if (after) {
        const { createdAt, id } = decodeCursor(after);
        // Keep-going-from-here filter: anything created after the cursor's
        // timestamp, or created at the exact same time but with a greater id
        // (tie-breaker so pagination stays stable).
        cursorFilter = {
          OR: [
            { createdAt: { gt: new Date(createdAt) } },
            { createdAt: new Date(createdAt), id: { gt: id } },
          ],
        };
      }

      const rows = await prisma.bookmark.findMany({
        where: { ...where, ...cursorFilter },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: first + 1, // fetch one extra to know if there's a next page
      });

      const hasNextPage = rows.length > first;
      const page = hasNextPage ? rows.slice(0, first) : rows;

      const edges = page.map((b) => ({
        cursor: encodeCursor({ createdAt: b.createdAt.toISOString(), id: b.id }),
        node: b,
      }));

      return {
        edges,
        totalCount,
        pageInfo: {
          hasNextPage,
          endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null,
        },
      };
    },
  },

  Mutation: {
    createFolder: (_: unknown, { name }: { name: string }, { prisma }: GraphQLContext) => {
      requireNonEmpty(name, "name");
      return prisma.folder.create({ data: { name: name.trim() } });
    },

    renameFolder: async (
      _: unknown,
      { id, name }: { id: string; name: string },
      { prisma }: GraphQLContext
    ) => {
      requireNonEmpty(name, "name");
      const folder = await prisma.folder.findUnique({ where: { id } });
      if (!folder) notFound("Folder", id);
      return prisma.folder.update({ where: { id }, data: { name: name.trim() } });
    },

    deleteFolder: async (_: unknown, { id }: { id: string }, { prisma }: GraphQLContext) => {
      const folder = await prisma.folder.findUnique({ where: { id } });
      if (!folder) notFound("Folder", id);
      await prisma.folder.delete({ where: { id } }); // cascades to its bookmarks
      return true;
    },

    createBookmark: async (
      _: unknown,
      { title, url, folderId }: { title: string; url: string; folderId: string },
      { prisma }: GraphQLContext
    ) => {
      requireNonEmpty(title, "title");
      requireValidUrl(url);
      const folder = await prisma.folder.findUnique({ where: { id: folderId } });
      if (!folder) notFound("Folder", folderId);
      return prisma.bookmark.create({
        data: { title: title.trim(), url, folderId },
      });
    },

    updateBookmark: async (
      _: unknown,
      { id, title, url }: { id: string; title?: string; url?: string },
      { prisma }: GraphQLContext
    ) => {
      const bookmark = await prisma.bookmark.findUnique({ where: { id } });
      if (!bookmark) notFound("Bookmark", id);
      if (title !== undefined) requireNonEmpty(title, "title");
      if (url !== undefined) requireValidUrl(url);

      return prisma.bookmark.update({
        where: { id },
        data: {
          ...(title !== undefined ? { title: title.trim() } : {}),
          ...(url !== undefined ? { url } : {}),
        },
      });
    },

    moveBookmark: async (
      _: unknown,
      { id, folderId }: { id: string; folderId: string },
      { prisma }: GraphQLContext
    ) => {
      const bookmark = await prisma.bookmark.findUnique({ where: { id } });
      if (!bookmark) notFound("Bookmark", id);
      const folder = await prisma.folder.findUnique({ where: { id: folderId } });
      if (!folder) notFound("Folder", folderId);

      return prisma.bookmark.update({ where: { id }, data: { folderId } });
    },

    deleteBookmark: async (_: unknown, { id }: { id: string }, { prisma }: GraphQLContext) => {
      const bookmark = await prisma.bookmark.findUnique({ where: { id } });
      if (!bookmark) notFound("Bookmark", id);
      await prisma.bookmark.delete({ where: { id } });
      return true;
    },
  },

  Folder: {
    bookmarks: (parent: { id: string }, _: unknown, { prisma }: GraphQLContext) => {
      return prisma.bookmark.findMany({
        where: { folderId: parent.id },
        orderBy: { createdAt: "asc" },
      });
    },
  },

  Bookmark: {
    folder: (parent: { folderId: string }, _: unknown, { prisma }: GraphQLContext) => {
      return prisma.folder.findUnique({ where: { id: parent.folderId } });
    },
  },
};
