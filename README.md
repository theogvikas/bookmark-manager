# Bookmark Manager — GraphQL API

A small backend API where users can organize bookmarks into folders.

Built with **Bun**, **TypeScript**, **GraphQL Yoga**, **PostgreSQL**, and **Prisma**.

## Features

- Create and manage folders and bookmarks (create, update, delete)
- Move bookmarks between folders
- Search bookmarks by title (case-insensitive, partial match)
- Fetch a folder with its nested bookmarks
- Cursor-based pagination for bookmarks within a folder
- Input validation + descriptive GraphQL errors (e.g. invalid URL, empty title, not-found)

## Prerequisites

- [Bun](https://bun.sh) installed (`curl -fsSL https://bun.sh/install | bash`)
- [PostgreSQL](https://www.postgresql.org/download/) installed and running locally

## Setup

```bash
# 1. Install dependencies
bun install

# 2. Create a local PostgreSQL database named "bookmarks"
#    (e.g. `createdb bookmarks`, or via your PostgreSQL client of choice)

# 3. Copy the example env file and update DATABASE_URL with your local
#    PostgreSQL username/password
cp .env.example .env

# 4. Run Prisma migrations to create the database tables
bunx prisma migrate dev --name init

# 5. Start the dev server
bun run dev
```

The GraphQL server will be running at **http://localhost:4000/graphql** — open it in your
browser for the interactive GraphiQL playground.

## Running tests

Tests are **integration tests** — they run against a real local PostgreSQL database,
so make sure it's running and migrated first:

```bash
bunx prisma migrate dev
bun test
```

## Example queries

**Create a folder:**

```graphql
mutation {
  createFolder(name: "Work") {
    id
    name
  }
}
```

**Create a bookmark:**

```graphql
mutation {
  createBookmark(title: "Prisma Docs", url: "https://www.prisma.io/docs", folderId: "<folder-id>") {
    id
    title
    url
  }
}
```

**Fetch a folder with nested bookmarks:**

```graphql
query {
  folder(id: "<folder-id>") {
    name
    bookmarks {
      title
      url
    }
  }
}
```

**Search bookmarks:**

```graphql
query {
  searchBookmarks(title: "prisma") {
    title
    url
  }
}
```

**Move a bookmark to another folder:**

```graphql
mutation {
  moveBookmark(id: "<bookmark-id>", folderId: "<other-folder-id>") {
    id
    folder {
      name
    }
  }
}
```

**Paginate bookmarks in a folder (cursor-based):**

```graphql
query {
  bookmarksInFolder(folderId: "<folder-id>", first: 10) {
    totalCount
    edges {
      cursor
      node {
        title
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
```

To get the next page, pass the previous `endCursor` as the `after` argument.

## Design decisions

- **Flat folder structure**: folders contain bookmarks directly (no nested sub-folders),
  matching the assignment scope and avoiding over-engineering.
- **Cursor pagination** uses a base64-encoded `{ createdAt, id }` pair as the cursor. The
  `id` tie-breaker keeps ordering stable even if two bookmarks are created in the same
  millisecond.
- **Validation** happens in the resolvers before hitting the database, returning
  `BAD_USER_INPUT` / `NOT_FOUND` GraphQL error codes so clients can handle them
  programmatically.
- **`onDelete: Cascade`** on the Bookmark→Folder relation means deleting a folder also
  deletes its bookmarks, avoiding orphaned rows.

## Project structure

```
bookmark-manager/
├── prisma/
│   └── schema.prisma    # Database schema (Folder, Bookmark)
├── src/
│   ├── index.ts          # Server entrypoint (GraphQL Yoga + Bun.serve)
│   ├── schema.ts          # GraphQL type definitions (SDL)
│   ├── resolvers.ts       # Query/Mutation logic + validation
│   ├── context.ts         # Prisma client / GraphQL context
│   └── pagination.ts      # Cursor encode/decode helpers
└── tests/
    └── bookmark.test.ts   # Integration tests (against real Postgres)
```