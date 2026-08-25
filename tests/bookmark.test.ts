import { describe, test, expect, beforeAll, afterAll, beforeEach } from "bun:test";
import { PrismaClient } from "@prisma/client";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { typeDefs } from "../src/schema.ts";
import { resolvers } from "../src/resolvers.ts";
import { graphql } from "graphql";

// This is an INTEGRATION test: it talks to a real PostgreSQL database
// (the one started by `docker compose up`), not a mock. Make sure the
// database is running and migrated before running `bun test`.

const prisma = new PrismaClient();
const schema = makeExecutableSchema({ typeDefs, resolvers });

async function run(query: string, variableValues?: Record<string, unknown>) {
  return graphql({ schema, source: query, contextValue: { prisma }, variableValues });
}

describe("Bookmark Manager API", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // Clean slate before every test so tests don't affect each other
  beforeEach(async () => {
    await prisma.bookmark.deleteMany();
    await prisma.folder.deleteMany();
  });

  test("creates a folder", async () => {
    const result = await run(
      `mutation ($name: String!) { createFolder(name: $name) { id name } }`,
      { name: "Work" }
    );
    expect(result.errors).toBeUndefined();
    expect(result.data?.createFolder).toMatchObject({ name: "Work" });
  });

  test("rejects an empty folder name", async () => {
    const result = await run(
      `mutation ($name: String!) { createFolder(name: $name) { id } }`,
      { name: "   " }
    );
    expect(result.errors).toBeDefined();
    expect(result.errors?.[0].message).toMatch(/cannot be empty/i);
  });

  test("creates a bookmark inside a folder and fetches the folder with nested bookmarks", async () => {
    const folder = await prisma.folder.create({ data: { name: "Reading" } });

    const created = await run(
      `mutation ($title: String!, $url: String!, $folderId: ID!) {
        createBookmark(title: $title, url: $url, folderId: $folderId) { id title url }
      }`,
      { title: "Prisma Docs", url: "https://www.prisma.io/docs", folderId: folder.id }
    );
    expect(created.errors).toBeUndefined();

    const fetched = await run(
      `query ($id: ID!) { folder(id: $id) { name bookmarks { title url } } }`,
      { id: folder.id }
    );
    expect(fetched.errors).toBeUndefined();
    expect(fetched.data?.folder).toMatchObject({
      name: "Reading",
      bookmarks: [{ title: "Prisma Docs", url: "https://www.prisma.io/docs" }],
    });
  });

  test("rejects an invalid URL", async () => {
    const folder = await prisma.folder.create({ data: { name: "Reading" } });
    const result = await run(
      `mutation ($title: String!, $url: String!, $folderId: ID!) {
        createBookmark(title: $title, url: $url, folderId: $folderId) { id }
      }`,
      { title: "Broken", url: "not-a-url", folderId: folder.id }
    );
    expect(result.errors).toBeDefined();
    expect(result.errors?.[0].message).toMatch(/not a valid URL/i);
  });

  test("moves a bookmark between folders", async () => {
    const folderA = await prisma.folder.create({ data: { name: "A" } });
    const folderB = await prisma.folder.create({ data: { name: "B" } });
    const bookmark = await prisma.bookmark.create({
      data: { title: "Move me", url: "https://example.com", folderId: folderA.id },
    });

    const result = await run(
      `mutation ($id: ID!, $folderId: ID!) {
        moveBookmark(id: $id, folderId: $folderId) { id folder { id name } }
      }`,
      { id: bookmark.id, folderId: folderB.id }
    );

    expect(result.errors).toBeUndefined();
    expect(result.data?.moveBookmark).toMatchObject({
      folder: { id: folderB.id, name: "B" },
    });
  });

  test("searches bookmarks by title (case-insensitive, partial match)", async () => {
    const folder = await prisma.folder.create({ data: { name: "Misc" } });
    await prisma.bookmark.createMany({
      data: [
        { title: "GraphQL Yoga Guide", url: "https://a.com", folderId: folder.id },
        { title: "Prisma ORM", url: "https://b.com", folderId: folder.id },
      ],
    });

    const result = await run(
      `query ($title: String!) { searchBookmarks(title: $title) { title } }`,
      { title: "yoga" }
    );

    expect(result.errors).toBeUndefined();
    expect(result.data?.searchBookmarks).toHaveLength(1);
    expect((result.data?.searchBookmarks as any)[0].title).toBe("GraphQL Yoga Guide");
  });

  test("paginates bookmarks in a folder using cursor-based pagination", async () => {
    const folder = await prisma.folder.create({ data: { name: "Big Folder" } });
    for (let i = 0; i < 5; i++) {
      await prisma.bookmark.create({
        data: { title: `Bookmark ${i}`, url: `https://example.com/${i}`, folderId: folder.id },
      });
    }

    const firstPage = await run(
      `query ($folderId: ID!) {
        bookmarksInFolder(folderId: $folderId, first: 2) {
          totalCount
          pageInfo { hasNextPage endCursor }
          edges { node { title } }
        }
      }`,
      { folderId: folder.id }
    );

    expect(firstPage.errors).toBeUndefined();
    const page1 = firstPage.data?.bookmarksInFolder as any;
    expect(page1.totalCount).toBe(5);
    expect(page1.edges).toHaveLength(2);
    expect(page1.pageInfo.hasNextPage).toBe(true);

    const secondPage = await run(
      `query ($folderId: ID!, $after: String!) {
        bookmarksInFolder(folderId: $folderId, first: 2, after: $after) {
          edges { node { title } }
          pageInfo { hasNextPage }
        }
      }`,
      { folderId: folder.id, after: page1.pageInfo.endCursor }
    );

    expect(secondPage.errors).toBeUndefined();
    const page2 = secondPage.data?.bookmarksInFolder as any;
    expect(page2.edges).toHaveLength(2);
    // Different bookmarks than page 1 (no overlap/duplication)
    const titlesPage1 = page1.edges.map((e: any) => e.node.title);
    const titlesPage2 = page2.edges.map((e: any) => e.node.title);
    expect(titlesPage1.some((t: string) => titlesPage2.includes(t))).toBe(false);
  });
});
